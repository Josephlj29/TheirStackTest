import { useEffect, useState } from 'react';
import { STOP_TEXT } from '../../lib/batch/engine';
import { formatCredits } from '../../lib/batch/estimate';
import { LOOKUP_LABEL, METHOD_LABEL, PROVIDER_LABEL, RESULT_LABEL } from '../../lib/batch/labels';
import { PROVIDER_CODES } from '../../lib/batch/config';
import type { RunView } from '../../lib/batch/useBatchRun';
import { LOOKUP_METHODS } from '../../lib/batch/types';
import { Database, Pause, Play, Stop } from '../Icons';

interface Props {
  view: RunView;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onResults: () => void;
}

const STATUS_TEXT: Record<RunView['status'], string> = {
  running: 'En ejecución',
  paused: 'En pausa',
  done: 'Terminado',
  cancelled: 'Cancelado',
};

/** "2 min 05 s". */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `${s} s`;
  return `${m} min ${String(s).padStart(2, '0')} s`;
}

function clock(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

export function RunStep({ view, onPause, onResume, onCancel, onResults }: Props) {
  const live = view.status === 'running' || view.status === 'paused';
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (view.status !== 'running') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [view.status]);

  const end = view.endedAt ?? now;
  const elapsed = end - view.startedAt;
  const providers = PROVIDER_CODES.filter((id) => view.cfg.providers[id].enabled);
  const waiting = view.throttle && view.throttle.until > now ? Math.ceil((view.throttle.until - now) / 1000) : 0;

  return (
    <>
      <section className="state batch-run-head" aria-live="polite">
        <h2>
          {STATUS_TEXT[view.status]}
          {view.cfg.mode === 'simulacion' && <span className="sample-flag">Simulación</span>}
        </h2>
        <p>
          Lote «{view.name}» · {view.leads.length.toLocaleString('es-PE')} leads · {formatElapsed(elapsed)} transcurridos
          {view.cfg.mode === 'simulacion' ? ' · no se consumen créditos' : ''}
        </p>
        {waiting > 0 && view.throttle && (
          <p className="batch-throttle" role="status">
            Esperando {waiting} s: {PROVIDER_LABEL[view.throttle.providerId]} pidió ir más despacio.
          </p>
        )}
        <StorageLine view={view} />
      </section>

      {providers.map((id) => {
        const t = view.totals[id];
        const total = t?.total ?? view.leads.length;
        const processed = t?.processed ?? 0;
        const pct = total === 0 ? 0 : Math.min(100, (processed / total) * 100);
        const cap = view.cfg.providers[id].creditCap;
        const credits = t?.credits ?? 0;
        const byMethod = LOOKUP_METHODS.map((m) => ({ m, n: view.outcomes.filter((o) => o.providerId === id && o.result === 'encontrado' && o.method === m).length })).filter((x) => x.n > 0);
        const remaining = processed > 0 && live ? ((elapsed / processed) * (total - processed)) : null;
        return (
          <section className="cuadro batch-cuadro batch-provider-run" key={id} aria-labelledby={`run-${id}`}>
            <div className="cuadro-head">
              <div>
                <h2 id={`run-${id}`}>{PROVIDER_LABEL[id]}</h2>
                <p className="meta">
                  {processed.toLocaleString('es-PE')} de {total.toLocaleString('es-PE')} leads procesados
                  {remaining !== null ? ` · faltan unos ${formatElapsed(remaining)}` : ''}
                  {t?.stopReason && t.stopReason !== 'cancelado' ? ` · ${STOP_TEXT[t.stopReason]}` : ''}
                </p>
              </div>
            </div>
            <div className="batch-run-body">
              <div className="progress" role="progressbar" aria-label={`Avance de ${PROVIDER_LABEL[id]}`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={processed}>
                <i className={live ? 'live' : undefined} style={{ width: `${pct}%` }} />
              </div>
              <dl className="run-counts">
                <div>
                  <dt>Encontrados</dt>
                  <dd>
                    {t?.counts.encontrado ?? 0}
                    {byMethod.length > 0 && <span className="cell-sub">{byMethod.map((x) => `${LOOKUP_LABEL[x.m]} ${x.n}`).join(' · ')}</span>}
                  </dd>
                </div>
                <div>
                  <dt>Requieren revisión</dt>
                  <dd>{t?.counts.requiere_revision ?? 0}</dd>
                </div>
                <div>
                  <dt>No encontrados</dt>
                  <dd>{t?.counts.no_encontrado ?? 0}</dd>
                </div>
                <div>
                  <dt>Errores</dt>
                  <dd>{t?.counts.error ?? 0}</dd>
                </div>
                <div>
                  <dt>Omitidos</dt>
                  <dd>{t?.counts.omitido ?? 0}</dd>
                </div>
                <div>
                  <dt>Solicitudes</dt>
                  <dd>{t?.requests ?? 0}</dd>
                </div>
              </dl>
              <div className="meter batch-credits">
                {view.cfg.mode === 'simulacion' ? (
                  <>Créditos usados: <strong>0</strong> (simulación)</>
                ) : (
                  <>
                    Créditos usados: <strong>{formatCredits(credits)}</strong>
                    {cap !== null ? <> de {formatCredits(cap)} (tope)</> : null}
                    <span className="meter-sub">{t?.creditsMeasured ? 'Medidos por el proveedor.' : t?.stopReason==='cargo_incierto' ? 'Cargo sin confirmar: consulta el panel antes de reintentar.' : 'Estimación; verifica el consumo en el panel del proveedor.'}</span>
                    {cap !== null && cap > 0 && (
                      <div className="capacity" aria-hidden="true">
                        <i className="cost" style={{ width: `${Math.min(100, (credits / cap) * 100)}%` }} />
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>
        );
      })}

      <section className="cuadro batch-cuadro" aria-labelledby="log-title">
        <div className="cuadro-head">
          <div>
            <h2 id="log-title">
              <span className="num">Cuadro 1.</span> Últimas consultas
            </h2>
            <p className="meta">Los celulares y emails aparecen ocultos; los nombres, solo con iniciales.</p>
          </div>
        </div>
        {view.log.length === 0 ? (
          <p className="cell-sub batch-empty">Todavía no hay consultas.</p>
        ) : (
          <ol className="run-log" aria-label="Últimas consultas">
            {view.log.map((l) => (
              <li key={l.id}>
                <span className="log-time">{clock(l.at)}</span>
                <span>{PROVIDER_LABEL[l.providerId]}</span>
                <span className="num">N.º {l.idOportunidad}</span>
                <span>
                  {METHOD_LABEL[l.method]}
                  {l.subject && <span className="cell-sub"> · {l.subject}</span>}
                </span>
                <span>{RESULT_LABEL[l.result]}</span>
                <span className="num">{l.credits === 0 ? '0 cr.' : `${formatCredits(l.credits)} cr.`}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="batch-actions">
        {live ? (
          <>
            {view.status === 'running' ? (
              <button type="button" className="secondary" onClick={onPause}>
                <Pause />
                Pausar
              </button>
            ) : (
              <button type="button" className="secondary" onClick={onResume}>
                <Play />
                Reanudar
              </button>
            )}
            <button type="button" className="secondary" onClick={onCancel}>
              <Stop />
              Cancelar
            </button>
          </>
        ) : (
          <button type="button" className="primary" onClick={onResults}>
            Ver resultados
          </button>
        )}
      </div>
    </>
  );
}

export function StorageLine({ view }: { view: RunView }) {
  const s = view.storage;
  if (s.kind === 'off') {
    return view.cfg.mode === 'simulacion' ? (
      <p className="save-status" role="status">
        <Database />
        Esta simulación no se guarda en la base de pruebas.
      </p>
    ) : null;
  }
  if (s.kind === 'not_configured') {
    return (
      <p className="save-status" role="status">
        <Database />
        Este lote no se guardará: la base de pruebas no está habilitada.
      </p>
    );
  }
  if (s.kind === 'error') {
    return (
      <p className="save-status" role="status">
        <Database />
        No se pudo crear el lote en la base de pruebas. No podrás reabrir estos resultados desde Lotes guardados; expórtalos antes de cerrar la pestaña.
      </p>
    );
  }
  const unsavedProfiles = view.cfg.mode === 'real'
    ? view.outcomes.filter((o) => o.result === 'encontrado' && o.profile !== null && o.idConsulta === null).length
    : 0;
  const partial = s.failures > 0 || unsavedProfiles > 0;
  return (
    <p className="save-status" role="status">
      <Database />
      {s.kind === 'saving' ? 'Guardando en la base de pruebas' : partial ? 'Guardado parcial' : 'Lote guardado'} · lote N.º {s.idLote}
      {s.failures > 0 && ` · Escrituras sin confirmar: ${s.failures}.`}
      {unsavedProfiles > 0 && ` · Fichas sin guardado confirmado: ${unsavedProfiles}. Exporta los resultados antes de cerrar esta pestaña.`}
      {view.cfg.mode === 'simulacion' ? ' Solo se registran resultados de simulación, no fichas reales.' :
        s.kind === 'saved' && ' Consulta las fichas registradas en Lotes guardados → Ver ficha → Ver perfil.'}
    </p>
  );
}
