import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ApiError,
  creditBalance,
  saveSearch,
  search,
  searchMock,
  type Company,
  type CreditBalance,
  type Job,
  type SavePayload,
  type SearchResponse,
} from '../api/theirstack';
import { getHistory, type HistoryItem } from '../api/history';
import { useHistory } from '../lib/useHistory';
import { useProviderKeys } from '../lib/keys/store';
import { HistoryBar, formatSavedAt } from '../components/HistoryBar';
import { companyDistributions, jobDistributions } from '../lib/classify';
import { DEFAULT_FILTERS, ENDPOINT, PRESETS, applyPreset, toRequestBody, type Filters, type Mode } from '../lib/filters';
import { readSkipConfirm, simulationMarker, writeSkipConfirm, type DataMode } from '../lib/dataMode';
import { defaultScenario, type ScenarioTarget } from '../lib/mock/scenarios';
import { generateSynthetic, planSynthetic, syntheticScenario, syntheticSeed } from '../lib/mock/synthetic';
import { useProviderSpec, useScenarios } from '../lib/mock/useScenarios';
import { PROBE_IDLE, PROBE_NETWORK_ERROR, type ProbeState } from '../lib/probe';
import { downloadCsv, readSelection, writeSelection } from '../lib/fields';
import { BarFigure, Fuente } from '../components/Figures';
import { DetailSheet, type DetailItem } from '../components/DetailSheet';
import { FieldsSheet, useResponseFields } from '../components/FieldsSheet';
import { Columns, Download } from '../components/Icons';
import { FilterPanel } from '../components/FilterPanel';
import { JsonView } from '../components/JsonView';
import { MethodNote } from '../components/MethodNote';
import { ParamsSheet } from '../components/ParamsSheet';
import { TheirStackRailBody } from '../components/Rail';
import { CompaniesTable, JobsTable, MagnitudeKey } from '../components/ResultsTable';
import { SourceSheet, type SourceRecord } from '../components/SourceSheet';
import { SaveStatus, type SaveState } from '../components/SaveStatus';
import { ConfirmRealDialog } from '../components/ConfirmRealDialog';
import { CostStatus } from '../components/CostStatus';
import { CREDITS_PER_RECORD, estimateCredits, formatUsd, usdPerCredit } from '../lib/pricing';
import { usePlan } from '../lib/usePlan';
import type { ProviderDefinition } from '../providers/types';

interface Result {
  source: SourceRecord;
  jobs: Job[];
  companies: Company[];
  total?: number | null;
  page: number;
}

interface ErrorState {
  message: string;
  status?: number;
  body?: unknown;
  /** Stamp shown when the error comes from an example or a synthetic answer, not from the service. */
  marker?: string;
}

/** Manual API parameters (typed in the params sheet) win over what the combos produce. */
function effectiveBody(mode: Mode, f: Filters, page: number, overrides: Record<string, unknown>): Record<string, unknown> {
  const body = { ...toRequestBody(mode, f, page), ...overrides };
  return page > 0 ? { ...body, page } : body;
}

const FIRST_PRESET: Record<Mode, string> = { jobs: 'P-01', companies: 'E-01' };

/** Builds the on-screen result of a search answer, whether it just came from the service or was saved earlier. */
function buildResult(m: Mode, endpoint: string, body: Record<string, unknown>, data: SearchResponse<Job | Company>, extra: Partial<SourceRecord>, page: number, prev: Result | null): Result {
  const rows = data.data ?? [];
  const jobs = m === 'jobs' ? [...(prev?.jobs ?? []), ...(rows as Job[])] : [];
  const companies = m === 'companies' ? [...(prev?.companies ?? []), ...(rows as Company[])] : [];
  return {
    source: { endpoint, body, response: data, rows: rows.length, ...extra },
    jobs,
    companies,
    total: m === 'jobs' ? data.metadata?.total_results : (data.metadata?.total_companies ?? data.metadata?.total_results),
    page,
  };
}

function sameFilters(a: Filters, b: Filters) {
  return JSON.stringify(a) === JSON.stringify(b);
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
  /** `examples` and `synthetic` answer without calling the service: they touch neither the balance nor the test database. */
  dataMode: DataMode;
  /** Whether the test database is configured; null while unknown. */
  storageOk: boolean | null;
}

