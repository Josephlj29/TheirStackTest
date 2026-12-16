import { formatCredits } from '../../lib/batch/estimate';
import { METHOD_LABEL, PROVIDER_LABEL, RESULT_LABEL } from '../../lib/batch/labels';
import { BATCH_ADAPTERS } from '../../lib/batch/providers';
import type { AttemptRecord, ProviderCode, ProviderRequest } from '../../lib/batch/types';
import { attemptsByCall, dataCalls, type RunRecord } from '../../lib/individual/executor';
import { JsonView } from '../JsonView';
import { Sheet } from '../Sheet';

/** "GET /api/v2/profile?profile_url=…": the request as the provider's own route sees it (the key is added below, never here). */
export function requestLine(request: ProviderRequest): string {
  const query = request.query ? new URLSearchParams(Object.entries(request.query).filter(([, v]) => v !== '')).toString() : '';
  return `${request.method} ${request.path}${query ? `?${query}` : ''}`;
}

interface Props {
  /** Providers whose requests are shown, in order. */
  providers: ProviderCode[];
  records: RunRecord[];
  simulated: boolean;
  onClose: () => void;
}

/** "Fuente": every request the providers received for this person, exactly as sent, with the raw answer. */
export function ProviderSourceSheet({ providers, records, simulated, onClose }: Props) {
  const sections = providers.map((id) => ({
    id,
    runs: records
      .filter((r) => r.plan.providerId === id)
      .map((record) => {
        const calls = dataCalls(record.calls);
        const attempts = attemptsByCall(record.calls, record.summary.attempts);
        return { record, items: calls.map((call, i) => ({ call, attempt: attempts[i] })) };
      }),
  }));
  const total = sections.reduce((n, s) => n + s.runs.reduce((m, r) => m + r.items.length, 0), 0);
  return (
    <Sheet
      wide
      title="Fuente de los datos"
      subtitle={`${providers.map((id) => PROVIDER_LABEL[id]).join(', ')} · ${total} ${total === 1 ? 'solicitud' : 'solicitudes'}${simulated ? ' · simulación: no se envió a ningún proveedor' : ''}`}
      onClose={onClose}
    >
      {simulated && <p className="params-note source-params-note">Respuesta simulada: la solicitud es la que se enviaría con los datos de ahora, en modo real; la respuesta es inventada.</p>}
      {total === 0 && <p className="cell-sub">Este proveedor no recibió solicitudes: no había datos para ninguna de sus búsquedas.</p>}
      {sections.map((s) =>
        s.runs.flatMap((run) =>
          run.items.map(({ call, attempt }, i) => (
            <section className="sheet-section" key={`${run.record.plan.id}-${call.seq}`}>
              <h3>
                {PROVIDER_LABEL[s.id]} · {attemptTitle(attempt, call.request, s.id)}
                <span className="cell-sub"> · solicitud {i + 1}</span>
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
                  <dd className={attempt ? undefined : 'empty'}>{simulated ? 'Sin costo' : attempt ? `${formatCredits(attempt.credits)}${attempt.creditsEstimated && attempt.credits > 0 ? ' (estimado)' : ''}` : '—'}</dd>
                </div>
                <div className="fact">
                  <dt>Resultado</dt>
                  <dd className={attempt ? undefined : 'empty'}>{attempt ? RESULT_LABEL[attempt.result] : '—'}</dd>
                </div>
              </dl>
              <JsonView value={requestLine(call.request)} raw filename="solicitud.txt" label="Solicitud enviada" short />
              {call.request.body !== undefined && <JsonView value={call.request.body} filename="cuerpo.json" label="Cuerpo de la solicitud" short />}
              {call.request.query && <JsonView value={call.request.query} filename="parametros.json" label="Parámetros de la solicitud" short />}
              <p className="params-note source-params-note">Respuesta cruda del servicio</p>
              <JsonView value={call.body} filename="respuesta.json" label="Respuesta cruda del servicio" />
            </section>
          )),
        ),
      )}
    </Sheet>
  );
}

function attemptTitle(attempt: AttemptRecord | undefined, request: ProviderRequest, id: ProviderCode): string {
  if (attempt) return METHOD_LABEL[attempt.method];
  const adapter = BATCH_ADAPTERS.find((a) => a.id === id);
  return adapter && request.path === adapter.profileOperationPath ? 'Perfil completo' : 'Búsqueda';
}
