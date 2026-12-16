import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CatalogError, callOperation, callOperationMock, fetchBalance, probeBalance, readBalance } from '../api/catalog';
import { getHistory, type HistoryItem } from '../api/history';
import { saveSearch, type SavePayload } from '../api/theirstack';
import { useProviderKeys } from '../lib/keys/store';
import { HistoryBar, formatSavedAt } from '../components/HistoryBar';
import { SaveStatus, type SaveState } from '../components/SaveStatus';
import { redactContact, redactParams } from '../lib/redact';
import { useHistory } from '../lib/useHistory';
import { ConfirmRealDialog } from '../components/ConfirmRealDialog';
import { Fuente } from '../components/Figures';
import { SingleCombo } from '../components/Combo';
import { ScenarioPicker } from '../components/ScenarioPicker';
import { SyntheticLine } from '../components/SyntheticLine';
import { countRecords, GenericResult } from '../components/GenericResult';
import { Code, Info, Play, Reset } from '../components/Icons';
import { JsonView } from '../components/JsonView';
import { MethodNote } from '../components/MethodNote';
import { CatalogRailBody } from '../components/Rail';
import { SourceSheet, type SourceRecord } from '../components/SourceSheet';
import { buildRequest, fieldInRule, JSON_FORMAT_MESSAGE, listItems, previewRequest, sameValues, validate, type FormValues } from '../lib/catalogRequest';
import { costSentenceEs, creditsText, loadCatalog, unitEs, type Catalog, type Operation, type ParamField } from '../lib/openapiCatalog';
import { formatUsd, hasUsdPrice, usdPerCredit, type PricingPlan } from '../lib/pricing';
import { readSkipConfirm, simulationMarker, writeSkipConfirm, type DataMode } from '../lib/dataMode';
import { paramHelp } from '../lib/humanize';
import { defaultScenario, type ScenarioTarget } from '../lib/mock/scenarios';
import { generateSynthetic, planSynthetic, syntheticScenario, syntheticSeed } from '../lib/mock/synthetic';
import { useProviderSpec, useScenarios } from '../lib/mock/useScenarios';
import { PROBE_IDLE, type ProbeState } from '../lib/probe';
import { usePlan } from '../lib/usePlan';
import type { Option } from '../lib/options';
import type { ProviderDefinition } from '../providers/types';

interface Result {
  source: SourceRecord;
  data: unknown;
  /** Real cost from the balance difference; null when it could not be measured. */
  charged: number | null;
  /** Cost estimated from the operation's price and the number of records. */
  estimate: number | null;
  left: number | null;
}

interface ErrorState {
  message: string;
  status?: number;
  body?: unknown;
  /** Stamp shown when the error comes from an example or a synthetic answer, not from the service. */
  marker?: string;
}

interface Props {
  provider: ProviderDefinition;
  /** Only the active workspace shows its main area and fills the rail; the others keep their state hidden. */
  active: boolean;
  railSlot: HTMLElement | null;
  /** Whether a key is available for the provider (the server's or the tester's); null while unknown. */
  configured: boolean | null;
  /** Opens the Configuración area, where the tester adds a key. */
  onOpenSettings: () => void;
  /** `examples` and `synthetic` answer without calling the service: they touch neither the balance nor the credits. */
  dataMode: DataMode;
  /** Whether the test database is configured; null while unknown. */
  storageOk: boolean | null;
}

/** Key added to the saved request so a saved answer can be matched to the operation that produced it. */
const OPERATION_KEY = '_operacion';

