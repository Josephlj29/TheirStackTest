import { useEffect, useMemo, useState } from 'react';
import { fetchBalance } from '../../api/catalog';
import { configProblems, defaultCreditCap, PROVIDER_CODES, PROVIDER_METHODS, selectPilot } from '../../lib/batch/config';
import { balanceVerdict, creditsRange, estimateProvider, formatCredits, formatMinutes, type BalanceVerdict, type ProviderEstimate } from '../../lib/batch/estimate';
import { LOOKUP_LABEL, PROVIDER_LABEL } from '../../lib/batch/labels';
import { methodCostText } from '../../lib/batch/methodInfo';
import { BATCH_ADAPTERS } from '../../lib/batch/providers';
import type { BatchConfig, Lead, LookupMethod, ProviderCode, ProviderRunConfig } from '../../lib/batch/types';
import { LOOKUP_METHODS } from '../../lib/batch/types';
import { formatUsd, hasUsdPrice } from '../../lib/pricing';
import { usePlan } from '../../lib/usePlan';
import { isSingleProvider } from '../../lib/batch/profileOnePass';
import { getProvider } from '../../providers/registry';
import { SingleCombo } from '../Combo';
import { Info, Play } from '../Icons';

/** What the confirmation of a real run shows: the same numbers as the estimate on screen. */
export interface RunRequest {
  estimates: ProviderEstimate[];
  balances: Partial<Record<ProviderCode, number | null>>;
}

interface Props {
  cfg: BatchConfig;
  onCfg: (next: BatchConfig) => void;
  /** Every lead of the sample. */
  leads: Lead[];
  /** Whether a key is available for each provider (the server's or the tester's own). */
  keys: Partial<Record<ProviderCode, boolean>>;
  /** Whether the test database is configured; null while unknown. */
  storageOk: boolean | null;
  /** Opens the Configuración area, where the tester adds a key. */
  onOpenSettings: () => void;
  onRun: (request: RunRequest) => void;
  onBack: () => void;
}

/** A whole or decimal number: it keeps what is typed and commits only valid numbers. */
function NumberField({ id, label, value, help, onChange, disabled }: { id: string; label: string; value: number | null; help?: string; onChange: (n: number) => void; disabled?: boolean }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => setText(value === null ? '' : String(value)), [value]);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="control text-input"
        type="text"
        inputMode="decimal"
        value={text}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value.replace(',', '.'));
          if (e.target.value.trim() !== '' && Number.isFinite(n)) onChange(n);
        }}
      />
      {help && (
        <p className="field-help" id={`${id}-help`}>
          {help}
        </p>
      )}
    </div>
  );
}

const VERDICT_TEXT: Record<BalanceVerdict, string> = {
  alcanza: 'Alcanza',
  depende: 'Puede no alcanzar',
  no_alcanza: 'No alcanza',
  desconocido: 'Sin dato',
};

type PilotMode = 'first10' | 'all' | 'custom';

