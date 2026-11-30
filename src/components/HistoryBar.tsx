import type { HistoryItem } from '../api/history';
import type { HistoryList } from '../lib/useHistory';
import { SingleCombo } from './Combo';
import { Database } from './Icons';

/** "28 nov 2026, 10:32": when a saved consulta was run. */
export function formatSavedAt(value: string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const date = d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${date}, ${time}`;
}

interface Props {
  list: HistoryList;
  /** Consulta currently on screen, when it comes from the history. */
  selectedId: number | null;
  onSelect: (item: HistoryItem) => void;
  /** Name of the preset or "Búsqueda libre" shown in each option; used only when presets exist. */
  showPreset?: boolean;
  /** "Ver todos los presets" toggle (TheirStack only). */
  allPresets?: { checked: boolean; onChange: (checked: boolean) => void };
  /** Narrows the list on the client (for example to one operation). */
  filter?: (item: HistoryItem) => boolean;
}

function optionLabel(item: HistoryItem, showPreset: boolean): string {
  const count = `${item.registros.toLocaleString('es-PE')} ${item.registros === 1 ? 'registro' : 'registros'}`;
  return [formatSavedAt(item.fechaEjecucion), showPreset ? (item.preset ?? 'Búsqueda libre') : null, count].filter(Boolean).join(' · ');
}

/** Compact control to bring back an earlier saved consulta without calling the provider. */
export function HistoryBar({ list, selectedId, onSelect, showPreset = false, allPresets, filter }: Props) {
  if (list.state === 'off') return null;

  const items = filter ? list.items.filter(filter) : list.items;
  let note: string | null = null;
  if (list.state === 'unavailable') note = 'El historial estará disponible cuando se habilite la base de pruebas.';
  else if (list.state === 'loading') note = 'Buscando búsquedas guardadas…';
  else if (list.state === 'error') note = 'No se pudo leer el historial.';
  else if (items.length === 0) note = 'Aún no hay búsquedas guardadas.';

  return (
    <section className="history-bar" aria-label="Historial de búsquedas guardadas">
      {note ? (
        <p className="history-note" role="status">
          <Database />
          {note}
          {list.state === 'error' && (
            <button type="button" className="text-button" onClick={list.reload}>
              Reintentar
            </button>
          )}
        </p>
      ) : (
        <SingleCombo
          label="Historial"
          value={selectedId !== null && items.some((i) => i.idConsulta === selectedId) ? String(selectedId) : ''}
          options={[
            { value: '', label: 'Elige una búsqueda guardada…' },
            ...items.map((i) => ({ value: String(i.idConsulta), label: optionLabel(i, showPreset) })),
          ]}
          onChange={(v) => {
            const item = items.find((i) => String(i.idConsulta) === v);
            if (item) onSelect(item);
          }}
        />
      )}
      {allPresets && list.state !== 'unavailable' && (
        <label className="toggle-field">
          <input type="checkbox" checked={allPresets.checked} onChange={(e) => allPresets.onChange(e.target.checked)} />
          Ver todos los presets
        </label>
      )}
    </section>
  );
}