/** Query string (with its `?`) of a saved GET request, rebuilt from its parameters for the "Fuente" sheet. */
function queryFromParams(params: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    for (const item of Array.isArray(v) ? v : [v]) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(item))}`);
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

const PERSONAL_DATA_NOTICE = 'Esta consulta devuelve datos personales de contacto. Úsala solo con fines autorizados y conforme a la Ley N.° 29733.';

const CHARGE_NOTE_ES = {
  'on-empty': 'Puede cobrar créditos aunque no haya coincidencias.',
  'free-on-empty': 'No cobra créditos si no hay coincidencias.',
} as const;

const BLANK_OPTION: Option = { value: '', label: 'Sin especificar' };
const BOOLEAN_OPTIONS: Option[] = [BLANK_OPTION, { value: 'true', label: 'Sí' }, { value: 'false', label: 'No' }];

interface CostBounds {
  unit: number | null;
  /** How many results or identifiers the estimate assumes; null when it cannot be known. */
  units: number | null;
  unitsKind: 'results' | 'identifiers' | null;
  max: number | null;
}

/** Credits one run can use at most: the unit price, times the number of results or identifiers for per-result operations. */
function costBounds(op: Operation, values: FormValues): CostBounds {
  const unit = op.costCredits;
  if (unit === null) return { unit, units: null, unitsKind: null, max: null };
  if (!op.perResult) return { unit, units: null, unitsKind: null, max: unit };

  // Identify operations bill per identifier sent (at most), not per page.
  if (/identifier/i.test(op.costUnit)) {
    const n = op.params.filter((p) => p.kind === 'list' && p.name !== 'fields').reduce((sum, p) => sum + listItems(values[p.name] ?? '').length, 0);
    return n > 0 ? { unit, units: n, unitsKind: 'identifiers', max: unit * n } : { unit, units: null, unitsKind: null, max: null };
  }

  const field = op.params.find((p) => p.name === 'page_size' || p.name === 'limit');
  const raw = (values[field?.name ?? ''] ?? '').trim() || field?.defaultValue || '';
  const n = Number(raw);
  // A page_size default of 0 means "no limit": the maximum is unknown. A limit of 0 means "count only".
  const known = raw !== '' && Number.isFinite(n) && (field?.name === 'limit' ? n >= 0 : n > 0);
  return known ? { unit, units: n, unitsKind: 'results', max: unit * n } : { unit, units: null, unitsKind: null, max: null };
}

/** Form content of an operation before the tester touches it: its first ready-made example. */
function defaultsOf(op: Operation): FormValues {
  return op.examples[0]?.values ?? {};
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function CatalogWorkspace({ provider, active, railSlot, configured, onOpenSettings, dataMode, storageOk }: Props) {
  const simulated = dataMode !== 'real';
  const synthetic = dataMode === 'synthetic';
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, FormValues>>({});
  const [results, setResults] = useState<Record<string, Result>>({});
  const [view, setView] = useState<'clasificacion' | 'json'>('clasificacion');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ErrorState | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  /** Which key the balance was last read with ('server' or the tester's key); a new key reads it again. */
  const balanceRead = useRef<string | null>(null);
  const ownKey = useProviderKeys()[provider.id]?.value ?? 'server';
  /** Credits used by queries since the page was opened (memory only). */
  const [sessionCredits, setSessionCredits] = useState(0);
  const [plan, setPlan] = usePlan(provider);
  const [source, setSource] = useState<SourceRecord | null>(null);
  const [attemptedFor, setAttemptedFor] = useState<string | null>(null);
  const [scenarioIds, setScenarioIds] = useState<Record<string, string>>({});
  /** How many times each operation asked for "Regenerar": it changes the seed of the synthetic sample. */
  const [seedBumps, setSeedBumps] = useState<Record<string, number>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [probe, setProbe] = useState<ProbeState>(PROBE_IDLE);
  /** Outcome of saving the last live answer of each operation. */
  const [saves, setSaves] = useState<Record<string, SaveState>>({});
  const lastPayload = useRef<Record<string, SavePayload>>({});
  const saveToken = useRef<Record<string, number>>({});
  /** Operations whose saved answer was already preloaded, so it happens once. */
  const preloaded = useRef<Set<string>>(new Set());

  useEffect(() => {
    let live = true;
    setCatalogError(false);
    loadCatalog(provider)
      .then((c) => {
        if (!live) return;
        setCatalog(c);
        setSelectedId((cur) => cur ?? c.groups[0]?.operations[0]?.id ?? null);
      })
      .catch(() => live && setCatalogError(true));
    return () => {
      live = false;
    };
  }, [provider, attempt]);

  // First balance read happens when the provider is first shown, configured and in real mode (it is a real call).
  useEffect(() => {
    if (!active || simulated || configured !== true || !provider.balance || balanceRead.current === ownKey) return;
    if (balanceRead.current !== null) setBalance(null);
    balanceRead.current = ownKey;
    void fetchBalance(provider).then((b) => b !== null && balanceRead.current === ownKey && setBalance(b));
  }, [active, simulated, configured, provider, ownKey]);

  const op = useMemo(() => catalog?.operations.find((o) => o.id === selectedId) ?? null, [catalog, selectedId]);
  const scenarios = useScenarios(provider, op ? { kind: 'catalog', path: op.path, method: op.method } : null, dataMode === 'examples');
  const spec = useProviderSpec(provider, synthetic);
  const scenario = (op && scenarios.find((s) => s.id === scenarioIds[op.id])) || defaultScenario(scenarios);
  const opValues: FormValues = (op && (values[op.id] ?? defaultsOf(op))) || {};
  const rawResult = op ? (results[op.id] ?? null) : null;
  // Saved results are never shown among synthetic data.
  const result = synthetic && rawResult?.source.historical ? null : rawResult;
  /** Only some operations are saved (and so have a history); see `persistence` in the provider. */
  const rule = op ? provider.persistence?.[op.path] : undefined;
  const history = useHistory({ enabled: active && !synthetic && rule !== undefined, storage: storageOk, tipo: rule?.type ?? null, preset: null, limite: 60 });
  const ofOperation = useCallback(
    (item: HistoryItem) => typeof item.cuerpo === 'object' && item.cuerpo !== null && (item.cuerpo as Record<string, unknown>)[OPERATION_KEY] === op?.path,
    [op],
  );
  const attempted = op !== null && attemptedFor === op.id;

  /** Brings a saved consulta back through the normal pipeline; `auto` (preload) never overwrites a result that is already on screen. */
  const showSaved = useCallback(
    async (item: HistoryItem, operation: Operation, auto: boolean) => {
      const res = await getHistory(item.idConsulta);
      if (res.status !== 'ok') return;
      const d = res.item;
      const { [OPERATION_KEY]: _op, ...params } = (typeof d.cuerpo === 'object' && d.cuerpo !== null && !Array.isArray(d.cuerpo) ? d.cuerpo : {}) as Record<string, unknown>;
      void _op;
      const at = new Date(d.fechaEjecucion);
      const record: SourceRecord = {
        endpoint: operation.path,
        method: operation.method.toUpperCase() as 'GET' | 'POST',
        query: operation.method === 'get' ? queryFromParams(params) : undefined,
        body: params,
        provider: provider.name,
        response: d.respuesta,
        ms: d.duracionMs ?? undefined,
        at,
        rows: countRecords(d.respuesta),
        creditsCharged: 0,
        historical: { idConsulta: d.idConsulta, fechaEjecucion: at },
      };
      const saved: Result = { source: record, data: d.respuesta, charged: 0, estimate: null, left: null };
      setResults((r) => (auto && r[operation.id] && !r[operation.id].source.historical ? r : { ...r, [operation.id]: saved }));
      setError(null);
      setView('clasificacion');
    },
    [provider.name],
  );

  // Opening an operation with nothing on screen preloads its latest saved answer: no credits are spent.
  useEffect(() => {
    if (!op || !rule || history.state !== 'ready' || history.key !== `${rule.type}|*` || preloaded.current.has(op.id)) return;
    preloaded.current.add(op.id);
    const cur = results[op.id];
    if (cur && !cur.source.historical) return;
    const latest = history.items.find(ofOperation);
    if (latest) void showSaved(latest, op, true);
  }, [op, rule, history.state, history.key, history.items, ofOperation, results, showSaved]);

  /** Runs after the answer is on screen; a newer save for the same operation supersedes an older one. */
  const save = async (opId: string, payload: SavePayload) => {
    lastPayload.current[opId] = payload;
    const token = (saveToken.current[opId] = (saveToken.current[opId] ?? 0) + 1);
    setSaves((s) => ({ ...s, [opId]: { status: 'saving' } }));
    const outcome = await saveSearch(payload);
    if (token !== saveToken.current[opId]) return;
    setSaves((s) => ({ ...s, [opId]: outcome.ok ? { status: 'saved', result: outcome } : { status: 'error', result: outcome } }));
    if (outcome.ok) history.reload();
  };

  const selectOp = (id: string) => {
    setSelectedId(id);
    setError(null);
  };

  const setValue = (name: string, value: string) => {
    if (!op) return;
    setValues((all) => ({ ...all, [op.id]: { ...(all[op.id] ?? defaultsOf(op)), [name]: value } }));
  };

  const reset = () => {
    if (!op) return;
    setValues((all) => ({ ...all, [op.id]: {} }));
    setAttemptedFor(null);
    setError(null);
  };

  /** Fills the whole form with one of the operation's ready-made examples; an empty id clears it. */
  const chooseExample = (id: string) => {
    if (!op) return;
    const example = op.examples.find((e) => e.id === id);
    setValues((all) => ({ ...all, [op.id]: example ? { ...example.values } : {} }));
    setAttemptedFor(null);
    setError(null);
  };

  const built = op ? buildRequest(op, opValues) : null;
  const validation = op && attempted ? validate(op, opValues) : null;
  const pendingRequest = op ? (built?.ok ? built.request : previewRequest(op, opValues)) : null;

  const sourceOf = (req: NonNullable<typeof pendingRequest>): SourceRecord => ({
    endpoint: req.path,
    method: req.method.toUpperCase() as 'GET' | 'POST',
    query: req.query,
    body: req.params,
    provider: provider.name,
    ...(simulated ? { simulated: true, synthetic: synthetic || undefined } : {}),
  });

  const run = async (bump = op ? (seedBumps[op.id] ?? 0) : 0) => {
    if (!op) return;
    setAttemptedFor(op.id);
    const b = buildRequest(op, opValues);
    if (!b.ok) return;
    const { request } = b;
    if (dataMode === 'examples' && !scenario) return;
    if (synthetic && !spec) return;
    const target: ScenarioTarget = { kind: 'catalog', path: op.path, method: op.method };
    // Synthetic: the sample is built from this exact request, so it follows the data on screen.
    const runScenario = synthetic
      ? syntheticScenario(provider, generateSynthetic({ providerId: provider.id, spec, target, request: request.params, seed: syntheticSeed(provider.id, target, request.params, bump) }))
      : scenario;
    const before = balance;
    setLoading(true);
    setError(null);
    try {
      if (simulated && runScenario) {
        // Nothing leaves the browser: the answer is a documented example or invented data, so there is no balance to read and nothing to add to the session tally.
        const { data, ms } = await callOperationMock(provider, runScenario);
        const at = new Date();
        const rows = countRecords(data);
        const estimate = op.costCredits === null ? null : op.perResult ? op.costCredits * rows : op.costCredits;
        const record: SourceRecord = {
          ...sourceOf(request),
          response: data,
          ms,
          at,
          rows,
          creditsCharged: 0,
          simulated: true,
          synthetic: synthetic || undefined,
          scenario: { label: runScenario.label, sourceLabel: runScenario.sourceLabel },
        };
        setResults((r) => ({ ...r, [op.id]: { source: record, data, charged: 0, estimate, left: null } }));
        setView('clasificacion');
        return;
      }
      const { data, ms, creditsUsed } = await callOperation(provider, request);
      const at = new Date();
      const rows = countRecords(data);
      const estimate = op.costCredits === null ? null : op.perResult ? op.costCredits * rows : op.costCredits;
      const record: SourceRecord = { ...sourceOf(request), response: data, ms, at, rows };
      setResults((r) => ({ ...r, [op.id]: { source: record, data, charged: null, estimate, left: null } }));
      setView('clasificacion');

      // Only profile enrichment is saved, and never with personal contact data.
      const persist = provider.persistence?.[op.path];
      setSaves((s) => ({ ...s, [op.id]: { status: 'idle' } }));
      if (storageOk && persist && (persist.when?.(request.params) ?? true)) {
        void save(op.id, {
          tipo: persist.type,
          preset: null,
          cuerpo: { ...redactParams(request.params), [OPERATION_KEY]: op.path },
          respuesta: redactContact(data),
          duracionMs: ms,
          fechaEjecucion: new Date(at.getTime() - ms).toISOString(),
        });
      }

      // Real cost = the provider's cost header when it has one, otherwise balance before minus balance after.
      // The balance endpoint is free.
      const isBalanceOp = provider.balance?.path === op.path;
      let after: number | null = null;
      if (isBalanceOp) after = readBalance(provider, data);
      else if (provider.balance) after = await fetchBalance(provider);

      let charged: number | null = null;
      if (creditsUsed !== null) charged = creditsUsed;
      else if (isBalanceOp) charged = 0;
      else if (before !== null && after !== null && before >= after) charged = round(before - after);
      if (after !== null) setBalance(after);
      setResults((r) =>
        r[op.id]?.source.at === at
          ? { ...r, [op.id]: { ...r[op.id], charged, left: after, source: { ...record, creditsCharged: charged, creditsRemaining: after } } }
          : r,
      );
      setSessionCredits((n) => round(n + (charged ?? estimate ?? 0)));
    } catch (e) {
      if (e instanceof CatalogError) setError({ message: e.message, status: e.status || undefined, body: e.body, marker: simulated ? simulationMarker(synthetic) : undefined });
      else setError({ message: 'No se pudo conectar con el servicio de datos. Intenta de nuevo o avisa al administrador del módulo.' });
    } finally {
      setLoading(false);
    }
  };

  /** Real runs spend credits: check the form, then ask first, unless the tester asked not to be asked again during this session. */
  const requestRun = () => {
    if (!op) return;
    setAttemptedFor(op.id);
    if (!buildRequest(op, opValues).ok) return;
    if (!simulated && op.costCredits !== 0 && !readSkipConfirm(provider.id)) {
      setConfirmOpen(true);
      return;
    }
    void run();
  };

  const regenerate = () => {
    if (!op) return;
    const next = (seedBumps[op.id] ?? 0) + 1;
    setSeedBumps((all) => ({ ...all, [op.id]: next }));
    void run(next);
  };

  /** "Probar conexión": the balance endpoint is free, so this never spends credits. */
  const probeConnection = async () => {
    setProbe({ status: 'checking' });
    const result = await probeBalance(provider);
    if (result.status === 'ok' && result.balance !== null) setBalance(result.balance);
    setProbe(result);
  };

  // ---------- Derived copy ----------

  const bounds: CostBounds = op ? costBounds(op, opValues) : { unit: null, units: null, unitsKind: null, max: null };
  const money = (credits: number) => (hasUsdPrice(plan) ? formatUsd(credits * usdPerCredit(plan)) : null);
  const showPlanPicker = provider.pricingPlans.some(hasUsdPrice);
  // While simulating there is no balance to compare with and no key to wait for.
  const over = !simulated && balance !== null && bounds.max !== null && bounds.max > balance;
  const usedPct = balance !== null && bounds.max !== null ? Math.min(100, (bounds.max / Math.max(balance, 1)) * 100) : 0;
  const liveDisabled = !simulated && configured === false;

  // Form sections: what the operation needs, the fields most worth filling, and the rest (collapsed).
  const requiredFields = op ? op.params.filter((p) => p.required || fieldInRule(op, p)) : [];
  const optionalFields = op ? op.params.filter((p) => !requiredFields.includes(p)) : [];
  const mainFields = optionalFields.filter((p, i) => p.example !== undefined || p.kind === 'enum' || i < 6);
  const advancedFields = optionalFields.filter((p) => !mainFields.includes(p));
  const advancedActive = advancedFields.filter((p) => (opValues[p.name] ?? '').trim() !== '').length;
  const sectionCount = [requiredFields, mainFields, advancedFields].filter((list) => list.length > 0).length;
  const syntheticPlan = useMemo(
    () => (op ? planSynthetic(spec, { kind: 'catalog', path: op.path, method: op.method }, pendingRequest?.params ?? {}) : null),
    [op, spec, pendingRequest],
  );
  const ruleFieldTag = (p: ParamField) => (!p.required && op && fieldInRule(op, p) ? 'uno de estos datos' : null);
  const currentExample = op ? (op.examples.find((e) => sameValues(e.values, opValues))?.id ?? '') : '';

  const fuenteText = (r: Result) => {
    if (r.source.historical) return `${provider.name}, ${op?.label ?? ''}, guardado el ${formatSavedAt(r.source.historical.fechaEjecucion)}`;
    if (r.source.synthetic && r.source.scenario) return r.source.scenario.sourceLabel;
    if (r.source.simulated && r.source.scenario) return `${r.source.scenario.sourceLabel} · escenario «${r.source.scenario.label}»`;
    const when = (r.source.at ?? new Date()).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
    return `${provider.name}, ${op?.label ?? ''}, ${when}`;
  };

  const railStatus = catalogError ? 'error' : catalog ? 'ready' : 'loading';

  return (
    <>
      {active &&
        railSlot &&
        createPortal(
          <CatalogRailBody
            status={railStatus}
            groups={catalog?.groups ?? []}
            selectedId={selectedId}
            onSelect={selectOp}
            onRetry={() => setAttempt((a) => a + 1)}
            balance={balance}
            sessionCredits={sessionCredits}
            plan={plan}
            dataMode={dataMode}
            probe={probe}
            onProbe={() => void probeConnection()}
          />,
          railSlot,
        )}

      <main className="work" hidden={!active}>
        <header className="question">
          <div>
            <h1>{op ? op.label : provider.name}</h1>
            {op ? (
              <>
                {op.detail && <p>{op.detail}</p>}
                {costSentenceEs(op) && (
                  <p>
                    {costSentenceEs(op)}.{op.chargeNote ? ` ${CHARGE_NOTE_ES[op.chargeNote]}` : ''}
                  </p>
                )}
              </>
            ) : (
              <p>{provider.tagline}</p>
            )}
          </div>
        </header>

        <MethodNote provider={provider} />

        {catalogError && (
          <section className="state error" role="alert">
            <h2>No se pudo cargar la lista de operaciones</h2>
            <p>Revisa tu conexión e inténtalo de nuevo. Si el problema sigue, avisa al administrador del módulo.</p>
            <div className="actions">
              <button type="button" className="secondary" onClick={() => setAttempt((a) => a + 1)}>
                Reintentar
              </button>
            </div>
          </section>
        )}

        {!catalog && !catalogError && (
          <section className="state" role="status" aria-label="Cargando operaciones">
            <div className="params-loading">
              <span className="skeleton" />
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
          </section>
        )}

        {op && (
          <>
            {op.personalData && (
              <p className="notice">
                <Info />
                {PERSONAL_DATA_NOTICE}
              </p>
            )}
            {op.deprecated && (
              <p className="notice">
                <Info />
                El proveedor marcó esta operación como obsoleta; puede dejar de funcionar.
              </p>
            )}

            <section className="filters" aria-label="Datos de la consulta">
              {op.examples.length > 0 && (
                <div className="example-bar">
                  <SingleCombo
                    label="Casos de ejemplo"
                    value={currentExample}
                    options={[{ value: '', label: 'Personalizado' }, ...op.examples.map((e) => ({ value: e.id, label: e.label }))]}
                    onChange={chooseExample}
                  />
                  <p className="filter-note">Elige un caso para llenar todos los datos y ajústalo si quieres.</p>
                </div>
              )}

              {requiredFields.length > 0 && (
                <FormSection title="Obligatorios" showTitle={sectionCount > 1}>
                  {requiredFields.map((p) => (
                    <FieldControl
                      key={p.name}
                      opId={op.id}
                      field={p}
                      tag={ruleFieldTag(p)}
                      value={opValues[p.name] ?? ''}
                      error={validation?.fields[p.name]}
                      onChange={(v) => setValue(p.name, v)}
                    />
                  ))}
                </FormSection>
              )}

              {mainFields.length > 0 && (
                <FormSection title="Principales" showTitle={sectionCount > 1}>
                  {mainFields.map((p) => (
                    <FieldControl
                      key={p.name}
                      opId={op.id}
                      field={p}
                      tag={null}
                      value={opValues[p.name] ?? ''}
                      error={validation?.fields[p.name]}
                      onChange={(v) => setValue(p.name, v)}
                    />
                  ))}
                </FormSection>
              )}

              {advancedFields.length > 0 && (
                <details className="form-advanced" key={op.id} open={advancedActive > 0}>
                  <summary>
                    Avanzados ({advancedFields.length})
                    {advancedActive > 0 && <span className="form-advanced-active"> · {advancedActive} con datos</span>}
                  </summary>
                  <div className="filter-grid catalog-grid">
                    {advancedFields.map((p) => (
                      <FieldControl
                        key={p.name}
                        opId={op.id}
                        field={p}
                        tag={null}
                        value={opValues[p.name] ?? ''}
                        error={validation?.fields[p.name]}
                        onChange={(v) => setValue(p.name, v)}
                      />
                    ))}
                  </div>
                </details>
              )}

              {op.params.length === 0 && <p className="filter-note form-empty">Esta operación no necesita datos: solo ejecútala.</p>}

              {validation && validation.general.length > 0 && (
                <div className="form-problems" role="alert">
                  {validation.general.map((m) => (
                    <p key={m}>{m}</p>
                  ))}
                </div>
              )}
              {validation && Object.keys(validation.fields).length > 0 && (
                <div className="form-problems" role="alert">
                  <p>Revisa los datos marcados antes de ejecutar la consulta.</p>
                </div>
              )}

              {op.params.length > 0 && (
                <div className="filters-foot">
                  <span style={{ flex: 1 }} />
                  <button type="button" className="text-button" onClick={reset}>
                    <Reset />
                    Limpiar
                  </button>
                </div>
              )}

              <div className="filters-foot">
                <button type="button" className="text-button" onClick={() => pendingRequest && setSource(sourceOf(pendingRequest))}>
                  <Code />
                  Ver solicitud
                </button>
                <span style={{ flex: 1 }} />
                <div className="run">
                  {dataMode === 'examples' && (
                    <ScenarioPicker scenarios={scenarios} value={scenario?.id ?? ''} onChange={(id) => setScenarioIds((all) => ({ ...all, [op.id]: id }))} />
                  )}
                  {synthetic && <SyntheticLine count={syntheticPlan?.count ?? 0} disabled={spec === null || loading} onRegenerate={regenerate} />}
                  <div className="meter-col">
                    <div className={`meter${over ? ' over' : ''}`} id="live-off-note" aria-live="polite">
                      {simulated && (
                        <>
                          <strong>{simulationMarker(synthetic)}:</strong> no consume créditos.{' '}
                        </>
                      )}
                      {liveDisabled ? (
                        <>La búsqueda en vivo con {provider.name} necesita tu clave de acceso</>
                      ) : over ? (
                        <>
                          Puede usar <strong>{creditsText(bounds.max ?? 0)}</strong> pero quedan <strong>{creditsText(balance ?? 0)}</strong>.
                          {bounds.unitsKind === 'results' ? ' Baja la cantidad de resultados.' : ''}
                        </>
                      ) : bounds.unit === null ? (
                        <>El proveedor no indica el costo de esta operación.</>
                      ) : bounds.unit === 0 ? (
                        <>{simulated ? 'Una consulta real tampoco consume créditos.' : 'Esta consulta no consume créditos.'}</>
                      ) : op.perResult ? (
                        <>
                          {simulated ? 'Una consulta real usaría' : 'Usará'} <strong>{creditsText(bounds.unit)}</strong> por {unitEs(op.costUnit)}
                          {bounds.units !== null && bounds.max !== null && (
                            <>
                              ; con {bounds.units.toLocaleString('es-PE')} {unitsWord(bounds)}, {op.costFrom ? 'desde' : 'hasta'} <strong>{creditsText(bounds.max)}</strong>
                              {money(bounds.max) ? <> · ≈ {money(bounds.max)}</> : null}
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          {simulated ? 'Una consulta real usaría' : 'Usará'} <strong>{creditsText(bounds.unit)}</strong>
                          {money(bounds.unit) ? <> · ≈ {money(bounds.unit)}</> : null}
                        </>
                      )}
                      {!simulated && !liveDisabled && balance !== null && <span className="meter-sub">Disponibles: {creditsText(balance)}</span>}
                      {!liveDisabled && op.costFrom && op.perResult && <span className="meter-sub">Puede sumar créditos por grupos de datos adicionales.</span>}
                      {!liveDisabled && op.chargeNote && <span className="meter-sub">{CHARGE_NOTE_ES[op.chargeNote]}</span>}
                      {!simulated && !liveDisabled && balance !== null && bounds.max !== null && bounds.max > 0 && (
                        <div className="capacity" aria-hidden="true">
                          <i style={{ width: `${100 - usedPct}%` }} />
                          <i className="cost" style={{ width: `${usedPct}%` }} />
                        </div>
                      )}
                    </div>
                    {showPlanPicker ? (
                      <div className="plan-pick">
                        <SingleCombo
                          label="Precio de referencia"
                          value={plan.id}
                          options={provider.pricingPlans.map((p) => ({ value: p.id, label: p.label }))}
                          onChange={setPlan}
                        />
                      </div>
                    ) : (
                      provider.pricingNote && <p className="plan-note">{provider.pricingNote}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="primary"
                    onClick={requestRun}
                    disabled={loading || over || liveDisabled || (dataMode === 'examples' && !scenario) || (synthetic && spec === null)}
                    aria-describedby={liveDisabled ? 'live-off-note' : undefined}
                    title={liveDisabled ? `Agrega tu clave de ${provider.name} en Configuración para usar la búsqueda en vivo` : undefined}
                  >
                    {loading ? (
                      <span className="loader" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                    ) : (
                      <Play />
                    )}
                    {loading ? 'Consultando…' : 'Ejecutar consulta'}
                  </button>
                </div>
              </div>
            </section>

            {rule && (
              <HistoryBar
                list={history}
                selectedId={result?.source.historical?.idConsulta ?? null}
                onSelect={(item) => void showSaved(item, op, false)}
                filter={ofOperation}
              />
            )}

            {error && (
              <section className="state error" role="alert">
                <h2>
                  La consulta no se completó{error.status ? ` (error ${error.status})` : ''}
                  {error.marker && <span className="sample-flag">{error.marker}</span>}
                </h2>
                <p>{error.message}</p>
                {error.body !== undefined && error.body !== null && (
                  <details className="error-detail">
                    <summary>Ver detalle técnico</summary>
                    <JsonView value={error.body} short label="Detalle técnico del error" filename="error.json" />
                  </details>
                )}
              </section>
            )}

            {!result && !error && (
              <section className="state">
                {synthetic ? (
                  <>
                    <h2>Completa los datos y genera una muestra</h2>
                    <p>
                      Los datos son sintéticos: se inventan con la forma de la respuesta de {provider.name} y siguiendo lo que escribiste. No son datos reales ni gastan
                      créditos.
                    </p>
                  </>
                ) : simulated ? (
                  <>
                    <h2>Completa los datos, elige un escenario y ejecuta la consulta</h2>
                    <p>
                      Los datos son ejemplos de la documentación: cada escenario muestra lo que la documentación de {provider.name} dice que devuelve esta operación en esa
                      situación. No gasta créditos.
                    </p>
                  </>
                ) : liveDisabled ? (
                  <>
                    <h2>La búsqueda en vivo con {provider.name} necesita tu clave de acceso</h2>
                    <p>
                      Para usarla necesitas una clave de acceso (API key) de {provider.name}.{' '}
                      <button type="button" className="text-button" onClick={onOpenSettings}>
                        Agrega tu clave en Configuración.
                      </button>
                    </p>
                  </>
                ) : (
                  <>
                    <h2>Completa los datos y ejecuta la consulta</h2>
                    <p>Antes de ejecutar, el medidor te indica cuántos créditos va a usar. Al terminar verás cuántos usó en realidad.</p>
                  </>
                )}
              </section>
            )}

            {result && !error && (
              <section className="cuadro" aria-labelledby="result-title">
                <div className="cuadro-head">
                  <div>
                    <h2 id="result-title">
                      Resultado de la consulta
                      {result.source.simulated && <span className="sample-flag">{simulationMarker(result.source.synthetic)}</span>}
                      {result.source.historical && <span className="sample-flag">Histórico</span>}
                    </h2>
                    <p className="meta">
                      {result.source.historical && `Resultado guardado el ${formatSavedAt(result.source.historical.fechaEjecucion)} · no consumió créditos ahora. `}
                      {recordsText(result.data)}
                    </p>
                  </div>
                  <div className="tabs" role="tablist" aria-label="Vista del resultado">
                    <button type="button" role="tab" className="tab" aria-selected={view === 'clasificacion'} onClick={() => setView('clasificacion')}>
                      Clasificación
                    </button>
                    <button type="button" role="tab" className="tab" aria-selected={view === 'json'} onClick={() => setView('json')}>
                      JSON crudo
                    </button>
                  </div>
                </div>

                {view === 'clasificacion' ? (
                  <div className="result-body">
                    <GenericResult data={result.data} />
                  </div>
                ) : (
                  <JsonView value={result.data} label="Respuesta cruda del servicio" filename="respuesta.json" />
                )}

                <div className="cuadro-foot">
                  <div>
                    <Fuente text={fuenteText(result)} onSource={() => setSource(result.source)} />
                    <CostLine result={result} plan={plan} />
                    {storageOk && rule && !result.source.simulated && !result.source.historical && op && (
                      <SaveStatus
                        state={saves[op.id] ?? { status: 'idle' }}
                        onRetry={() => {
                          const payload = lastPayload.current[op.id];
                          if (payload) void save(op.id, payload);
                        }}
                      />
                    )}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {source && <SourceSheet source={source} onClose={() => setSource(null)} />}
      {confirmOpen && op && (
        <ConfirmRealDialog
          summary={{
            providerName: provider.name,
            operation: op.label,
            credits: bounds.max,
            creditsText: bounds.max !== null ? creditsText(bounds.max) : null,
            usd: bounds.max !== null ? money(bounds.max) : null,
            balanceText: balance !== null ? creditsText(balance) : null,
          }}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={(skipFuture) => {
            if (skipFuture) writeSkipConfirm(provider.id);
            setConfirmOpen(false);
            void run();
          }}
        />
      )}
    </>
  );
}

/** One block of the form: a caption (when there is more than one block) and a grid of fields. */
function FormSection({ title, showTitle, children }: { title: string; showTitle: boolean; children: ReactNode }) {
  return (
    <div className="form-section">
      {showTitle && <h3 className="form-section-title">{title}</h3>}
      <div className="filter-grid catalog-grid">{children}</div>
    </div>
  );
}

function unitsWord(b: CostBounds): string {
  const n = b.units ?? 0;
  if (b.unitsKind === 'identifiers') return n === 1 ? 'identificador' : 'identificadores';
  return n === 1 ? 'resultado' : 'resultados';
}

function recordsText(data: unknown): string {
  const n = countRecords(data);
  if (n === 0) return 'Sin registros.';
  return n === 1 ? '1 registro.' : `${n.toLocaleString('es-PE')} registros.`;
}

/** One-line cost of the query on screen: the real charge when measured, otherwise an estimate. */
function CostLine({ result, plan }: { result: Result; plan: PricingPlan }) {
  const money = (credits: number) => (hasUsdPrice(plan) ? ` ≈ ${formatUsd(credits * usdPerCredit(plan))}` : '');
  const left = result.left !== null ? ` · Te quedan ${creditsText(result.left)}` : '';
  if (result.source.historical) return <p className="cost-status">Histórico: no consumió créditos ahora.</p>;
  if (result.source.simulated) {
    return <p className="cost-status">{simulationMarker(result.source.synthetic)}: no consumió créditos.</p>;
  }
  if (result.charged !== null) {
    return result.charged === 0 ? (
      <p className="cost-status">Esta consulta no consumió créditos.{left}</p>
    ) : (
      <p className="cost-status">
        Esta consulta usó {creditsText(result.charged)}
        {money(result.charged)}
        {left}
      </p>
    );
  }
  if (result.estimate !== null) {
    return (
      <p className="cost-status">
        Costo estimado: {creditsText(result.estimate)}
        {money(result.estimate)}
      </p>
    );
  }
  return <p className="cost-status">El proveedor no indica el costo de esta consulta.</p>;
}

interface FieldControlProps {
  opId: string;
  field: ParamField;
  /** Small note after the label, e.g. when the field belongs to a "one of these" group. */
  tag: string | null;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}

function FieldControl({ opId, field, tag, value, error, onChange }: FieldControlProps) {
  const id = `${opId}-${field.name}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const notes = [field.required ? 'obligatorio' : tag, field.kind === 'list' ? 'una por línea' : null].filter(Boolean);
  const label = `${field.label}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`;
  const hint = field.description.split('\n')[0];
  const help = paramHelp(field);

  if (field.kind === 'json' || field.kind === 'list') {
    return <AreaField id={id} field={field} label={label} value={value} error={error} onChange={onChange} />;
  }

  if (field.kind === 'enum' || field.kind === 'boolean') {
    const options: Option[] =
      field.kind === 'boolean'
        ? BOOLEAN_OPTIONS
        : [BLANK_OPTION, ...(field.options ?? []).map((o) => ({ value: o.value, label: o.label }))];
    return (
      <div>
        <SingleCombo label={label} value={value} options={options} onChange={onChange} />
        {help && <p className={`field-help${help.original ? ' original' : ''}`}>{help.text}</p>}
        {error && (
          <div className="param-error" role="alert">
            {error}
          </div>
        )}
      </div>
    );
  }

  // For numbers the real default is more useful than the spec's example (page_size: example 10, default 100).
  const placeholder =
    field.kind === 'number' && field.defaultValue
      ? `Predeterminado: ${field.defaultValue}`
      : field.example
        ? `Ej.: ${field.example}`
        : field.defaultValue
          ? `Predeterminado: ${field.defaultValue}`
          : '';
  return (
    <div className="field">
      <label htmlFor={id} title={hint || undefined}>
        {label}
      </label>
      <input
        id={id}
        className="control text-input"
        type="text"
        inputMode={field.kind === 'number' ? 'decimal' : undefined}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={[help ? `${id}-help` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {help && (
        <p className={`field-help${help.original ? ' original' : ''}`} id={`${id}-help`}>
          {help.text}
        </p>
      )}
      {error && (
        <div className="param-error" id={`${id}-error`} role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/** Placeholder of a multi-line field: the spec's example, one item per line for lists. */
function areaPlaceholder(field: ParamField): string {
  if (!field.example) return '';
  if (field.kind === 'list') {
    try {
      const items: unknown = JSON.parse(field.example);
      if (Array.isArray(items)) return `Ej.:\n${items.map(String).join('\n')}`;
    } catch {
      /* not JSON: show it as is */
    }
  }
  return `Ej.: ${field.example.slice(0, 200)}`;
}

interface AreaFieldProps {
  id: string;
  field: ParamField;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}

/** Multi-line field: lists (one item per line) and JSON editors (checked when the tester leaves the field). */
function AreaField({ id, field, label, value, error, onChange }: AreaFieldProps) {
  const [left, setLeft] = useState(false);
  const isJsonField = field.kind === 'json';
  const jsonError = isJsonField && left && value.trim() !== '' && !isJson(value) ? JSON_FORMAT_MESSAGE : undefined;
  const shown = error ?? jsonError;
  const base = paramHelp(field);
  const options = field.itemOptions ? `Valores válidos: ${field.itemOptions.join(', ')}.` : '';
  const help = base || options ? { text: [base?.text ?? '', options].filter(Boolean).join(' '), original: base?.original ?? false } : null;
  const describedBy = [help ? `${id}-help` : '', shown ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field field-wide">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        className={`control text-area${isJsonField ? ' code' : ''}`}
        rows={isJsonField ? 8 : 3}
        value={value}
        placeholder={areaPlaceholder(field)}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={shown ? true : undefined}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setLeft(true)}
      />
      {help && (
        <p className={`field-help${help.original ? ' original' : ''}`} id={`${id}-help`}>
          {help.text}
        </p>
      )}
      {shown && (
        <div className="param-error" id={`${id}-error`} role="alert">
          {shown}
        </div>
      )}
    </div>
  );
}