export function ConfigStep({ cfg, onCfg, leads, keys, storageOk, onOpenSettings, onRun, onBack }: Props) {
  const real = cfg.mode === 'real';
  const [pilotMode, setPilotMode] = useState<PilotMode>(cfg.pilot.kind === 'all' ? 'all' : cfg.pilot.n === 10 ? 'first10' : 'custom');
  const [customN, setCustomN] = useState(cfg.pilot.kind === 'first' && cfg.pilot.n !== 10 ? cfg.pilot.n : 25);
  const [tried, setTried] = useState(false);
  const [balances, setBalances] = useState<Partial<Record<ProviderCode, number | null>>>({});
  const [reading, setReading] = useState<Partial<Record<ProviderCode, boolean>>>({});
  const [capTouched, setCapTouched] = useState<Partial<Record<ProviderCode, boolean>>>({});
  const [elPlan, setElPlan] = usePlan(getProvider('enrichlayer'));
  const [cdPlan] = usePlan(getProvider('crustdata'));
  const unknownPlan = {id:'account', label:'Según el plan', usd:0,credits:0};
  const plans = { enrichlayer: elPlan, crustdata: cdPlan, peopledatalabs: unknownPlan, lusha: unknownPlan };

  const anyKey = PROVIDER_CODES.some((id) => keys[id] === true);
  const pilotLeads = useMemo(() => selectPilot(leads, cfg.pilot), [leads, cfg.pilot]);
  const problems = configProblems(cfg, { keys });
  const enabledIds = PROVIDER_CODES.filter((id) => cfg.providers[id].enabled);

  const update = (next: BatchConfig) => onCfg(next);
  const setProvider = (id: ProviderCode, patch: Partial<ProviderRunConfig>) => update({ ...cfg, providers: { ...cfg.providers, [id]: { ...cfg.providers[id], ...patch } } });

  /** Reads one balance: a free call, only made in real mode. */
  const readBalance = async (id: ProviderCode) => {
    if (isSingleProvider(id)) return;
    setReading((r) => ({ ...r, [id]: true }));
    const balance = await fetchBalance(getProvider(id));
    setBalances((b) => ({ ...b, [id]: balance }));
    setReading((r) => ({ ...r, [id]: false }));
  };

  // In real mode the balance of every enabled provider is read once (it is free) and sets the suggested cap.
  useEffect(() => {
    if (!real) return;
    for (const id of PROVIDER_CODES) {
      if (cfg.providers[id].enabled && keys[id] === true && balances[id] === undefined && !reading[id]) void readBalance(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [real, cfg.providers.enrichlayer.enabled, cfg.providers.crustdata.enabled, keys]);

  useEffect(() => {
    if (!real) return;
    for (const id of PROVIDER_CODES) {
      const b = balances[id];
      if (b !== undefined && cfg.providers[id].creditCap === null && !capTouched[id]) setProvider(id, { creditCap: defaultCreditCap(b) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balances, real]);

  const setMode = (mode: BatchConfig['mode']) => {
    if (mode === 'real') {
      const providers = { ...cfg.providers };
      for (const id of PROVIDER_CODES) {
        const p = providers[id];
        providers[id] = { ...p, enabled: p.enabled && keys[id] === true, creditCap: p.creditCap ?? defaultCreditCap(balances[id] ?? null) };
      }
      update({ ...cfg, mode, providers });
    } else {
      update({ ...cfg, mode });
    }
  };

  const toggleMethod = (id: ProviderCode, m: LookupMethod, on: boolean) => {
    const current = cfg.providers[id].methods;
    const next = LOOKUP_METHODS.filter((code) => (code === m ? on : current.includes(code)) && PROVIDER_METHODS[id].includes(code));
    setProvider(id, { methods: next });
  };

  const choosePilot = (mode: PilotMode) => {
    setPilotMode(mode);
    update({ ...cfg, pilot: mode === 'all' ? { kind: 'all' } : { kind: 'first', n: mode === 'first10' ? 10 : customN } });
  };

  const estimates = enabledIds.map((id) => {
    const adapter = BATCH_ADAPTERS.find((a) => a.id === id)!;
    return estimateProvider(adapter, pilotLeads, cfg.providers[id], plans[id]);
  });

  const run = () => {
    setTried(true);
    if (problems.length === 0 && cfg.name.trim() !== '') onRun({ estimates, balances });
  };

  return (
    <>
      <section className="filters batch-block" aria-label="Configuración del lote">
        <div className="batch-section">
          <h2>Nombre y modo</h2>
          <p>Los proveedores se consultan en el orden mostrado. Una ficha aceptada detiene las búsquedas de ese lead.</p>
          <div className="batch-row">
            <div className="field batch-name">
              <label htmlFor="batch-name">Nombre del lote</label>
              <input
                id="batch-name"
                className="control text-input"
                type="text"
                value={cfg.name}
                maxLength={80}
                autoComplete="off"
                aria-invalid={tried && cfg.name.trim() === '' ? true : undefined}
                onChange={(e) => update({ ...cfg, name: e.target.value })}
              />
              {tried && cfg.name.trim() === '' && (
                <div className="param-error" role="alert">
                  Ponle un nombre para reconocerlo después.
                </div>
              )}
            </div>
            <div className="field">
              <span className="field-label" id="mode-label">
                Modo de ejecución
              </span>
              <div className="seg" role="group" aria-labelledby="mode-label">
                <button type="button" aria-pressed={!real} onClick={() => setMode('simulacion')}>
                  Simulación
                </button>
                <button type="button" aria-pressed={real} disabled={!anyKey} onClick={() => setMode('real')}>
                  Real
                </button>
              </div>
            </div>
            <SingleCombo
              label="Cuántos leads procesar"
              value={pilotMode}
              options={[
                { value: 'first10', label: 'Primeros 10 (piloto)' },
                { value: 'all', label: `Toda la muestra (${leads.length.toLocaleString('es-PE')})` },
                { value: 'custom', label: 'Otro número' },
              ]}
              onChange={(v) => choosePilot(v as PilotMode)}
            />
            {pilotMode === 'custom' && (
              <NumberField
                id="pilot-n"
                label="Primeros N leads"
                value={customN}
                onChange={(n) => {
                  const whole = Math.max(0, Math.floor(n));
                  setCustomN(whole);
                  update({ ...cfg, pilot: { kind: 'first', n: whole } });
                }}
              />
            )}
          </div>
          <p className="filter-note">
            {real
              ? 'Real: consulta a los proveedores y gasta créditos. Antes de empezar verás cuánto puede costar.'
              : 'Simulación: no llama a ningún proveedor ni gasta créditos. Los resultados son inventados, con aciertos y fallos verosímiles.'}
            {!anyKey && ' El modo real estará disponible cuando agregues la clave de al menos un proveedor. '}
            {!anyKey && (
              <button type="button" className="text-button" onClick={onOpenSettings}>
                Agrega tu clave en Configuración.
              </button>
            )}
          </p>
          {cfg.providers.peopledatalabs.enabled || cfg.providers.lusha.enabled ? (
            <p className="filter-note">
              Para guardar fichas reales de People Data Labs o Lusha, Supabase debe tener registrado el catálogo del proveedor correspondiente.
              Una clave configurada permite seleccionar el proveedor, pero no confirma el guardado. La simulación no guarda fichas reales.
            </p>
          ) : null}
          {!real && (
            <label className="toggle-field">
              <input type="checkbox" checked={cfg.saveSimulation} disabled={storageOk !== true} onChange={(e) => update({ ...cfg, saveSimulation: e.target.checked })} />
              Guardar esta simulación en la base de pruebas
              {storageOk !== true && <span className="cell-sub"> (la base de pruebas no está habilitada)</span>}
            </label>
          )}
        </div>

        {PROVIDER_CODES.map((id) => {
          const p = cfg.providers[id];
          const keyed = keys[id] === true;
          const blocked = real && !keyed;
          const name = PROVIDER_LABEL[id];
          const balance = balances[id];
          return (
            <div className="batch-section" key={id}>
              <div className="batch-provider-head">
                <h2 id={`prov-${id}`}>{name}</h2>
                <label className="toggle-field">
                  <input type="checkbox" checked={p.enabled && !blocked} disabled={blocked} onChange={(e) => setProvider(id, { enabled: e.target.checked })} />
                  Usar en este lote
                </label>
              </div>
              {blocked && (
                <p className="filter-note">
                  Falta tu clave de acceso para consultas reales. Puedes usarlo en simulación.{' '}
                  <button type="button" className="text-button" onClick={onOpenSettings}>
                    Agrega tu clave en Configuración.
                  </button>
                </p>
              )}
              <fieldset className="batch-methods" disabled={!p.enabled || blocked}>
                <legend>Cómo se busca a cada persona, en este orden</legend>
                <ol>
                  {(isSingleProvider(id) ? PROVIDER_METHODS[id] : LOOKUP_METHODS).map((m) => {
                    const offered = PROVIDER_METHODS[id].includes(m);
                    const definition = BATCH_ADAPTERS.find((a) => a.id === id)?.methods.find((x) => x.code === m);
                    return (
                      <li key={m}>
                        <label className="toggle-field">
                          <input type="checkbox" checked={offered && p.methods.includes(m)} disabled={!offered} onChange={(e) => toggleMethod(id, m, e.target.checked)} />
                          {LOOKUP_LABEL[m]}
                          {!offered && <span className="cell-sub"> · {name} no ofrece esta búsqueda</span>}
                          {offered && definition && <span className="cell-sub"> · {methodCostText(BATCH_ADAPTERS.find((a) => a.id === id)!, definition, p.fetchProfile)}</span>}
                          {offered && m === 'linkedin' && <span className="cell-sub"> · solo para los leads con la columna LinkedIn</span>}
                        </label>
                      </li>
                    );
                  })}
                </ol>
                <p className="filter-note">{isSingleProvider(id) ? 'Una sola búsqueda por lead. Se prioriza el enlace de LinkedIn, luego el email; sin ellos se usa el siguiente identificador disponible y habilitado. No se compran datos de contacto.' : 'Se prueba cada método en orden y se detiene en el primer acierto confiable.'}</p>
              </fieldset>
              <div className="batch-grid" aria-labelledby={`prov-${id}`}>
                <label className="toggle-field">
                  <input type="checkbox" checked={p.fetchProfile} disabled={!p.enabled || blocked || isSingleProvider(id)} onChange={(e) => setProvider(id, { fetchProfile: e.target.checked })} />
                  {isSingleProvider(id) ? 'Ficha profesional incluida con la búsqueda' : 'Traer el perfil completo al encontrar'}
                </label>
                <NumberField
                  id={`cand-${id}`}
                  label="Candidatos en la búsqueda por nombre"
                  value={isSingleProvider(id) ? 1 : p.maxCandidates}
                  disabled={!p.enabled || blocked || isSingleProvider(id)}
                  help="Más candidatos cuestan más créditos."
                  onChange={(n) => setProvider(id, { maxCandidates: Math.floor(n) })}
                />
                <NumberField
                  id={`rpm-${id}`}
                  label="Solicitudes por minuto"
                  value={p.requestsPerMinute}
                  disabled={!p.enabled || blocked}
                  help={id === 'enrichlayer' ? 'Las cuentas de prueba permiten 2 por minuto.' : id==='crustdata' ? 'En el plan inicial son 5 por minuto.' : 'Ajusta este límite al de tu cuenta.'}
                  onChange={(n) => setProvider(id, { requestsPerMinute: n })}
                />
                {real && (
                  <NumberField
                    id={`cap-${id}`}
                    label="Tope de créditos (obligatorio)"
                    value={p.creditCap}
                    disabled={!p.enabled || blocked}
                    help={balance !== undefined && balance !== null ? `Saldo actual: ${formatCredits(balance)} créditos. Al llegar al tope el proveedor se detiene.` : 'Al llegar al tope el proveedor se detiene.'}
                    onChange={(n) => {
                      setCapTouched((t) => ({ ...t, [id]: true }));
                      setProvider(id, { creditCap: n });
                    }}
                  />
                )}
              </div>
            </div>
          );
        })}

        <div className="batch-section">
          <h2>Personas en TheirStack</h2>
          <p className="filter-note">TheirStack no ofrece datos de personas, por eso no participa en este lote.</p>
        </div>
      </section>

      <section className="cuadro batch-cuadro" aria-labelledby="estimate-title">
        <div className="cuadro-head">
          <div>
            <h2 id="estimate-title">
              <span className="num">Cuadro 1.</span> Costo y tiempo estimados
            </h2>
            <p className="meta">Para {pilotLeads.length.toLocaleString('es-PE')} leads. El mínimo supone que el primer método acierta con todos; el máximo, que todos los métodos corren y cobran.</p>
          </div>
          {hasUsdPrice(elPlan) && enabledIds.includes('enrichlayer') && (
            <div className="plan-pick">
              <SingleCombo
                label="Precio de referencia (EnrichLayer)"
                value={elPlan.id}
                options={getProvider('enrichlayer').pricingPlans.map((p) => ({ value: p.id, label: p.label }))}
                onChange={setElPlan}
              />
            </div>
          )}
        </div>
        {estimates.length === 0 ? (
          <p className="cell-sub batch-empty">Elige al menos un proveedor para ver la estimación.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <caption className="sr-only">Costo y tiempo estimados por proveedor</caption>
              <thead>
                <tr>
                  {['Proveedor', 'Créditos', '≈ US$', 'Solicitudes', 'Duración', 'Saldo actual', '¿Alcanza?'].map((h, i) => (
                    <th key={h} className={i === 1 || i === 2 || i === 3 ? 'num' : undefined}>
                      <span className="th">{h}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {estimates.map((e) => {
                  const balance = real ? (balances[e.providerId] ?? null) : null;
                  const verdict = real ? balanceVerdict(e, balance) : 'desconocido';
                  return (
                    <tr key={e.providerId}>
                      <td>{PROVIDER_LABEL[e.providerId]}</td>
                      <td className="num">{e.providerId==='lusha' ? 'Según la tarifa de tu cuenta' : creditsRange(e)}</td>
                      <td className="num">{e.usdMin !== null && e.usdMax !== null ? `${formatUsd(e.usdMin)} a ${formatUsd(e.usdMax)}` : '—'}</td>
                      <td className="num">{e.requestsMin === e.requestsMax ? e.requestsMin : `${e.requestsMin} a ${e.requestsMax}`}</td>
                      <td>{e.minutesMin === e.minutesMax ? formatMinutes(e.minutesMax) : `${formatMinutes(e.minutesMin)} a ${formatMinutes(e.minutesMax)}`}</td>
                      <td>
                        {!real ? (
                          <span className="cell-sub">No se consulta en simulación</span>
                        ) : isSingleProvider(e.providerId) ? ('Consulta el panel del proveedor') : reading[e.providerId] ? (
                          'Consultando…'
                        ) : balance !== null ? (
                          formatCredits(balance)
                        ) : (
                          <button type="button" className="text-button" onClick={() => void readBalance(e.providerId)}>
                            Consultar saldo (gratis)
                          </button>
                        )}
                      </td>
                      <td className={verdict === 'no_alcanza' ? 'verdict bad' : 'verdict'}>{real ? VERDICT_TEXT[verdict] : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="cuadro-foot">
          <p className="fuente">
            <span>
              Fuente: precios de cada proveedor.{' '}
              {enabledIds.includes('crustdata') && !hasUsdPrice(plans.crustdata) ? 'Crustdata no publica el precio por crédito; consúltalo en su panel. ' : ''}
              {estimates.some((e) => e.leadsWithoutMethod > 0) ? `Hay leads sin datos para los métodos elegidos: no gastan créditos.` : ''}
            </span>
          </p>
        </div>
      </section>

      {tried && (problems.length > 0 || cfg.name.trim() === '') && (
        <div className="form-problems" role="alert">
          {problems.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}

      <div className="batch-actions">
        <button type="button" className="secondary" onClick={onBack}>
          Volver a la muestra
        </button>
        <span style={{ flex: 1 }} />
        {real && (
          <span className="batch-hint">
            <Info /> Se pedirá confirmación antes de gastar créditos.
          </span>
        )}
        <button type="button" className="primary" onClick={run}>
          <Play />
          {real ? 'Ejecutar lote' : 'Iniciar simulación'}
        </button>
      </div>
    </>
  );
}
