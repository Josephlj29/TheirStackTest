import type { SaveResult } from '../api/theirstack';
import type { Mode } from '../lib/filters';
import { useVolatile } from '../lib/storage/useVolatile';
import { Database } from './Icons';

const LOST_ON_RELOAD = ' · se perderá al recargar la página';

export type SaveState = { status: 'idle' } | { status: 'saving' } | { status: 'saved'; result: SaveResult } | { status: 'error'; result: SaveResult };

/**
 * One-line outcome of saving a live answer in this browser. Renders nothing while idle.
 * Without `mode` (catalog providers) the wording is neutral: no count of offers or companies.
 */
export function SaveStatus({ mode, state, onRetry }: { mode?: Mode; state: SaveState; onRetry: () => void }) {
  const volatile = useVolatile();
  if (state.status === 'idle') return null;

  if (state.status === 'saving') {
    return (
      <p className="save-status" role="status">
        <span className="loader" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        Guardando en este navegador…
      </p>
    );
  }

  if (state.status === 'error') {
    return (
      <p className="save-status" role="status">
        <Database />
        No se pudo guardar {mode ? 'esta búsqueda' : 'este resultado'} en este navegador.
        <button type="button" className="text-button" onClick={onRetry}>
          Reintentar
        </button>
      </p>
    );
  }

  const { idConsulta, ofertaCantidad = 0, empresaCantidad = 0 } = state.result;
  if (!mode) {
    return (
      <p className="save-status" role="status">
        <Database />
        Guardado en este navegador · consulta N.º {idConsulta}
        {volatile && LOST_ON_RELOAD}
      </p>
    );
  }
  const count = mode === 'jobs' ? `${ofertaCantidad} ${ofertaCantidad === 1 ? 'oferta' : 'ofertas'}` : `${empresaCantidad} ${empresaCantidad === 1 ? 'empresa' : 'empresas'}`;
  return (
    <p className="save-status" role="status">
      <Database />
      Guardado en este navegador · consulta N.º {idConsulta} · {count}
      {volatile && LOST_ON_RELOAD}
    </p>
  );
}
