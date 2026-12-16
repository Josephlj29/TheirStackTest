import { formatCredits } from '../../lib/batch/estimate';
import { LOOKUP_PROVIDER_LABEL, type LookupProviderId, type ProviderRun } from '../../lib/individual/lookup';
import { JsonView } from '../JsonView';
import { Sheet } from '../Sheet';
import { requestLine } from './ProviderSourceSheet';

interface Props {
  /** Providers whose requests are shown, in order. */
  providers: LookupProviderId[];
  runs: ProviderRun<unknown>[];
  simulated: boolean;
  onClose: () => void;
}

/** "Fuente": every request a provider received for this company, exactly as sent, with the raw answer. */
export function CallsSourceSheet({ providers, runs, simulated, onClose }: Props) {
  const sections = providers.map((id) => ({ id, run: runs.find((r) => r.providerId === id) }));
  const total = sections.reduce((n, s) => n + (s.run?.calls.length ?? 0), 0);
  return (
    <Sheet
      wide
      title="Fuente de los datos"
      subtitle={`${providers.map((id) => LOOKUP_PROVIDER_LABEL[id]).join(', ')} · ${total} ${total === 1 ? 'solicitud' : 'solicitudes'}${simulated ? ' · simulación: no se envió a ningún proveedor' : ''}`}
      onClose={onClose}
    >
      {simulated && <p className="params-note source-params-note">Respuesta simulada: la solicitud es la que se enviaría con los datos de ahora, en modo real; la respuesta es inventada.</p>}
      {total === 0 && <p className="cell-sub">Este proveedor no recibió solicitudes{sections.find((s) => s.run?.reason)?.run?.reason ? `: ${sections.find((s) => s.run?.reason)!.run!.reason}` : '.'}</p>}
      {sections.flatMap((s) =>
        (s.run?.calls ?? []).map((call) => (
          <section className="sheet-section" key={`${s.id}-${call.seq}`}>
            <h3>
              {LOOKUP_PROVIDER_LABEL[s.id]} · {call.step}
              <span className="cell-sub"> · solicitud {call.seq}</span>
            </h3>
            <dl className="facts source-grid">
              <div className="fact">
                <dt>Estado HTTP</dt>
                <dd className={call.status === null ? 'empty' : undefined}>{call.status ?? 'Sin respuesta'}</dd>
              </div>
              <div className="fact">
                <dt>Tiempo</dt>
                <dd className={call.ms === null ? 'empty' : undefined}>{call.ms === null ? '—' : `${call.ms.toLocaleString('es-PE')} ms`}</dd>
              </div>
              <div className="fact">
                <dt>Créditos</dt>
                <dd className={call.credits === null && !simulated ? 'empty' : undefined}>{simulated ? 'Sin costo' : call.credits === null ? '—' : `${formatCredits(call.credits)}${call.creditsEstimated && call.credits > 0 ? ' (estimado)' : ''}`}</dd>
              </div>
            </dl>
            <JsonView value={requestLine(call.request)} raw filename="solicitud.txt" label="Solicitud enviada" short />
            {call.request.body !== undefined && <JsonView value={call.request.body} filename="cuerpo.json" label="Cuerpo de la solicitud" short />}
            {call.request.query && <JsonView value={call.request.query} filename="parametros.json" label="Parámetros de la solicitud" short />}
            <p className="params-note source-params-note">Respuesta cruda del servicio</p>
            <JsonView value={call.body} filename="respuesta.json" label="Respuesta cruda del servicio" />
          </section>
        )),
      )}
    </Sheet>
  );
}
