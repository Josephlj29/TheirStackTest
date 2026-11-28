import { useState } from 'react';
import { JsonView } from './JsonView';
import { Sheet } from './Sheet';

export interface SourceRecord {
  endpoint: string;
  /** POST body, or the parameters of a GET request. */
  body: Record<string, unknown>;
  /** HTTP method; POST when omitted (TheirStack). */
  method?: 'GET' | 'POST';
  /** Query string with its leading `?` (GET requests). */
  query?: string;
  /** Provider name shown in the sheet subtitle. */
  provider?: string;
  response?: unknown;
  ms?: number;
  at?: Date;
  rows?: number;
  sample?: boolean;
  /** Credits charged by this search, from the billing headers or the balance difference. */
  creditsCharged?: number | null;
  creditsRemaining?: number | null;
}

export function SourceSheet({ source, onClose }: { source: SourceRecord; onClose: () => void }) {
  const hasResponse = source.response !== undefined;
  const method = source.method ?? 'POST';
  const isGet = method === 'GET';
  const requestLine = `${method} ${source.endpoint}${source.query ?? ''}`;
  const tabs = [
    { id: 'request', label: 'Solicitud' },
    ...(hasResponse ? [{ id: 'response', label: 'Respuesta cruda' }] : []),
  ];
  const [tab, setTab] = useState(hasResponse ? 'response' : 'request');

  return (
    <Sheet
      title="Fuente de los datos"
      subtitle={`${source.provider ? `${source.provider} · ` : ''}${method} ${source.endpoint}${source.sample ? ' · datos de ejemplo, sin consultar el servicio' : ''}`}
      tabs={tabs}
      activeTab={tab}
      onTab={setTab}
      onClose={onClose}
    >
      <dl className="facts source-grid">
        <div className="fact">
          <dt>Método</dt>
          <dd>
            <code>{method}</code>
          </dd>
        </div>
        <div className="fact">
          <dt>Endpoint</dt>
          <dd>
            <code>{source.endpoint}</code>
          </dd>
        </div>
        <div className="fact">
          <dt>Registros</dt>
          <dd className={source.rows === undefined ? 'empty' : undefined}>{source.rows ?? 'Aún no ejecutada'}</dd>
        </div>
        <div className="fact">
          <dt>Tiempo</dt>
          <dd className={source.ms === undefined ? 'empty' : undefined}>
            {source.ms !== undefined ? `${source.ms.toLocaleString('es-PE')} ms` : '—'}
          </dd>
        </div>
        <div className="fact">
          <dt>Créditos cobrados</dt>
          <dd className={!source.sample && source.creditsCharged == null ? 'empty' : undefined}>
            {source.sample
              ? 'Datos de ejemplo, sin costo'
              : source.creditsCharged != null
                ? source.creditsCharged.toLocaleString('es-PE')
                : '—'}
          </dd>
        </div>
      </dl>
      {tab === 'request' && isGet && (
        <>
          <JsonView value={requestLine} raw filename="solicitud.txt" label="Solicitud enviada" short />
          <p className="params-note source-params-note">Parámetros enviados</p>
          <JsonView value={source.body} filename="parametros.json" label="Parámetros de la solicitud" short />
        </>
      )}
      {tab === 'request' && !isGet && <JsonView value={source.body} filename="solicitud.json" label="Cuerpo de la solicitud" />}
      {tab === 'response' && <JsonView value={source.response} filename="respuesta.json" label="Respuesta cruda del servicio" />}
    </Sheet>
  );
}
