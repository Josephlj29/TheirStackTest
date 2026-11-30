import type { SaveResult } from '../api/theirstack';
import type { Mode } from '../lib/filters';
import { Database } from './Icons';

export type SaveState = { status: 'idle' } | { status: 'saving' } | { status: 'saved'; result: SaveResult } | { status: 'error'; result: SaveResult };

/**
 * One-line outcome of saving a live answer to the test database. Renders nothing while idle.
 * Without `mode` (catalog providers) the wording is neutral: no count of offers or companies.
 */
export function SaveStatus({ mode, state, onRetry }: { mode?: Mode; state: SaveState; onRetry: () => void }) {
  if (state.status === 'idle') return null;

  if (state.status === 'saving') {
    return (
      <p className="save-status" role="status">
        <span className="loader" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        Guardando en la base de pruebas…
      </p>
    );
  }

  if (state.status === 'error') {
    return (
      <p className="save-status" role="status">
        <Database />
        No se pudo guardar {mode ? 'esta búsqueda' : 'este resultado'} en la base de pruebas.
        <button type="button" className="text-button" onClick={onRetry}>
          Reintentar
        </button>
      </p>
    );
  }

  const { idConsulta, esProcesada, ofertaCantidad = 0, empresaCantidad = 0 } = state.result;
  if (!esProcesada) {
    return (
      <p className="save-status" role="status">
        <Database />
        Guardado sin clasificar · consulta N.º {idConsulta}. Avisa al administrador del módulo.
        <button type="button" className="text-button" onClick={onRetry}>
          Reintentar
        </button>
      </p>
    );
  }
  if (!mode) {
    return (
      <p className="save-status" role="status">
        <Database />
        Guardado en la base de pruebas · consulta N.º {idConsulta}
      </p>
    );
  }
  const count = mode === 'jobs' ? `${ofertaCantidad} ${ofertaCantidad === 1 ? 'oferta' : 'ofertas'}` : `${empresaCantidad} ${empresaCantidad === 1 ? 'empresa' : 'empresas'}`;
  return (
    <p className="save-status" role="status">
      <Database />
      Guardado en la base de pruebas · consulta N.º {idConsulta} · {count}
    </p>
  );
}
