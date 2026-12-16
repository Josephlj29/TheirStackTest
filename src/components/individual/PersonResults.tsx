import { forwardRef, useMemo, useState, type ReactNode } from 'react';
import { type StopReason } from '../../lib/batch/engine';
import { formatCredits } from '../../lib/batch/estimate';
import { LOOKUP_LABEL, METHOD_LABEL, PROVIDER_LABEL, RESULT_LABEL } from '../../lib/batch/labels';
import { COUNTRY_LABEL } from '../../lib/batch/normalize';
import { summarizeProfile } from '../../lib/batch/profile';
import { BATCH_ADAPTERS } from '../../lib/batch/providers';
import type { CountryCode, LookupMethod, ProviderCode } from '../../lib/batch/types';
import type { Bucket } from '../../lib/classify';
import { attemptsByCall, dataCalls } from '../../lib/individual/executor';
import { FACT_FIELDS, candidateReasons, fieldsFound, methodCell, summarizeProviders, type ProviderResult } from '../../lib/individual/results';
import type { PersonRunView } from '../../lib/individual/usePersonRun';
import { BarFigure, Fuente } from '../Figures';
import { SaveStatus } from '../SaveStatus';
import { ProviderSourceSheet } from './ProviderSourceSheet';

interface Props {
  view: PersonRunView;
  storageOk: boolean | null;
  onAccept: (providerId: ProviderCode, index: number) => Promise<void>;
  onDiscard: (providerId: ProviderCode) => void;
  onRetrySave: (providerId: ProviderCode) => void;
}

const dash = '—';

/** What the tester can do about each reason a provider stopped (the reason itself comes from `STOP_TEXT`). */
const STOP_FIX: Partial<Record<StopReason, string>> = {
  clave: 'Revisa la clave en Configuración.',
  sin_creditos: 'Recarga créditos en el panel del proveedor.',
  tope: 'Sube el tope o prueba con menos métodos.',
  tarifa: 'Revisa que la cuenta tenga una tarifa de búsqueda.',
  cargo_incierto: 'Verifica el consumo en el panel del proveedor antes de repetir.',
};
const orDash = (v: string | null) => (v === null || v === '' ? dash : v);
const count = (v: number | null) => (v === null ? 'No disponible' : String(v));

function ResultTag({ result }: { result: ProviderResult['result'] }) {
  return <span className={`tag${result === 'encontrado' ? ' strong' : ''}${result === 'error' ? ' bad' : ''}`}>{RESULT_LABEL[result]}</span>;
}