export function TheirStackWorkspace({ provider, active, railSlot, configured: keyOk, onOpenSettings, dataMode, storageOk }: Props) {
  /** A different key means a different account: the balance is read again. */
  const ownKey = useProviderKeys()[provider.id]?.value ?? 'server';
  const simulated = dataMode !== 'real';
  const synthetic = dataMode === 'synthetic';
  const [mode, setMode] = useState<Mode>('jobs');
  const [presetCode, setPresetCode] = useState<Record<Mode, string | null>>({ ...FIRST_PRESET });
  const [filters, setFilters] = useState<Record<Mode, Filters>>({
    jobs: applyPreset(PRESETS.find((p) => p.code === FIRST_PRESET.jobs)!),
    companies: applyPreset(PRESETS.find((p) => p.code === FIRST_PRESET.companies)!),
  });
  const [results, setResults] = useState<Record<Mode, Result | null>>({ jobs: null, companies: null });
  const [view, setView] = useState<'table' | 'json'>('table');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ErrorState | null>(null);
  const [saves, setSaves] = useState<Record<Mode, SaveState>>({ jobs: { status: 'idle' }, companies: { status: 'idle' } });
  const lastPayload = useRef<Record<Mode, SavePayload | null>>({ jobs: null, companies: null });
  const saveToken = useRef<Record<Mode, number>>({ jobs: 0, companies: 0 });
  const [credits, setCredits] = useState<CreditBalance | null>(null);
  const [plan, setPlan] = usePlan(provider);
  /** Credits spent by searches since the page was opened (memory only). */
  const [sessionCredits, setSessionCredits] = useState(0);
  const [detail, setDetail] = useState<DetailItem | null>(null);
  const [source, setSource] = useState<SourceRecord | null>(null);
  const [overrides, setOverrides] = useState<Record<Mode, Record<string, unknown>>>({ jobs: {}, companies: {} });
  const [paramsOpen, setParamsOpen] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [selectedFields, setSelectedFields] = useState<Record<Mode, string[]>>(readSelection);
  const [scenarioIds, setScenarioIds] = useState<Record<Mode, string | null>>({ jobs: null, companies: null });
  /** How many times each mode asked for "Regenerar": it changes the seed of the synthetic sample. */
  const [seedBumps, setSeedBumps] = useState<Record<Mode, number>>({ jobs: 0, companies: 0 });
  /** Page of a real run waiting for the tester to confirm that it spends credits. */
  const [confirmPage, setConfirmPage] = useState<number | null>(null);
  const [probe, setProbe] = useState<ProbeState>(PROBE_IDLE);
  /** "Ver todos los presets" in the history control. */
  const [allPresets, setAllPresets] = useState(false);
  /** History list (type + preset) already used to preload a saved result, so it is preloaded once. */
  const preloaded = useRef<string | null>(null);

  const f = filters[mode];
  const preset = PRESETS.find((p) => p.code === presetCode[mode]) ?? null;
  const modified = preset ? !sameFilters(applyPreset(preset), f) : false;
  // Saved results are never shown among synthetic data.
  const rawResult = results[mode];
  const result = synthetic && rawResult?.source.historical ? null : rawResult;
  const modeOverrides = overrides[mode];
  const fieldsState = useResponseFields(mode);
  const selected = selectedFields[mode];

  useEffect(() => writeSelection(selectedFields), [selectedFields]);

  const history = useHistory({ enabled: active && !synthetic, storage: storageOk, tipo: mode, preset: allPresets ? null : presetCode[mode] });

  /** Brings a saved consulta back through the normal pipeline; `auto` (preload) never overwrites a result that is already on screen. */
  const showSaved = useCallback(async (item: HistoryItem, auto: boolean) => {
    const res = await getHistory(item.idConsulta);
    if (res.status !== 'ok') return;
    const d = res.item;
    const data = d.respuesta as SearchResponse<Job | Company> | null;
    if (!data || typeof data !== 'object') return;
    const m: Mode = d.tipo === 'companies' ? 'companies' : 'jobs';
    const body = typeof d.cuerpo === 'object' && d.cuerpo !== null && !Array.isArray(d.cuerpo) ? (d.cuerpo as Record<string, unknown>) : {};
    const at = new Date(d.fechaEjecucion);
    const saved = buildResult(m, ENDPOINT[m], body, data, { ms: d.duracionMs ?? undefined, at, historical: { idConsulta: d.idConsulta, fechaEjecucion: at, preset: d.preset } }, 0, null);
    setResults((r) => (auto && r[m] && !r[m]!.source.historical ? r : { ...r, [m]: saved }));
    setError(null);
    setView('table');
  }, []);

  // Opening a mode or preset with nothing on screen preloads the latest saved consulta: no credits are spent.
  useEffect(() => {
    const key = `${mode}|${presetCode[mode] ?? '*'}`;
    if (history.state !== 'ready' || history.key !== key || allPresets || preloaded.current === key) return;
    preloaded.current = key;
    const cur = results[mode];
    if (cur && !cur.source.historical) return;
    if (history.items[0]) void showSaved(history.items[0], true);
    // A saved result of another preset must not stay under this preset's title.
    else if (cur) setResults((r) => ({ ...r, [mode]: null }));
  }, [history.state, history.key, history.items, mode, presetCode, allPresets, results, showSaved]);

  const scenarios = useScenarios(provider, { kind: 'theirstack', mode }, dataMode === 'examples');
  const spec = useProviderSpec(provider, synthetic);
  const scenario = scenarios.find((s) => s.id === scenarioIds[mode]) ?? defaultScenario(scenarios);

  const refreshCredits = useCallback(async () => {
    try {
      const { data } = await creditBalance();
      setCredits(data);
    } catch {
      setCredits(null);
    }
  }, []);

  // The balance is a real call: it is read only in real mode.
  useEffect(() => {
    if (keyOk && !simulated) refreshCredits();
  }, [keyOk, simulated, refreshCredits, ownKey]);

  /** Runs after results are on screen; a newer save for the same mode supersedes an older one. */
  const save = async (m: Mode, payload: SavePayload) => {
    lastPayload.current[m] = payload;
    const token = ++saveToken.current[m];
    setSaves((s) => ({ ...s, [m]: { status: 'saving' } }));
    const result = await saveSearch(payload);
    if (token !== saveToken.current[m]) return;
    setSaves((s) => ({ ...s, [m]: result.ok ? { status: 'saved', result } : { status: 'error', result } }));
    if (result.ok) history.reload();
  };

  const retrySave = () => {
    const payload = lastPayload.current[mode];
    if (payload) void save(mode, payload);
  };

  const pendingRequest = useMemo<SourceRecord>(
    () => ({ endpoint: ENDPOINT[mode], body: effectiveBody(mode, f, 0, modeOverrides), ...(simulated ? { simulated: true, synthetic: synthetic || undefined } : {}) }),
    [mode, f, modeOverrides, simulated, synthetic],
  );
  const syntheticPlan = useMemo(() => planSynthetic(spec, { kind: 'theirstack', mode }, pendingRequest.body), [spec, mode, pendingRequest]);

  const run = async (page = 0, bump = seedBumps[mode]) => {
    if (dataMode === 'examples' && !scenario) return;
    if (synthetic && !spec) return;
    const body = effectiveBody(mode, f, page, modeOverrides);
    const endpoint = ENDPOINT[mode];
    const runMode = mode;
    const runPreset = presetCode[mode];
    const target: ScenarioTarget = { kind: 'theirstack', mode };
    // Synthetic: the sample is built from this exact request, so it follows the filters on screen.
    const runScenario = synthetic
      ? syntheticScenario(provider, generateSynthetic({ providerId: provider.id, spec, target, request: body, seed: syntheticSeed(provider.id, target, body, bump) }))
      : scenario;
    setLoading(true);
    setError(null);
    try {
      const startedAt = new Date();
      const { data, ms, creditsCharged, creditsRemaining } =
        simulated && runScenario ? await searchMock<Job | Company>(runScenario) : await search<Job | Company>(endpoint, body);
      const simulation =
        simulated && runScenario
          ? { simulated: true, synthetic: synthetic || undefined, scenario: { label: runScenario.label, sourceLabel: runScenario.sourceLabel } }
          : {};
      const rows = data.data ?? [];
      setResults((r) => {
        // "Cargar más" only appends to a live result; a saved one is replaced.
        const prev = page > 0 && !r[mode]?.source.historical ? r[mode] : null;
        return { ...r, [mode]: buildResult(mode, endpoint, body, data, { ms, at: new Date(), creditsCharged, creditsRemaining, ...simulation }, page, prev) };
      });
      // A simulated run charges nothing: the session tally, the balance and the test database stay as they were.
      if (!simulated) {
        setSessionCredits((n) => n + (creditsCharged ?? rows.length * CREDITS_PER_RECORD[runMode]));
        if (creditsRemaining !== null) {
          setCredits((c) => (c ? { ...c, credits_left: creditsRemaining, used_credits: Math.max(0, c.credits - creditsRemaining) } : c));
        }
        if (keyOk) refreshCredits();
      }
      if (storageOk && !simulated) {
        void save(runMode, {
          tipo: runMode,
          preset: runPreset,
          cuerpo: body,
          respuesta: data,
          duracionMs: ms,
          fechaEjecucion: startedAt.toISOString(),
        });
      }
    } catch (e) {
      if (e instanceof ApiError) setError({ message: e.message, status: e.status, body: e.body, marker: simulated ? simulationMarker(synthetic) : undefined });
      else setError({ message: 'No se pudo conectar con el servicio de datos. Intenta de nuevo o avisa al administrador del módulo.' });
    } finally {
      setLoading(false);
    }
  };

  /** Real runs spend credits: ask first, unless the tester asked not to be asked again during this session. */
  const requestRun = (page = 0) => {
    if (!simulated && !readSkipConfirm(provider.id)) {
      setConfirmPage(page);
      return;
    }
    void run(page);
  };

  const regenerate = () => {
    const next = seedBumps[mode] + 1;
    setSeedBumps((all) => ({ ...all, [mode]: next }));
    void run(0, next);
  };

  /** "Probar conexión": the credit balance is free, so this never spends credits. */
  const probeConnection = async () => {
    setProbe({ status: 'checking' });
    try {
      const { data } = await creditBalance();
      setCredits(data);
      setProbe({ status: 'ok', balance: data.credits_left });
    } catch (e) {
      setProbe({ status: 'error', message: e instanceof ApiError ? e.message : PROBE_NETWORK_ERROR });
    }
  };

  const choosePreset = (code: string) => {
    const p = PRESETS.find((x) => x.code === code);
    if (!p) return;
    setPresetCode((c) => ({ ...c, [p.mode]: code }));
    setAllPresets(false);
    setFilters((all) => ({ ...all, [p.mode]: applyPreset(p) }));
  };

  const changeMode = (m: Mode) => {
    setMode(m);
    setError(null);
  };

  const setOverride = (name: string, value: unknown) =>
    setOverrides((all) => {
      const next = { ...all[mode] };
      if (value === undefined) delete next[name];
      else next[name] = value;
      return { ...all, [mode]: next };
    });

  const clearOverrides = () => setOverrides((all) => ({ ...all, [mode]: {} }));

  const resetFilters = () => {
    clearOverrides();
    setFilters((all) => ({ ...all, [mode]: preset ? applyPreset(preset) : DEFAULT_FILTERS[mode] }));
  };

  const shortFuente = (r: Result) =>
    r.source.historical
      ? `TheirStack, POST ${r.source.endpoint}${r.source.historical.preset ? ` (${r.source.historical.preset})` : ''} · histórico`
      : r.source.synthetic
      ? 'Datos sintéticos generados según tus filtros'
      : r.source.simulated && r.source.scenario
        ? `${r.source.scenario.sourceLabel}, ejemplo de la documentación`
        : `TheirStack, POST ${r.source.endpoint}${preset ? ` (${preset.code})` : ''}`;

  const fuenteText = (r: Result) => {
    const when = (r.source.at ?? new Date()).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
    const count = mode === 'jobs' ? r.jobs.length : r.companies.length;
    const code = preset ? `${preset.code} · ` : '';
    if (r.source.historical) {
      const saved = r.source.historical.preset ? `${r.source.historical.preset} · ` : '';
      return `${saved}TheirStack, POST ${r.source.endpoint}, ${count} registros, guardado el ${formatSavedAt(r.source.historical.fechaEjecucion)}`;
    }
    if (r.source.synthetic && r.source.scenario) return r.source.scenario.sourceLabel;
    if (r.source.simulated && r.source.scenario) return `${r.source.scenario.sourceLabel} · escenario «${r.source.scenario.label}»`;
    return `${code}TheirStack, POST ${r.source.endpoint}, ${count} registros, ${when}`;
  };

  const rows = result ? (mode === 'jobs' ? result.jobs.length : result.companies.length) : 0;
  const pageSize = typeof pendingRequest.body.limit === 'number' ? pendingRequest.body.limit : f.limit;
  const lastPageFull = result ? (result.source.rows ?? 0) >= pageSize : false;
  const runCredits = estimateCredits(mode, pageSize);
  const confirmSummary = {
    providerName: provider.name,
    operation: `Búsqueda de ${mode === 'jobs' ? 'ofertas' : 'empresas'}${preset ? ` · ${preset.code} ${preset.name}` : ' (búsqueda libre)'}`,
    credits: runCredits,
    creditsText: `${runCredits.toLocaleString('es-PE')} ${runCredits === 1 ? 'crédito' : 'créditos'}`,
    usd: plan.usd > 0 ? formatUsd(runCredits * usdPerCredit(plan)) : null,
    balanceText: credits ? `${credits.credits_left.toLocaleString('es-PE')} créditos` : null,
  };

  return (
    <>
      {active &&
        railSlot &&
        createPortal(
          <TheirStackRailBody
            mode={mode}
            activePreset={presetCode[mode]}
            credits={credits}
            sessionCredits={sessionCredits}
            plan={plan}
            onMode={changeMode}
            onPreset={choosePreset}
            dataMode={dataMode}
            probe={probe}
            onProbe={() => void probeConnection()}
          />,
          railSlot,
        )}

      <main className="work" hidden={!active}>
        <header className="question">
          <div>
            <h1>
              {preset && <span className="code">{preset.code}</span>}
              {preset ? preset.question : mode === 'jobs' ? 'Búsqueda libre de ofertas' : 'Búsqueda libre de empresas'}
            </h1>
            <p>
              {mode === 'jobs' ? 'Ofertas de empleo publicadas en portales y sitios de carrera.' : 'Empresas según las ofertas que publican.'}
              {modified && ' Ajustaste los filtros del preset.'}
            </p>
          </div>
        </header>

        <MethodNote provider={provider} />

        <FilterPanel
          mode={mode}
          filters={f}
          preset={preset}
          creditsLeft={credits?.credits_left ?? null}
          plan={plan}
          onPlan={setPlan}
          loading={loading}
          onChange={(next) => setFilters((all) => ({ ...all, [mode]: next }))}
          onReset={resetFilters}
          onRun={() => requestRun(0)}
          overrideCount={Object.keys(modeOverrides).length}
          onShowRequest={() => setSource(pendingRequest)}
          onShowParams={() => setParamsOpen(true)}
          onShowFields={() => setFieldsOpen(true)}
          fieldCount={fieldsState.fields?.length ?? null}
          liveDisabled={keyOk === false}
          onOpenSettings={onOpenSettings}
          dataMode={dataMode}
          scenarios={scenarios}
          scenarioId={scenario?.id ?? ''}
          onScenario={(id) => setScenarioIds((all) => ({ ...all, [mode]: id }))}
          syntheticCount={syntheticPlan.count}
          syntheticReady={spec !== null}
          onRegenerate={regenerate}
        />

        <HistoryBar
          list={history}
          selectedId={result?.source.historical?.idConsulta ?? null}
          onSelect={(item) => void showSaved(item, false)}
          showPreset={allPresets}
          allPresets={{ checked: allPresets, onChange: setAllPresets }}
        />

        {error && (
          <section className="state error" role="alert">
            <h2>
              La búsqueda no se completó{error.status ? ` (error ${error.status})` : ''}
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
                <h2>Elige una pregunta y genera una muestra</h2>
                <p>
                  Los datos son sintéticos: se inventan siguiendo tus filtros (país, seniority, modalidad, antigüedad, salario…) para recorrer tablas, gráficos y fichas.
                  No son datos reales ni gastan créditos.
                </p>
              </>
            ) : simulated ? (
              <>
                <h2>Elige una pregunta, un escenario y ejecuta la búsqueda</h2>
                <p>
                  Los datos son ejemplos de la documentación: cada escenario muestra lo que la documentación dice que devuelve el servicio en esa situación (con
                  resultados, sin resultados, sin créditos, filtros inválidos…). No gasta créditos.
                </p>
              </>
            ) : (
              <>
                <h2>Elige una pregunta y ejecuta la búsqueda</h2>
                <p>Los filtros arman la búsqueda por ti. Antes de ejecutar, el medidor te indica cuántos créditos va a usar.</p>
              </>
            )}
          </section>
        )}

        {result && rows === 0 && !error && (
          <section className="state">
            <h2>Ningún registro coincide</h2>
            {result.source.historical ? (
              <p>Resultado guardado el {formatSavedAt(result.source.historical.fechaEjecucion)} · no consumió créditos ahora.</p>
            ) : result.source.synthetic ? (
              <p>La muestra sintética quedó vacía: sube la cantidad de resultados para que se genere algún registro.</p>
            ) : result.source.simulated ? (
              <p>Así responde el servicio cuando la búsqueda no encuentra nada: la lista llega vacía y no se cobra.</p>
            ) : (
              <p>Prueba ampliar la antigüedad, quitar seniority o modalidad, o sumar países.</p>
            )}
            <CostStatus mode={mode} source={result.source} plan={plan} />
            <Fuente text={fuenteText(result)} onSource={() => setSource(result.source)} />
            {storageOk && !result.source.simulated && !result.source.historical && <SaveStatus mode={mode} state={saves[mode]} onRetry={retrySave} />}
          </section>
        )}

        {result && rows > 0 && (
          <>
            <div className="figures" key={`${mode}-${result.source.at?.getTime()}`}>
              {mode === 'jobs' ? (
                <JobFigures jobs={result.jobs} fuente={shortFuente(result)} onSource={() => setSource(result.source)} />
              ) : (
                <CompanyFigures companies={result.companies} fuente={shortFuente(result)} onSource={() => setSource(result.source)} />
              )}
            </div>

            <section className="cuadro" aria-labelledby="cuadro-title">
              <div className="cuadro-head">
                <div>
                  <h2 id="cuadro-title">
                    <span className="num">Cuadro 4.</span> {mode === 'jobs' ? 'Ofertas encontradas' : 'Empresas encontradas'} ({rows})
                    {result.source.simulated && <span className="sample-flag">{simulationMarker(result.source.synthetic)}</span>}
                    {result.source.historical && <span className="sample-flag">Histórico</span>}
                  </h2>
                  <p className="meta">
                    {result.source.historical && `Resultado guardado el ${formatSavedAt(result.source.historical.fechaEjecucion)} · no consumió créditos ahora. `}
                    {result.total != null
                      ? result.source.simulated
                        ? `${result.source.synthetic ? 'Total inventado' : 'Total que informa el ejemplo de la documentación'}: ${result.total.toLocaleString('es-PE')} · `
                        : `${result.total.toLocaleString('es-PE')} en total en TheirStack · `
                      : ''}
                    Haz clic en una fila para ver su clasificación.
                  </p>
                </div>
                <div className="head-tools">
                  <button type="button" className="text-button" onClick={() => setFieldsOpen(true)}>
                    <Columns />
                    Campos disponibles{fieldsState.fields ? ` (${fieldsState.fields.length})` : ''}
                  </button>
                  <div className="tabs" role="tablist" aria-label="Vista del resultado">
                    <button type="button" role="tab" className="tab" aria-selected={view === 'table'} onClick={() => setView('table')}>
                      Tabla
                    </button>
                    <button type="button" role="tab" className="tab" aria-selected={view === 'json'} onClick={() => setView('json')}>
                      JSON crudo
                    </button>
                  </div>
                </div>
              </div>

              {view === 'table' ? (
                mode === 'jobs' ? (
                  <JobsTable jobs={result.jobs} selected={selected} onOpen={(job) => setDetail({ kind: 'job', job })} />
                ) : (
                  <CompaniesTable companies={result.companies} selected={selected} onOpen={(company) => setDetail({ kind: 'company', company })} />
                )
              ) : (
                <JsonView value={result.source.response} label="Respuesta cruda del servicio" filename={`${mode}-respuesta.json`} />
              )}

              <div className="cuadro-foot">
                <div>
                  {view === 'table' && <MagnitudeKey />}
                  <Fuente text={fuenteText(result)} onSource={() => setSource(result.source)} />
                  <CostStatus mode={mode} source={result.source} plan={plan} />
                  {result.source.simulated && !result.source.synthetic && (
                    <p className="cost-status">
                      El ejemplo de la documentación no aplica tus filtros: muestra la forma y el tipo de datos que devuelve el servicio.
                    </p>
                  )}
                  {result.source.synthetic && <p className="cost-status">Son registros inventados que siguen tus filtros: no son datos reales.</p>}
                  {storageOk && !result.source.simulated && !result.source.historical && <SaveStatus mode={mode} state={saves[mode]} onRetry={retrySave} />}
                </div>
                <div className="foot-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={rows === 0}
                    onClick={() => downloadCsv(mode, mode === 'jobs' ? result.jobs : result.companies, selected)}
                  >
                    <Download />
                    Descargar CSV
                  </button>
                  {!result.source.simulated && !result.source.historical && lastPageFull && (
                    <button type="button" className="secondary" disabled={loading} onClick={() => requestRun(result.page + 1)}>
                      Cargar {pageSize} más ({estimateCredits(mode, pageSize)} créditos)
                    </button>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {detail && <DetailSheet item={detail} onClose={() => setDetail(null)} />}
      {paramsOpen && (
        <ParamsSheet
          mode={mode}
          endpoint={ENDPOINT[mode]}
          body={pendingRequest.body}
          overrides={modeOverrides}
          onOverride={setOverride}
          onClearOverrides={clearOverrides}
          onClose={() => setParamsOpen(false)}
        />
      )}
      {fieldsOpen && (
        <FieldsSheet
          mode={mode}
          state={fieldsState}
          selected={selected}
          sampleRow={(mode === 'jobs' ? result?.jobs[0] : result?.companies[0]) ?? null}
          onChange={(next) => setSelectedFields((all) => ({ ...all, [mode]: next }))}
          onClose={() => setFieldsOpen(false)}
        />
      )}
      {source && <SourceSheet source={source} onClose={() => setSource(null)} />}
      {confirmPage !== null && (
        <ConfirmRealDialog
          summary={confirmSummary}
          onCancel={() => setConfirmPage(null)}
          onConfirm={(skipFuture) => {
            const page = confirmPage;
            if (skipFuture) writeSkipConfirm(provider.id);
            setConfirmPage(null);
            void run(page);
          }}
        />
      )}
    </>
  );
}

function JobFigures({ jobs, fuente, onSource }: { jobs: Job[]; fuente: string; onSource: () => void }) {
  const d = useMemo(() => jobDistributions(jobs), [jobs]);
  return (
    <>
      <BarFigure number={1} title="Ofertas por seniority" buckets={d.seniority} fuente={fuente} onSource={onSource} />
      <BarFigure number={2} title="Ofertas por modalidad" buckets={d.workplace} fuente={fuente} onSource={onSource} />
      <BarFigure
        number={3}
        title="Tecnologías más pedidas"
        buckets={d.technologies}
        fuente={fuente}
        onSource={onSource}
        empty="El servicio no detectó tecnologías en estas ofertas."
      />
    </>
  );
}

function CompanyFigures({ companies, fuente, onSource }: { companies: Company[]; fuente: string; onSource: () => void }) {
  const d = useMemo(() => companyDistributions(companies), [companies]);
  return (
    <>
      <BarFigure number={1} title="Empresas por industria" buckets={d.industry} fuente={fuente} onSource={onSource} />
      <BarFigure number={2} title="Empresas por tamaño" buckets={d.size} fuente={fuente} onSource={onSource} />
      <BarFigure
        number={3}
        title="Tecnologías que usan"
        buckets={d.technologies}
        fuente={fuente}
        onSource={onSource}
        empty="Sin tecnologías detectadas para estas empresas."
      />
    </>
  );
}
