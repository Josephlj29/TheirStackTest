import { forwardRef, useState, type ReactNode } from 'react';
import { formatCredits } from '../../lib/batch/estimate';
import { COMPANY_FIELDS, type CompanyFound, type CompanyRecord } from '../../lib/individual/company/types';
import { LOOKUP_PROVIDER_LABEL, type LookupProviderId } from '../../lib/individual/lookup';
import { companyBuckets, totalCredits } from '../../lib/individual/lookupResults';
import type { LookupView } from '../../lib/individual/useLookupRun';
import { BarFigure, Fuente } from '../Figures';
import { CallsSourceSheet } from './CallsSourceSheet';
import { Clamp, creditsCell, DASH, msCell, RunReason, RunTag, SaveLines } from './LookupParts';

interface Props {
  view: LookupView<CompanyFound>;
  storageOk: boolean | null;
  onRetrySave: (providerId: LookupProviderId) => void;
  onOpenSettings: () => void;
}

const WORDS = { found: 'Encontrada', not_found: 'No encontrada' };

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

function cellOf(record: CompanyRecord | null, key: keyof CompanyRecord): ReactNode {
  const value = record?.[key] ?? null;
  if (value === null || value === '') return DASH;
  if (key === 'linkedin') {
    const url = String(value);
    return (
      <a href={url} target="_blank" rel="noreferrer noopener" title={url}>
        {url.replace(/^https?:\/\/(www\.)?/, '')}
      </a>
    );
  }
  if (key === 'description') return <Clamp text={String(value)} />;
  return String(value);
}

/** Results of a company lookup: figure, comparison table and the list of requests, each with its Fuente. */
export const EmpresaResults = forwardRef<HTMLHeadingElement, Props>(function EmpresaResults({ view, storageOk, onRetrySave, onOpenSettings }, headingRef) {
  const simulated = view.mode === 'simulacion';
  const [sourceOf, setSourceOf] = useState<LookupProviderId[] | null>(null);
  const finished = view.status !== 'running';
  const columns = view.providers.map((id) => ({ id, run: view.runs.find((r) => r.providerId === id) }));
  const credits = totalCredits(view.runs);
  const how = simulated ? 'simulación' : 'consulta real';
  const fuente = `${view.providers.length} ${view.providers.length === 1 ? 'proveedor' : 'proveedores'}, ${how}`;
  const calls = view.runs.flatMap((r) => r.calls);

  return (
    <div className="ind-results">
      <header className="batch-results-head">
        <div>
          <h2 ref={headingRef} tabIndex={-1} id="emp-results-title">
            Resultados
            {simulated && <span className="sample-flag">Respuesta simulada</span>}
          </h2>
          <p>
            {finished ? (view.status === 'cancelled' ? 'Búsqueda detenida: se muestra lo que alcanzó a responder.' : 'Búsqueda terminada.') : 'Buscando: los resultados aparecen a medida que responde cada proveedor.'}{' '}
            {simulated ? 'No se gastaron créditos.' : `Créditos usados: ${formatCredits(credits)}.`}
          </p>
        </div>
      </header>

      <section className="figures ind-figure" aria-label="Resumen de resultados">
        <BarFigure
          number={1}
          title="Campos encontrados por proveedor"
          buckets={companyBuckets(view.runs)}
          wideLabels
          scaleMax={COMPANY_FIELDS.length}
          suffix={` de ${COMPANY_FIELDS.length}`}
          fuente={`${fuente}; campos con dato entre las ${COMPANY_FIELDS.length} filas de datos del Cuadro 2`}
          onSource={() => setSourceOf(view.providers)}
        />
      </section>

      <section className="cuadro batch-cuadro" aria-labelledby="emp-cuadro-2">
        <div className="cuadro-head">
          <div>
            <h2 id="emp-cuadro-2">
              <span className="num">Cuadro 2.</span> Comparación por proveedor
            </h2>
            <p className="meta">Lo que devolvió cada proveedor para la misma empresa. «—» es un dato que el proveedor no trajo.</p>
          </div>
        </div>
        <div className="table-scroll ind-compare">
          <table className="compare ind-table">
            <caption className="sr-only">Comparación de los proveedores para la empresa buscada</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="th">Dato</span>
                </th>
                {columns.map((c) => (
                  <th scope="col" key={c.id}>
                    <span className="th">{LOOKUP_PROVIDER_LABEL[c.id]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Row
                label="Resultado"
                cells={columns.map((c) => (
                  <>
                    <RunTag run={c.run} words={WORDS} />
                    <RunReason run={c.run} onOpenSettings={onOpenSettings} />
                    {c.run?.data?.notes.map((n) => (
                      <span className="cell-sub ind-reason" key={n}>
                        {n}
                      </span>
                    ))}
                  </>
                ))}
              />
              <Row label="Créditos usados" cells={columns.map((c) => creditsCell(c.run, simulated))} num />
              <Row label="Tiempo" cells={columns.map((c) => msCell(c.run))} num />
              {COMPANY_FIELDS.map((f) => (
                <Row key={f.key} label={f.label} cells={columns.map((c) => cellOf(c.run?.data?.record ?? null, f.key))} num={f.key === 'founded'} />
              ))}
              <tr>
                <th scope="row" className="row-label">
                  Fuente
                </th>
                {columns.map((c) => (
                  <td key={c.id}>
                    <button type="button" className="text-button" disabled={!c.run} onClick={() => setSourceOf([c.id])}>
                      Ver solicitudes y JSON
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="cuadro-foot">
          <Fuente text={`${fuente}. Los datos salen de la respuesta de cada proveedor, sin completarlos con otro`} />
        </div>
        <SaveLines view={view} storageOk={storageOk} onRetrySave={onRetrySave} />
      </section>

      <section className="cuadro batch-cuadro" aria-labelledby="emp-cuadro-3">
        <div className="cuadro-head">
          <div>
            <h2 id="emp-cuadro-3">
              <span className="num">Cuadro 3.</span> Solicitudes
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