/** Results of a run: figure, comparison table, methods, review of doubtful matches and every attempt, each with its Fuente. */
export const PersonResults = forwardRef<HTMLHeadingElement, Props>(function PersonResults({ view, storageOk, onAccept, onDiscard, onRetrySave }, headingRef) {
  const simulated = view.mode === 'simulacion';
  const [sourceOf, setSourceOf] = useState<ProviderCode[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const providers = useMemo(() => Array.from(new Set(view.plans.map((p) => p.providerId))), [view.plans]);
  const results = useMemo(() => summarizeProviders(view.records, providers), [view.records, providers]);
  const finished = view.status !== 'running';
  const review = results.filter((r) => r.result === 'requiere_revision' && r.outcome && r.outcome.candidates.length > 0);
  const eachMethod = view.strategy === 'each_method';
  const how = simulated ? 'simulación' : 'consulta real';

  if (results.length === 0) return null;

  // Cuadro numbers follow what is on screen: the comparison is always 2.
  let next = 3;
  const methodsNumber = eachMethod ? next++ : null;
  const reviewNumber = review.length > 0 ? next++ : null;
  const attemptsNumber = next;

  const buckets: Bucket[] = results.map((r) => ({ key: r.providerId, label: PROVIDER_LABEL[r.providerId], count: fieldsFound(r.facts) }));
  const totalCredits = Math.round(results.reduce((s, r) => s + r.credits, 0) * 1000) / 1000;
  const fuente = `${results.length} ${results.length === 1 ? 'proveedor' : 'proveedores'}, ${how}`;
  const columns = results.length;

  const methodsUsed: LookupMethod[] = (Object.keys(LOOKUP_LABEL) as LookupMethod[]).filter((m) => view.records.some((r) => r.plan.method === m));

  return (
    <div className="ind-results">
      <header className="batch-results-head">
        <div>
          <h2 ref={headingRef} tabIndex={-1} id="ind-results-title">
            Resultados
            {simulated && <span className="sample-flag">Respuesta simulada</span>}
          </h2>
          <p>
            {finished ? (view.status === 'cancelled' ? 'Búsqueda detenida: se muestra lo que alcanzó a responder.' : 'Búsqueda terminada.') : 'Buscando: los resultados aparecen a medida que responde cada proveedor.'}{' '}
            {simulated ? 'No se gastaron créditos.' : `Créditos usados: ${formatCredits(totalCredits)}.`}
          </p>
        </div>
      </header>

      <section className="figures ind-figure" aria-label="Resumen de resultados">
        <BarFigure number={1} title="Campos encontrados por proveedor" buckets={buckets} wideLabels scaleMax={FACT_FIELDS.length} suffix={` de ${FACT_FIELDS.length}`} fuente={`${fuente}; campos con dato entre las ${FACT_FIELDS.length} filas de datos del Cuadro 2`} onSource={() => setSourceOf(providers)} />
      </section>

      <section className="cuadro batch-cuadro" aria-labelledby="ind-cuadro-2">
        <div className="cuadro-head">
          <div>
            <h2 id="ind-cuadro-2">
              <span className="num">Cuadro 2.</span> Resultado por proveedor
            </h2>
            <p className="meta">Lo que devolvió cada proveedor para la misma persona. «—» es un dato que el proveedor no trajo.</p>
          </div>
        </div>
        <div className="table-scroll ind-compare">
          <table className="compare ind-table">
            <caption className="sr-only">Comparación de los proveedores para la persona buscada</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="th">Dato</span>
                </th>
                {results.map((r) => (
                  <th scope="col" key={r.providerId}>
                    <span className="th">{PROVIDER_LABEL[r.providerId]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Row label="Resultado" cells={results.map((r) => (
                <>
                  <ResultTag result={r.result} />
                  {r.outcome?.manuallyReviewed && <span className="cell-sub"> · a mano</span>}
                  {r.result !== 'encontrado' && r.outcome?.reason && <span className="cell-sub ind-reason">{r.outcome.reason}</span>}
                  {stopOf(r) && STOP_FIX[stopOf(r)!] && <span className="cell-sub ind-reason">{STOP_FIX[stopOf(r)!]}</span>}
                </>
              ))} />
              <Row label="Método que acertó" cells={results.map((r) => (r.result === 'encontrado' && r.method ? METHOD_LABEL[r.method] : dash))} />
              <Row label="Confianza" cells={results.map((r) => (r.confidence === null ? dash : r.confidence.toFixed(2)))} num />
              <Row label="Créditos usados" cells={results.map((r) => (simulated ? '0' : `${formatCredits(r.credits)}${r.creditsEstimated ? ' (est.)' : ''}`))} num />
              <Row label="Tiempo" cells={results.map((r) => (r.ms === null ? dash : `${r.ms.toLocaleString('es-PE')} ms`))} num />
              <Row label="Nombre" cells={results.map((r) => orDash(r.facts.name))} />
              <Row label="Titular" cells={results.map((r) => orDash(r.facts.headline))} />
              <Row label="Empresa actual" cells={results.map((r) => orDash(r.facts.company))} />
              <Row label="Cargo" cells={results.map((r) => orDash(r.facts.role))} />
              <Row label="Ubicación" cells={results.map((r) => orDash(r.facts.location))} />
              <Row
                label="LinkedIn"
                cells={results.map((r) =>
                  r.facts.linkedin ? (
                    <a href={r.facts.linkedin} target="_blank" rel="noreferrer noopener" title={r.facts.linkedin}>
                      {r.facts.linkedin.replace(/^https?:\/\/(www\.)?/, '')}
                    </a>
                  ) : (
                    dash
                  ),
                )}
              />
              <Row label="Experiencia (n.º)" cells={results.map((r) => (r.result === 'encontrado' ? count(r.facts.experience) : dash))} num />
              <Row label="Educación (n.º)" cells={results.map((r) => (r.result === 'encontrado' ? count(r.facts.education) : dash))} num />
              <tr>
                <th scope="row" className="row-label">
                  Fuente
                </th>
                {results.map((r) => (
                  <td key={r.providerId}>
                    <button type="button" className="text-button" onClick={() => setSourceOf([r.providerId])}>
                      Ver solicitudes y JSON
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="cuadro-foot">
          <Fuente text={`${fuente}. Los datos del perfil salen de la respuesta de cada proveedor, sin completarlos con otro`} />
        </div>
        {!simulated && storageOk === true && (
          <div className="ind-saves">
            {results.map((r) => {
              const state = view.saves[r.providerId];
              return state ? (
                <div className="ind-save" key={r.providerId}>
                  <span className="cell-sub">{PROVIDER_LABEL[r.providerId]}:</span>
                  <SaveStatus state={state} onRetry={() => onRetrySave(r.providerId)} />
                </div>
              ) : null;
            })}
          </div>
        )}
        {!simulated && storageOk !== true && <p className="cell-sub ind-notes-line">La base de pruebas no está habilitada: las fichas encontradas no se guardan.</p>}
      </section>

      {methodsNumber !== null && (
        <section className="cuadro batch-cuadro" aria-labelledby="ind-cuadro-methods">
          <div className="cuadro-head">
            <div>
              <h2 id="ind-cuadro-methods">
                <span className="num">Cuadro {methodsNumber}.</span> Métodos por proveedor
              </h2>
              <p className="meta">Cada método se probó por separado, así se ve qué dato resuelve cada proveedor.</p>
            </div>
          </div>
          <div className="table-scroll ind-compare">
            <table className="compare ind-table">
              <caption className="sr-only">Resultado de cada método en cada proveedor</caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="th">Método</span>
                  </th>
                  {results.map((r) => (
                    <th scope="col" key={r.providerId}>
                      <span className="th">{PROVIDER_LABEL[r.providerId]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {methodsUsed.map((m) => (
                  <Row
                    key={m}
                    label={LOOKUP_LABEL[m]}
                    cells={results.map((r) => {
                      const cell = methodCell(view.records, r.providerId, m);
                      return cell ? (
                        <>
                          <ResultTag result={cell.result} />
                          <span className="cell-sub"> · {simulated ? '0' : formatCredits(cell.credits)} cr.</span>
                        </>
                      ) : (
                        dash
                      );
                    })}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <div className="cuadro-foot">
            <Fuente text={`${fuente}; una búsqueda por proveedor y método`} onSource={() => setSourceOf(providers)} />
          </div>
        </section>
      )}

      {reviewNumber !== null && (
        <section className="cuadro batch-cuadro" aria-labelledby="ind-review-title">
          <div className="cuadro-head">
            <div>
              <h2 id="ind-review-title">
                <span className="num">Cuadro {reviewNumber}.</span> Coincidencias por revisar ({review.length})
              </h2>
              <p className="meta">El proveedor encontró personas que podrían ser la buscada. Acepta la correcta o descártalas todas.</p>
            </div>
          </div>
          <div className="batch-review">
            {review.map((r) => {
              const outcome = r.outcome!;
              const adapter = BATCH_ADAPTERS.find((a) => a.id === r.providerId)!;
              const fetches = !simulated && !adapter.bundledOnly && (r.record?.plan.cfg.providers[r.providerId].fetchProfile ?? false);
              return (
                <div className="batch-review-item" key={r.providerId}>
                  <h3>
                    {PROVIDER_LABEL[r.providerId]}
                    {outcome.method && <span className="cell-sub"> · encontrado por {METHOD_LABEL[outcome.method].toLowerCase()}</span>}
                  </h3>
                  <div className="table-scroll">
                    <table className="ind-table ind-candidates">
                      <caption className="sr-only">Candidatos de {PROVIDER_LABEL[r.providerId]}</caption>
                      <thead>
                        <tr>
                          {['Nombre', 'Cargo', 'Empresa', 'Ubicación', 'Confianza', 'Por qué', 'Decisión'].map((h, i) => (
                            <th scope="col" key={h} className={i === 4 ? 'num' : undefined}>
                              <span className="th">{h}</span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {outcome.candidates.map((scored, i) => {
                          const c = scored.candidate;
                          const s = summarizeProfile(r.providerId, c.profile);
                          const location = s.location ?? (typeof c.country === 'string' ? (COUNTRY_LABEL[c.country as CountryCode] ?? c.country) : null);
                          const key = `${r.providerId}-${i}`;
                          const needsFetch = fetches && c.profile === null && (c.profileUrl !== null || c.personId !== null);
                          return (
                            <tr key={key}>
                              <th scope="row" className="row-label">
                                {orDash(c.name ?? s.name)}
                                {c.profileUrl && (
                                  <span className="cell-sub">
                                    <a href={c.profileUrl} target="_blank" rel="noreferrer noopener">
                                      Abrir perfil
                                    </a>
                                  </span>
                                )}
                              </th>
                              <td>{orDash(s.currentJob ?? c.headline)}</td>
                              <td>{orDash(s.company ?? c.companies[0] ?? null)}</td>
                              <td>{orDash(location)}</td>
                              <td className="num">{scored.confidence.toFixed(2)}</td>
                              <td>
                                <ul className="ind-reasons">
                                  {candidateReasons(outcome, scored).map((reason) => (
                                    <li key={reason}>{reason}</li>
                                  ))}
                                </ul>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="secondary"
                                  disabled={busy !== null}
                                  title={needsFetch ? 'Trae el perfil completo y puede usar créditos' : undefined}
                                  onClick={() => {
                                    setBusy(key);
                                    void onAccept(r.providerId, i).finally(() => setBusy(null));
                                  }}
                                >
                                  {busy === key ? 'Aceptando…' : needsFetch ? `Aceptar · ${formatCredits(adapter.profileCost)} cr.` : 'Aceptar'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p>
                    <button type="button" className="text-button" disabled={busy !== null} onClick={() => onDiscard(r.providerId)}>
                      Descartar todos los candidatos de {PROVIDER_LABEL[r.providerId]}
                    </button>
                  </p>
                </div>
              );
            })}
          </div>
          <div className="cuadro-foot">
            <Fuente text={`${fuente}; candidatos de la respuesta del proveedor`} onSource={() => setSourceOf(review.map((r) => r.providerId))} />
          </div>
        </section>
      )}

      <section className="cuadro batch-cuadro" aria-labelledby="ind-attempts-title">
        <div className="cuadro-head">
          <div>
            <h2 id="ind-attempts-title">
              <span className="num">Cuadro {attemptsNumber}.</span> Intentos
            </h2>
            <p className="meta">Cada solicitud que se hizo, en orden, con su código HTTP, su costo y su tiempo.</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="ind-table">
            <caption className="sr-only">Solicitudes hechas a los proveedores</caption>
            <thead>
              <tr>
                {['Proveedor', 'Método', 'Código HTTP', 'Créditos', 'Tiempo', 'Resultado'].map((h, i) => (
                  <th scope="col" key={h} className={i >= 2 && i <= 4 ? 'num' : undefined}>
                    <span className="th">{h}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.records.flatMap((record) => {
                const calls = dataCalls(record.calls);
                const byCall = attemptsByCall(record.calls, record.summary.attempts);
                const rows = byCall.some((a) => a !== undefined)
                  ? calls.map((call, i) => ({ key: `${record.plan.id}-${call.seq}`, attempt: byCall[i], status: call.status, ms: call.ms }))
                  : record.summary.attempts.filter((a) => a.result !== 'omitido').map((a, i) => ({ key: `${record.plan.id}-a${i}`, attempt: a, status: a.httpCode, ms: a.durationMs }));
                return rows.map(({ key, attempt, status, ms }) => (
                  <tr key={key}>
                    <th scope="row" className="row-label">
                      {PROVIDER_LABEL[record.plan.providerId]}
                    </th>
                    <td>{attempt ? METHOD_LABEL[attempt.method] : 'Búsqueda'}</td>
                    <td className="num">{status ?? attempt?.httpCode ?? dash}</td>
                    <td className="num">{simulated ? '0' : attempt ? `${formatCredits(attempt.credits)}${attempt.creditsEstimated && attempt.credits > 0 ? ' (est.)' : ''}` : dash}</td>
                    <td className="num">{ms === null ? dash : `${ms.toLocaleString('es-PE')} ms`}</td>
                    <td>{attempt ? RESULT_LABEL[attempt.result] : dash}</td>
                  </tr>
                ));
              })}
              {view.records.every((r) => r.summary.attempts.filter((a) => a.result !== 'omitido').length === 0) && (
                <tr>
                  <td colSpan={6} className="cell-sub">
                    No se hizo ninguna solicitud: {columns === 1 ? 'el proveedor se detuvo' : 'los proveedores se detuvieron'} antes de buscar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="cuadro-foot">
          <Fuente text={`${fuente}; una fila por solicitud`} onSource={() => setSourceOf(providers)} />
        </div>
      </section>

      {sourceOf && <ProviderSourceSheet providers={sourceOf} records={view.records} simulated={simulated} onClose={() => setSourceOf(null)} />}
    </div>
  );
});

/** Why the provider stopped before finishing its run, when it did. */
function stopOf(r: ProviderResult): StopReason | null {
  const reason = r.records.map((rec) => rec.summary.providers[r.providerId].stopReason).find((s) => s !== null && s !== 'cancelado');
  return reason ?? null;
}



function Row({ label, cells, num }: { label: string; cells: ReactNode[]; num?: boolean }) {
  return (
    <tr>
      <th scope="row" className="row-label">
        {label}
      </th>
      {cells.map((c, i) => (
        <td key={i} className={num ? 'num' : undefined}>
          {c}
        </td>
      ))}
    </tr>
  );
}
