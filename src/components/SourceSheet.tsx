import { useState } from 'react';
import { simulationMarker } from '../lib/dataMode';
import { formatSavedAt } from './HistoryBar';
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
  /** Simulated: the request was not sent and the response comes from a documented example or was invented. */
  simulated?: boolean;
  /** With `simulated`: the response is synthetic data built from the request, not a documented example. */
  synthetic?: boolean;
  /** The scenario a simulated response was taken from. */
  scenario?: { label: string; sourceLabel: string };
  /** Credits charged by this search, from the billing headers or the balance difference. */
  creditsCharged?: number | null;
  creditsRemaining?: number | null;
  /** Saved earlier in the test database: shown again without calling the provider. */
  historical?: { idConsulta: number; fechaEjecucion: Date; preset?: string | null };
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
      subtitle={`${source.provider ? `${source.provider} · ` : ''}${method} ${source.endpoint}${source.simulated ? ` · ${simulationMarker(source.synthetic).toLowerCase()}, no se envió al servicio` : ''}${source.historical ? ' · histórico, guardado en este navegador' : ''}`}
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
          <dd className={!source.simulated && !source.historical && source.creditsCharged == null ? 'empty' : undefined}>
            {source.historical
              ? 'Histórico: no consumió créditos ahora'
              : source.simulated
              ? 'Sin costo'
              : source.creditsCharged != null
                ? source.creditsCharged.toLocaleString('es-PE')
                : '—'}
          </dd>
        </div>
        {source.historical && (
          <div className="fact wide">
            <dt>Consulta original</dt>
            <dd>
              Guardada el {formatSavedAt(source.historical.fechaEjecucion)}
              <span className="cell-sub">Consulta N.º {source.historical.idConsulta} guardada en este navegador</span>
            </dd>
          </div>
        )}
        {source.simulated && source.scenario && (
          <div className="fact wide">
            <dt>{source.synthetic ? 'Datos' : 'Escenario del ejemplo'}</dt>
            <dd>
              {source.scenario.label}
              <span className="cell-sub">Fuente: {source.scenario.sourceLabel}</span>
            </dd>
          </div>
        )}
      </dl>
      {tab === 'request' && source.historical && (
        <p className="params-note source-params-note">Solicitud guardada: es la que se envió al proveedor cuando se hizo esta consulta.</p>
      )}
      {tab === 'request' && source.simulated && (
        <p className="params-note source-params-note">Solicitud no enviada: es la que se enviaría con los datos de ahora, en modo real.</p>
      )}
      {tab === 'request' && isGet && (
        <>
          <JsonView value={requestLine} raw filename="solicitud.txt" label="Solicitud enviada" short />
          <p className="params-note source-params-note">{source.simulated ? 'Parámetros de la solicitud' : 'Parámetros enviados'}</p>
          <JsonView value={source.body} filename="parametros.json" label="Parámetros de la solicitud" short />
        </>
      )}
      {tab === 'request' && !isGet && <JsonView value={source.body} filename="solicitud.json" label="Cuerpo de la solicitud" />}
      {tab === 'response' && <JsonView value={source.response} filename="respuesta.json" label="Respuesta cruda del servicio" />}
    </Sheet>
  );
}
