import { useState } from 'react';
import { JsonView } from './JsonView';
import { Sheet } from './Sheet';

export interface SourceRecord {
  endpoint: string;
  body: Record<string, unknown>;
  response?: unknown;
  ms?: number;
  at?: Date;
  rows?: number;
  sample?: boolean;
}

export function SourceSheet({ source, onClose }: { source: SourceRecord; onClose: () => void }) {
  const hasResponse = source.response !== undefined;
  const tabs = [
    { id: 'request', label: 'Solicitud' },
    ...(hasResponse ? [{ id: 'response', label: 'Respuesta cruda' }] : []),
  ];
  const [tab, setTab] = useState(hasResponse ? 'response' : 'request');

  return (
    <Sheet
      title="Fuente de los datos"
      subtitle={`POST ${source.endpoint}${source.sample ? ' · datos de ejemplo, sin consultar el servicio' : ''}`}
      tabs={tabs}
      activeTab={tab}
      onTab={setTab}
      onClose={onClose}
    >
      <dl className="facts source-grid">
        <div className="fact">
          <dt>Método</dt>
          <dd>
            <code>POST</code>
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
      </dl>
      {tab === 'request' && <JsonView value={source.body} filename="solicitud.json" label="Cuerpo de la solicitud" />}
      {tab === 'response' && <JsonView value={source.response} filename="respuesta.json" label="Respuesta cruda del servicio" />}
    </Sheet>
  );
}
