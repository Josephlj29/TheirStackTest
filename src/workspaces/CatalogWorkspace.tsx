import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CatalogError, callOperation, callOperationMock, fetchBalance, readBalance } from '../api/catalog';
import { Fuente } from '../components/Figures';
import { SingleCombo } from '../components/Combo';
import { ScenarioPicker } from '../components/ScenarioPicker';
import { countRecords, GenericResult } from '../components/GenericResult';
import { Code, Info, Play, Reset, Sliders } from '../components/Icons';
import { JsonView } from '../components/JsonView';
import { MethodNote } from '../components/MethodNote';
import { CatalogRailBody } from '../components/Rail';
import { SourceSheet, type SourceRecord } from '../components/SourceSheet';
import { buildRequest, fieldInRule, JSON_FORMAT_MESSAGE, listItems, previewRequest, sameValues, validate, type FormValues } from '../lib/catalogRequest';
import { costSentenceEs, creditsText, loadCatalog, unitEs, type Catalog, type Operation, type ParamField } from '../lib/openapiCatalog';
import { formatUsd, hasUsdPrice, usdPerCredit, type PricingPlan } from '../lib/pricing';
import { defaultScenario } from '../lib/mock/scenarios';
import { useScenarios } from '../lib/mock/useScenarios';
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
  /** The error comes from a simulated scenario, not from the service. */
  simulated?: boolean;
}

