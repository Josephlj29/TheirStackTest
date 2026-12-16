import { forwardRef, useState, type KeyboardEvent } from 'react';
import { formatCredits } from '../../lib/batch/estimate';
import type { JobsFound } from '../../lib/individual/jobs/types';
import { LOOKUP_PROVIDER_LABEL, type LookupProviderId } from '../../lib/individual/lookup';
import { jobsBuckets, locationBuckets, mergeJobs, totalCredits } from '../../lib/individual/lookupResults';
import type { LookupView } from '../../lib/individual/useLookupRun';
import { BarFigure, Fuente } from '../Figures';
import { CallsSourceSheet } from './CallsSourceSheet';
import { creditsCell, DASH, msCell, RunReason, RunTag, SaveLines } from './LookupParts';

interface Props {
  view: LookupView<JobsFound>;
  storageOk: boolean | null;
  onRetrySave: (providerId: LookupProviderId) => void;
  onOpenSettings: () => void;
}

const WORDS = { found: 'Con ofertas', not_found: 'Sin ofertas' };

/** `2026-12-01` to `01/12/2026`. */
export function formatPosted(date: string | null): string {
  const m = date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : DASH;
}

/** Results of a job-offer lookup: two figures, the merged table of offers with a tab per provider, and the list of requests. */
export const OfertasResults = forwardRef<HTMLHeadingElement, Props>(function OfertasResults({ view, storageOk, onRetrySave, onOpenSettings }, headingRef) {
  const simulated = view.mode === 'simulacion';
  const [sourceOf, setSourceOf] = useState<LookupProviderId[] | null>(null);
  const [tab, setTab] = useState<'todas' | LookupProviderId>('todas');
  const finished = view.status !== 'running';
  const merged = mergeJobs(view.runs);
  const shown = tab === 'todas' ? merged : merged.filter((m) => m.providerId === tab);
  const credits = totalCredits(view.runs);
  const how = simulated ? 'simulación' : 'consulta real';
  const fuente = `${view.providers.length} ${view.providers.length === 1 ? 'proveedor' : 'proveedores'}, ${how}`;
  const calls = view.runs.flatMap((r) => r.calls);
  const tabs: { id: 'todas' | LookupProviderId; label: string; count: number }[] = [
    { id: 'todas', label: 'Todas', count: merged.length },
    ...view.providers.map((id) => ({ id, label: LOOKUP_PROVIDER_LABEL[id], count: merged.filter((m) => m.providerId === id).length })),
  ];

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = tabs[(index + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    setTab(next.id);
    requestAnimationFrame(() => document.getElementById(`ofe-tab-${next.id}`)?.focus());
  };

  return (
    <div className="ind-results">
      <header className="batch-results-head">
        <div>
          <h2 ref={headingRef} tabIndex={-1} id="ofe-results-title">
            Resultados
            {simulated && <span className="sample-flag">Respuesta simulada</span>}
          </h2>
          <p>
            {finished ? (view.status === 'cancelled' ? 'Búsqueda detenida: se muestra lo que alcanzó a responder.' : 'Búsqueda terminada.') : 'Buscando: los resultados aparecen a medida que responde cada proveedor.'}{' '}
            {simulated ? 'No se gastaron créditos.' : `Créditos usados: ${formatCredits(credits)}.`}
          </p>
        </div>
      </header>

      <section className="figures ind-figures-pair" aria-label="Resumen de resultados">
        <BarFigure number={1} title="Ofertas encontradas por proveedor" buckets={jobsBuckets(view.runs)} wideLabels fuente={`${fuente}; ofertas de cada respuesta, sin quitar las repetidas`} onSource={() => setSourceOf(view.providers)} />
        <BarFigure number={2} title="Ofertas por ubicación" buckets={locationBuckets(merged)} wideLabels fuente={`${fuente}; las 5 ubicaciones con más ofertas entre todos los proveedores`} onSource={() => setSourceOf(view.providers)} />
      </section>

      <section className="cuadro batch-cuadro" aria-labelledby="ofe-cuadro-3">
        <div className="cuadro-head">
          <div>
            <h2 id="ofe-cuadro-3">
              <span className="num">Cuadro 3.</span> Ofertas
            </h2>
            <p className="meta">Las ofertas de todos los proveedores juntas. Una oferta con el mismo título y la misma ubicación en otro proveedor lo dice.</p>
          </div>
          <div className="tabs" role="tablist" aria-label="Ofertas por proveedor">
            {tabs.map((t, i) => (
              <button key={t.id} type="button" role="tab" className="tab" id={`ofe-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="ofe-panel" tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)} onKeyDown={(e) => onKey(e, i)}>
                {t.label} ({t.count})
              </button>
            ))}
          </div>
        </div>

        <ul className="ind-provider-status" aria-label="Estado de cada proveedor">
          {view.providers.map((id) => {
            const run = view.runs.find((r) => r.providerId === id);
            return (
              <li key={id}>
                <strong>{LOOKUP_PROVIDER_LABEL[id]}</strong> <RunTag run={run} words={WORDS} />
                {run && (
                  <span className="cell-sub">
                    {' '}
                    · {creditsCell(run, simulated)} cr. · {msCell(run)}
                  </span>
                )}
                <RunReason run={run} onOpenSettings={onOpenSettings} />
                {run?.data?.notes.map((n) => (
                  <span className="cell-sub ind-reason" key={n}>
                    {n}
                  </span>
                ))}
                <button type="button" className="text-button" disabled={!run} onClick={() => setSourceOf([id])}>
                  Ver solicitudes y JSON
                </button>
              </li>
            );
          })}
        </ul>

        <div className="table-scroll" role="tabpanel" id="ofe-panel" aria-labelledby={`ofe-tab-${tab}`}>
          <table className="ind-table ind-jobs">
            <caption className="sr-only">Ofertas de empleo de la empresa buscada</caption>
            <thead>
              <tr>
                {['Proveedor', 'Título', 'Ubicación', 'Publicada', 'Modalidad', 'Enlace'].map((h) => (
                  <th scope="col" key={h}>
                    <span className="th">{h}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.key}>
                  <th scope="row" className="row-label">
                    {LOOKUP_PROVIDER_LABEL[m.providerId]}
                  </th>
                  <td>
                    {m.job.title}
                    {m.alsoIn.length > 0 && <span className="cell-sub">También en {m.alsoIn.map((id) => LOOKUP_PROVIDER_LABEL[id]).join(', ')}</span>}
                  </td>
                  <td>{m.job.location ?? DASH}</td>
                  <td className="num">{formatPosted(m.job.postedAt)}</td>
                  <td>{m.job.modality ?? DASH}</td>
                  <td>
                    {m.job.url ? (
                      <a href={m.job.url} target="_blank" rel="noopener noreferrer">
                        Abrir oferta<span className="sr-only"> «{m.job.title}» en una pestaña nueva</span>
                      </a>
                    ) : (
                      DASH
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={6} className="cell-sub">
                    {finished ? 'Ningún proveedor devolvió ofertas para estos datos.' : 'Todavía no llegaron ofertas.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="cuadro-foot">
          <Fuente text={`${fuente}; una fila por oferta`} onSource={() => setSourceOf(tab === 'todas' ? view.providers : [tab])} />
        </div>
        <SaveLines view={view} storageOk={storageOk} onRetrySave={onRetrySave} />
      </section>

      <section className="cuadro batch-cuadro" aria-labelledby="ofe-cuadro-4">
        <div className="cuadro-head">
          <div>
            <h2 id="ofe-cuadro-4">
              <span className="num">Cuadro 4.</span> Solicitudes
            </h2>
            <p className="meta">Cada solicitud que se hizo, en orden, con su código HTTP, sus créditos y su tiempo.</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="ind-table">
            <caption className="sr-only">Solicitudes hechas a los proveedores</caption>
            <thead>
              <tr>
                {['Proveedor', 'Paso', 'Código HTTP', 'Créditos', 'Tiempo'].map((h, i) => (
                  <th scope="col" key={h} className={i >= 2 ? 'num' : undefined}>
                    <span className="th">{h}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calls.map((call) => (
                <tr key={`${call.providerId}-${call.seq}`}>
                  <th scope="row" className="row-label">
                    {LOOKUP_PROVIDER_LABEL[call.providerId]}
                  </th>
                  <td>{call.step}</td>
                  <td className="num">{call.status ?? DASH}</td>
                  <td className="num">{simulated ? '0' : call.credits === null ? DASH : `${formatCredits(call.credits)}${call.creditsEstimated && call.credits > 0 ? ' (est.)' : ''}`}</td>
                  <td className="num">{call.ms === null ? DASH : `${call.ms.toLocaleString('es-PE')} ms`}</td>
                </tr>
              ))}
              {calls.length === 0 && (
                <tr>
                  <td colSpan={5} className="cell-sub">
                    {finished ? 'No se hizo ninguna solicitud: los proveedores no pudieron buscar con estos datos.' : 'Todavía no se hizo ninguna solicitud.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="cuadro-foot">
          <Fuente text={`${fuente}; una fila por solicitud`} onSource={() => setSourceOf(view.providers)} />
        </div>
      </section>

      {sourceOf && <CallsSourceSheet providers={sourceOf} runs={view.runs} simulated={simulated} onClose={() => setSourceOf(null)} />}
    </div>
  );
});
