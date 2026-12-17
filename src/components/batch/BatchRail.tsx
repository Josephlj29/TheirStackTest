import type { LoteItem } from '../../api/batch';
import { STATE_LABEL } from '../../lib/batch/labels';
import { formatSavedAt } from '../HistoryBar';
import { useVolatile, VOLATILE_NOTE } from '../../lib/storage/useVolatile';
import { Plus } from '../Icons';

export type LoteListView = { state: 'loading' } | { state: 'error' } | { state: 'ready'; items: LoteItem[] };

interface Props {
  list: LoteListView;
  /** Saved lote on screen; null when a new one is being prepared. */
  selectedId: number | null;
  onSelect: (id: number) => void;
  onNew: () => void;
  onReload: () => void;
  /** A new lote cannot be started while one is running. */
  newDisabled: boolean;
  /** True while the new-lote flow is on screen. */
  creating: boolean;
}

/** What the rail shows in the "Lotes" area: "Nuevo lote" on top and the saved lotes below. */
export function BatchRailBody({ list, selectedId, onSelect, onNew, onReload, newDisabled, creating }: Props) {
  const volatile = useVolatile();
  return (
    <>
      <div className="rail-new">
        <button type="button" className="secondary" disabled={newDisabled} aria-current={creating ? 'true' : undefined} onClick={onNew}>
          <Plus />
          Nuevo lote
        </button>
      </div>

      <h2 className="rail-heading" id="lotes-heading">
        Lotes de esta pestaña
      </h2>

      {volatile && (
        <div className="rail-note">
          <p>{VOLATILE_NOTE}</p>
        </div>
      )}

      {list.state === 'loading' && (
        <div className="rail-skeleton" role="status" aria-label="Cargando lotes">
          {[0, 1, 2].map((i) => (
            <span className="skeleton" key={i} />
          ))}
        </div>
      )}

      {list.state === 'error' && (
        <div className="rail-note">
          <p>No se pudo leer la lista de lotes.</p>
          <button type="button" className="text-button" onClick={onReload}>
            Reintentar
          </button>
        </div>
      )}

      {list.state === 'ready' && list.items.length === 0 && (
        <div className="rail-note">
          <p>Aún no hay lotes en esta pestaña.</p>
        </div>
      )}

      {list.state === 'ready' && list.items.length > 0 && (
        <ul className="presets" aria-labelledby="lotes-heading">
          {list.items.map((l) => (
            <li key={l.idLote}>
              <button type="button" className="preset op lote" aria-current={l.idLote === selectedId} onClick={() => onSelect(l.idLote)}>
                <span className="op-name">{l.nombre}</span>
                <span className="op-cost">{l.registros.toLocaleString('es-PE')} reg.</span>
                <span className="op-flags">
                  <span className="op-flag">{STATE_LABEL[l.estado] ?? l.estado}</span>
                  {l.esSimulacion && <span className="op-flag">Simulación</span>}
                  <span className="lote-date">{formatSavedAt(l.fechaCreacion)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