interface Props {
  provider: ProviderDefinition;
  /** Only the active workspace shows its main area and fills the rail; the others keep their state hidden. */
  active: boolean;
  railSlot: HTMLElement | null;
  /** Whether the server holds the provider's credentials; null while unknown. */
  configured: boolean | null;
  /** Simulated mode: runs answer with a documented scenario and touch neither the service nor the balance. */
  simulated: boolean;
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

export function CatalogWorkspace({ provider, active, railSlot, configured, simulated }: Props) {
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
  const balanceRead = useRef(false);
  /** Credits used by queries since the page was opened (memory only). */
  const [sessionCredits, setSessionCredits] = useState(0);
  const [plan, setPlan] = usePlan(provider);
  const [source, setSource] = useState<SourceRecord | null>(null);
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const [attemptedFor, setAttemptedFor] = useState<string | null>(null);
  const [scenarioIds, setScenarioIds] = useState<Record<string, string>>({});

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
    if (!active || simulated || configured !== true || !provider.balance || balanceRead.current) return;
    balanceRead.current = true;
    void fetchBalance(provider).then((b) => b !== null && setBalance(b));
  }, [active, simulated, configured, provider]);

  const op = useMemo(() => catalog?.operations.find((o) => o.id === selectedId) ?? null, [catalog, selectedId]);
  const scenarios = useScenarios(provider, op ? { kind: 'catalog', path: op.path, method: op.method } : null, simulated);
  const scenario = (op && scenarios.find((s) => s.id === scenarioIds[op.id])) || defaultScenario(scenarios);
  const opValues: FormValues = (op && (values[op.id] ?? defaultsOf(op))) || {};
  const result = op ? (results[op.id] ?? null) : null;
  const attempted = op !== null && attemptedFor === op.id;
  const showMore = op !== null && moreFor === op.id;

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
    ...(simulated ? { simulated: true } : {}),
  });

  const run = async () => {
    if (!op) return;
    setAttemptedFor(op.id);
    const b = buildRequest(op, opValues);
    if (!b.ok) return;
    const { request } = b;
    if (simulated && !scenario) return;
    const before = balance;
    setLoading(true);
    setError(null);
    try {
      if (simulated && scenario) {
        // Nothing leaves the browser: the answer is the documented scenario, so there is no balance to read and nothing to add to the session tally.
        const { data, ms } = await callOperationMock(provider, scenario);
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
          scenario: { label: scenario.label, sourceLabel: scenario.sourceLabel },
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
      if (e instanceof CatalogError) setError({ message: e.message, status: e.status || undefined, body: e.body, simulated: simulated || undefined });
      else setError({ message: 'No se pudo conectar con el servicio de datos. Intenta de nuevo o avisa al administrador del módulo.' });
    } finally {
      setLoading(false);
    }
  };

  // ---------- Derived copy ----------

  const bounds: CostBounds = op ? costBounds(op, opValues) : { unit: null, units: null, unitsKind: null, max: null };
  const money = (credits: number) => (hasUsdPrice(plan) ? formatUsd(credits * usdPerCredit(plan)) : null);
  const showPlanPicker = provider.pricingPlans.some(hasUsdPrice);
  // While simulating there is no balance to compare with and no key to wait for.
  const over = !simulated && balance !== null && bounds.max !== null && bounds.max > balance;
  const usedPct = balance !== null && bounds.max !== null ? Math.min(100, (bounds.max / Math.max(balance, 1)) * 100) : 0;
  const liveDisabled = !simulated && configured === false;

  // JSON bodies are short and their examples fill several fields at once, so every field stays in view.
  const showAll = op?.method === 'post';
  const primaryFields = op ? op.params.filter((p) => showAll || p.required || fieldInRule(op, p)) : [];
  const moreFields = op ? op.params.filter((p) => !primaryFields.includes(p)) : [];
  const moreActive = moreFields.filter((p) => (opValues[p.name] ?? '').trim() !== '').length;
  const ruleFieldTag = (p: ParamField) => (!p.required && op && fieldInRule(op, p) ? 'uno de estos datos' : null);
  const currentExample = op ? (op.examples.find((e) => sameValues(e.values, opValues))?.id ?? '') : '';

  const fuenteText = (r: Result) => {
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

              {primaryFields.length > 0 && (
                <div className="filter-grid catalog-grid">
                  {primaryFields.map((p) => (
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
                </div>
              )}

              {showMore && (
                <div className="filter-grid catalog-grid more" id="more-options">
                  {moreFields.map((p) => (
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
                  {moreFields.length > 0 && (
                    <button
                      type="button"
                      className="text-button"
                      aria-expanded={showMore}
                      aria-controls="more-options"
                      onClick={() => setMoreFor(showMore ? null : op.id)}
                    >
                      <Sliders />
                      {showMore ? 'Menos opciones' : `Más opciones${moreActive ? ` (${moreActive})` : ''}`}
                    </button>
                  )}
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
                  {simulated && (
                    <ScenarioPicker scenarios={scenarios} value={scenario?.id ?? ''} onChange={(id) => setScenarioIds((all) => ({ ...all, [op.id]: id }))} />
                  )}
                  <div className="meter-col">
                    <div className={`meter${over ? ' over' : ''}`} id="live-off-note" aria-live="polite">
                      {simulated && (
                        <>
                          <strong>Simulado:</strong> no consume créditos.{' '}
                        </>
                      )}
                      {liveDisabled ? (
                        <>La búsqueda en vivo con {provider.name} aún no está habilitada</>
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
                    onClick={run}
                    disabled={loading || over || liveDisabled || (simulated && !scenario)}
                    aria-describedby={liveDisabled ? 'live-off-note' : undefined}
                    title={liveDisabled ? `La búsqueda en vivo con ${provider.name} aún no está habilitada` : undefined}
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

            {error && (
              <section className="state error" role="alert">
                <h2>
                  La consulta no se completó{error.status ? ` (error ${error.status})` : ''}
                  {error.simulated && <span className="sample-flag">Respuesta simulada</span>}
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
                {simulated ? (
                  <>
                    <h2>Completa los datos, elige un escenario y ejecuta la consulta</h2>
                    <p>
                      Los datos son simulados: cada escenario muestra lo que la documentación de {provider.name} dice que devuelve esta operación en esa situación. No
                      gasta créditos.
                    </p>
                  </>
                ) : liveDisabled ? (
                  <>
                    <h2>La búsqueda en vivo con {provider.name} aún no está habilitada</h2>
                    <p>El administrador del módulo debe habilitarla.</p>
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
                      {result.source.simulated && <span className="sample-flag">Respuesta simulada</span>}
                    </h2>
                    <p className="meta">{recordsText(result.data)}</p>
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
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {source && <SourceSheet source={source} onClose={() => setSource(null)} />}
    </>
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
  if (result.source.simulated) {
    return <p className="cost-status">Respuesta simulada: no consumió créditos.</p>;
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
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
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
  const description = field.description.split('\n')[0].slice(0, 260);
  const help = [description, field.itemOptions ? `Valores válidos: ${field.itemOptions.join(', ')}.` : ''].filter(Boolean).join(' ');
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
        <p className="field-help" id={`${id}-help`}>
          {help}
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
