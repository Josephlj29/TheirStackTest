import { Fragment, useEffect, useMemo, useState } from 'react';
import { fieldHelp, fieldLabel } from '../lib/fieldLabels';
import { DEFAULT_FIELDS, FIRST_FIELD, formatFieldValue, getByPath, normalizeSelection, readableValue, typeLabel } from '../lib/fields';
import type { Mode } from '../lib/filters';
import { loadResponseFields, type FieldSpec } from '../lib/openapi';
import { Sheet } from './Sheet';

export interface FieldsState {
  fields: FieldSpec[] | null;
  error: boolean;
  retry: () => void;
}

/** Loads (and caches, through openapi.ts) the list of fields a search can return. */
export function useResponseFields(mode: Mode): FieldsState {
  const [fields, setFields] = useState<FieldSpec[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setFields(null);
    setError(false);
    loadResponseFields(mode)
      .then((list) => live && setFields(list))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [mode, attempt]);

  return { fields, error, retry: () => setAttempt((a) => a + 1) };
}

interface Props {
  mode: Mode;
  state: FieldsState;
  selected: string[];
  /** First row of the current results, used for the "Ejemplo" column. */
  sampleRow: unknown | null;
  onChange: (next: string[]) => void;
  onClose: () => void;
}

const GROUP_TITLE: Record<FieldSpec['group'], string> = { Oferta: 'Datos de la oferta', Empresa: 'Datos de la empresa' };

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function ApiName({ path }: { path: string }) {
  const parts = path.split(/([_.])/);
  return (
    <div className="field-api">
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {(part === '_' || part === '.') && <wbr />}
        </Fragment>
      ))}
    </div>
  );
}

export function FieldsSheet({ mode, state, selected, sampleRow, onChange, onClose }: Props) {
  const { fields, error, retry } = state;
  const [query, setQuery] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const first = FIRST_FIELD[mode];
  const chosen = useMemo(() => new Set(selected), [selected]);

  const rows = useMemo(() => {
    if (!fields) return [];
    const q = plain(query.trim());
    return fields
      .map((f) => {
        const label = fieldLabel(mode, f.path);
        const help = fieldHelp(mode, f.path, f.description);
        return { f, label, help };
      })
      .filter(({ f, label, help }) => {
        if (onlySelected && !chosen.has(f.path)) return false;
        return !q || plain(label).includes(q) || plain(f.path).includes(q) || plain(help).includes(q);
      });
  }, [fields, query, onlySelected, chosen, mode]);

  const toggle = (path: string) => {
    if (path === first) return;
    onChange(normalizeSelection(mode, chosen.has(path) ? selected.filter((p) => p !== path) : [...selected, path]));
  };

  const groups: FieldSpec['group'][] = mode === 'jobs' ? ['Oferta', 'Empresa'] : ['Empresa'];
  const noun = mode === 'jobs' ? 'oferta' : 'empresa';

  return (
    <Sheet wide title="Campos disponibles" subtitle={fields ? `${fields.length} campos por ${noun}` : undefined} onClose={onClose}>
      <p className="params-note">
        Estos son todos los datos que puede traer cada resultado. Marca los que quieras ver como columnas en la tabla y que se incluyan al
        descargar el CSV.
      </p>

      {error ? (
        <section className="state error" role="alert">
          <h2>No se pudo cargar la lista de campos.</h2>
          <div className="actions">
            <button type="button" className="secondary" onClick={retry}>
              Reintentar
            </button>
          </div>
        </section>
      ) : !fields ? (
        <div className="params-loading" aria-busy="true" aria-label="Cargando campos">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton" style={{ height: 34 }} />
          ))}
        </div>
      ) : (
        <>
          <div className="params-toolbar">
            <div className="field">
              <label htmlFor="fields-search">Buscar campo</label>
              <input
                id="fields-search"
                className="param-input search"
                type="search"
                value={query}
                placeholder="Nombre, código o descripción"
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <label className="toggle-field">
              <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} />
              Solo los seleccionados
            </label>
            <button type="button" className="secondary" onClick={() => onChange(normalizeSelection(mode, DEFAULT_FIELDS[mode]))}>
              Seleccionar recomendados
            </button>
            <button type="button" className="secondary" onClick={() => onChange([first])}>
              Limpiar selección
            </button>
          </div>

          <p className="params-count" aria-live="polite">
            Mostrando {rows.length} de {fields.length} campos. {selected.length} {selected.length === 1 ? 'seleccionado' : 'seleccionados'}.
          </p>

          <div className="table-scroll params-scroll">
            <table className="fields-table">
              <caption className="sr-only">Campos que devuelve la búsqueda</caption>
              <thead>
                <tr>
                  {['Mostrar', 'Campo', 'Descripción', 'Tipo', 'Ejemplo'].map((h) => (
                    <th key={h}>
                      <span className="th">{h}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map((g) => {
                const inGroup = rows.filter(({ f }) => f.group === g);
                if (inGroup.length === 0) return null;
                return (
                  <tbody key={g}>
                    <tr className="group-row">
                      <th colSpan={5} scope="colgroup">
                        {GROUP_TITLE[g]}
                      </th>
                    </tr>
                    {inGroup.map(({ f, label, help }) => {
                      const locked = f.path === first;
                      const example = sampleRow ? formatFieldValue(readableValue(f.path, getByPath(sampleRow, f.path)), 60) : '—';
                      return (
                        <tr key={f.path}>
                          <td className="field-check">
                            <input
                              type="checkbox"
                              checked={chosen.has(f.path)}
                              disabled={locked}
                              aria-label={`Mostrar ${label}${locked ? ' (siempre visible)' : ''}`}
                              onChange={() => toggle(f.path)}
                            />
                          </td>
                          <td>
                            <div className="cell-title">{label}</div>
                            <ApiName path={f.path} />
                          </td>
                          <td>
                            <div className="param-desc">{help}</div>
                          </td>
                          <td className="param-type">{typeLabel(f.type)}</td>
                          <td>
                            <span className="field-example" title={example.length > 1 ? example : undefined}>
                              {example}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
              {rows.length === 0 && (
                <tbody>
                  <tr>
                    <td colSpan={5}>
                      <span className="cell-sub">Ningún campo coincide con la búsqueda.</span>
                    </td>
                  </tr>
                </tbody>
              )}
            </table>
          </div>
        </>
      )}
    </Sheet>
  );
}
