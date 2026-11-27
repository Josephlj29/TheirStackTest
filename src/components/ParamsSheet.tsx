import { useEffect, useMemo, useState } from 'react';
import type { Mode } from '../lib/filters';
import { loadRequestParams, type ParamSpec } from '../lib/openapi';
import { Sheet } from './Sheet';

interface Props {
  mode: Mode;
  endpoint: string;
  /** The body that will actually be sent: combos merged with manual values. */
  body: Record<string, unknown>;
  overrides: Record<string, unknown>;
  onOverride: (name: string, value: unknown | undefined) => void;
  onClearOverrides: () => void;
  onClose: () => void;
}

const JOBS_REQUIRED = [
  'posted_at_max_age_days',
  'posted_at_gte',
  'posted_at_lte',
  'job_id_or',
  'company_domain_or',
  'company_linkedin_url_or',
  'company_name_or',
  'company_name_case_insensitive_or',
  'company_name_partial_match_or',
];

/** Which combo (UI label) controls each API parameter. */
const COMBO_OF: Record<Mode, Record<string, string>> = {
  jobs: {
    posted_at_max_age_days: 'Publicadas en',
    job_country_code_or: 'País',
    job_title_or: 'Área del puesto',
    job_description_pattern_or: 'Habilidad',
    job_seniority_or: 'Seniority',
    workplace_types_or: 'Modalidad',
    employment_statuses_or: 'Tipo de empleo',
    min_salary_usd: 'Salario mínimo',
    min_employee_count: 'Tamaño de empresa',
    max_employee_count: 'Tamaño de empresa',
    company_type: 'Tipo de empresa',
    order_by: 'Ordenar por',
    limit: 'Resultados',
    page: 'Paginación',
    include_total_results: 'Conteo total',
    url_domain_or: 'Plataforma',
    url_domain_not: 'Plataforma',
  },
  companies: {
    company_country_code_or: 'País de la empresa',
    min_employee_count: 'Tamaño',
    max_employee_count: 'Tamaño',
    funding_stage_or: 'Financiamiento',
    company_type: 'Tipo de empresa',
    job_filters: 'Contratando en, Ofertas de los, Habilidad, Seniority, Modalidad, Plataforma',
    min_num_jobs_found: '(automático)',
    order_by: 'Ordenar por',
    limit: 'Resultados',
    page: 'Paginación',
    include_total_results: 'Conteo total',
  },
};

const MAX_ENUM_TAGS = 14;

function compactJson(v: unknown): string {
  return JSON.stringify(v) ?? '—';
}

/** Text shown in the editor for an existing manual value. */
function toDraft(spec: ParamSpec, value: unknown): string {
  if (value === undefined) return '';
  if (Array.isArray(value) && (spec.kind === 'array' || spec.kind === 'array-enum')) return value.join(', ');
  if (spec.kind === 'json') return compactJson(value);
  return String(value);
}

type Parsed = { ok: true; value: unknown } | { ok: false; error: string };

/** Turns what the user typed into the value sent to the API. Empty text means "no manual value". */
function parseDraft(spec: ParamSpec, text: string): Parsed {
  const t = text.trim();
  if (t === '') return { ok: true, value: undefined };
  switch (spec.kind) {
    case 'boolean':
      return { ok: true, value: t === 'true' };
    case 'enum':
      return spec.enumValues?.includes(t) ? { ok: true, value: t } : { ok: false, error: 'Valor no permitido.' };
    case 'number': {
      const n = Number(t);
      if (!Number.isFinite(n)) return { ok: false, error: 'Escribe un número.' };
      if (spec.type === 'integer' && !Number.isInteger(n)) return { ok: false, error: 'Debe ser un entero.' };
      return { ok: true, value: n };
    }
    case 'string':
      return { ok: true, value: t };
    case 'array':
    case 'array-enum': {
      const parts = t
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      if (spec.kind === 'array-enum') {
        const bad = parts.find((p) => !spec.enumValues?.includes(p));
        if (bad) return { ok: false, error: `Valor no permitido: ${bad}` };
        return { ok: true, value: parts };
      }
      if (spec.itemType === 'integer' || spec.itemType === 'number') {
        const nums = parts.map(Number);
        if (nums.some((n) => !Number.isFinite(n) || (spec.itemType === 'integer' && !Number.isInteger(n)))) {
          return { ok: false, error: 'Todos los valores deben ser números.' };
        }
        return { ok: true, value: nums };
      }
      return { ok: true, value: parts };
    }
    case 'json':
      try {
        return { ok: true, value: JSON.parse(t) };
      } catch {
        return { ok: false, error: 'JSON no válido.' };
      }
  }
}

function placeholderFor(spec: ParamSpec): string {
  if (spec.kind === 'array' || spec.kind === 'array-enum') return 'valor1, valor2';
  if (spec.kind === 'json') return 'JSON';
  return '';
}

function Editor({ spec, override, onCommit }: { spec: ParamSpec; override: unknown; onCommit: (v: unknown) => void }) {
  const [draft, setDraft] = useState(() => toDraft(spec, override));
  const [error, setError] = useState<string | null>(null);

  // Re-sync when the manual value changes from outside (Quitar, Quitar valores manuales).
  useEffect(() => {
    setDraft(toDraft(spec, override));
    setError(null);
  }, [spec, override]);

  const label = `Valor manual de ${spec.name}`;

  const commit = (text: string) => {
    const parsed = parseDraft(spec, text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    onCommit(parsed.value);
  };

  if (spec.kind === 'boolean' || spec.kind === 'enum') {
    const options = spec.kind === 'boolean' ? ['true', 'false'] : spec.enumValues ?? [];
    return (
      <select
        className="param-input"
        aria-label={label}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          commit(e.target.value);
        }}
      >
        <option value="">—</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }

  return (
    <>
      <input
        className="param-input"
        type={spec.kind === 'number' ? 'number' : 'text'}
        step={spec.kind === 'number' && spec.type === 'number' ? 'any' : undefined}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        value={draft}
        placeholder={placeholderFor(spec)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commit(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit(draft);
        }}
      />
      {error && (
        <div className="param-error" role="alert">
          {error}
        </div>
      )}
    </>
  );
}

function AllowedValues({ spec }: { spec: ParamSpec }) {
  if (spec.enumValues?.length) {
    const shown = spec.enumValues.slice(0, MAX_ENUM_TAGS);
    const rest = spec.enumValues.length - shown.length;
    return (
      <div className="tags" title={spec.enumValues.join(', ')}>
        {shown.map((v) => (
          <span className="tag" key={v}>
            {v}
          </span>
        ))}
        {rest > 0 && <span className="cell-sub">+{rest} más</span>}
      </div>
    );
  }
  const d = spec.defaultValue;
  const hasDefault = d !== undefined && d !== null && !(Array.isArray(d) && d.length === 0);
  return hasDefault ? <span className="cell-sub">Por defecto: {compactJson(d)}</span> : <span className="cell-sub">—</span>;
}

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return <span className="cell-sub">—</span>;
  const long = text.length > 150;
  return (
    <div>
      <div className={`param-desc${open ? '' : ' clamp'}`} title={long && !open ? text : undefined}>
        {text}
      </div>
      {long && (
        <button type="button" className="row-action" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'ver menos' : 'ver más'}
        </button>
      )}
    </div>
  );
}

export function ParamsSheet({ mode, endpoint, body, overrides, onOverride, onClearOverrides, onClose }: Props) {
  const [specs, setSpecs] = useState<ParamSpec[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [onlySent, setOnlySent] = useState(false);
  const [hideDeprecated, setHideDeprecated] = useState(true);

  useEffect(() => {
    let live = true;
    setSpecs(null);
    setError(null);
    loadRequestParams(endpoint)
      .then((p) => live && setSpecs(p))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'Error desconocido.'));
    return () => {
      live = false;
    };
  }, [endpoint, attempt]);

  const combos = COMBO_OF[mode];
  const overrideCount = Object.keys(overrides).length;

  const visible = useMemo(() => {
    if (!specs) return [];
    const q = query.trim().toLowerCase();
    return specs.filter((s) => {
      const isSent = body[s.name] !== undefined;
      // A deprecated parameter that is being sent (order_by, for one) stays visible.
      if (hideDeprecated && s.deprecated && !isSent && !(s.name in overrides)) return false;
      if (onlySent && !isSent) return false;
      return !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q);
    });
  }, [specs, query, onlySent, hideDeprecated, body, overrides]);

  return (
    <Sheet wide title="Parámetros de búsqueda" subtitle={`POST ${endpoint}${specs ? ` · ${specs.length} parámetros` : ''}`} onClose={onClose}>
      <p className="params-note">
        Los valores de «En esta solicitud» salen de los combos. Un valor que escribas aquí se envía tal cual y tiene prioridad sobre el combo
        (aparece como «Manual»).
      </p>
      {mode === 'jobs' && (
        <p className="params-note">
          La búsqueda de ofertas exige al menos uno de:{' '}
          {JOBS_REQUIRED.map((n, i) => (
            <span key={n}>
              {i > 0 && ', '}
              <code>{n}</code>
            </span>
          ))}
          .
        </p>
      )}

      <div className="params-toolbar">
        <div className="field">
          <label htmlFor="params-search">Buscar parámetro</label>
          <input
            id="params-search"
            className="param-input search"
            type="search"
            value={query}
            placeholder="Nombre o descripción"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <label className="toggle-field">
          <input type="checkbox" checked={onlySent} onChange={(e) => setOnlySent(e.target.checked)} />
          Solo los que se envían
        </label>
        <label className="toggle-field">
          <input type="checkbox" checked={hideDeprecated} onChange={(e) => setHideDeprecated(e.target.checked)} />
          Ocultar obsoletos
        </label>
        <button type="button" className="secondary" disabled={overrideCount === 0} onClick={onClearOverrides}>
          Quitar valores manuales
        </button>
      </div>

      {error ? (
        <section className="state error" role="alert">
          <h2>No se pudo cargar la lista de parámetros</h2>
          <p>Intenta de nuevo en unos segundos.</p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setAttempt((a) => a + 1)}>
              Reintentar
            </button>
          </div>
        </section>
      ) : !specs ? (
        <div className="params-loading" aria-busy="true" aria-label="Cargando parámetros">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton" style={{ height: 34 }} />
          ))}
        </div>
      ) : (
        <>
          <p className="params-count" aria-live="polite">
            Mostrando {visible.length} de {specs.length} parámetros.
          </p>
          <div className="table-scroll params-scroll">
            <table className="params-table">
              <caption className="sr-only">Parámetros que acepta {endpoint}</caption>
              <thead>
                <tr>
                  {['Parámetro', 'Tipo', 'Valores permitidos', 'Descripción', 'Combo', 'En esta solicitud', 'Editar'].map((h) => (
                    <th key={h}>
                      <span className="th">{h}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((s) => {
                  const manual = s.name in overrides;
                  const value = body[s.name];
                  return (
                    <tr key={s.name}>
                      <td>
                        <div className="param-name">
                          {s.name.split('_').map((part, i, all) => (
                            <span key={i}>
                              {part}
                              {i < all.length - 1 && (
                                <>
                                  _<wbr />
                                </>
                              )}
                            </span>
                          ))}
                        </div>
                        {(s.deprecated || manual) && (
                          <div className="tags param-flags">
                            {s.deprecated && <span className="tag">Obsoleto</span>}
                            {manual && <span className="tag manual">Manual</span>}
                          </div>
                        )}
                      </td>
                      <td className="param-type">{s.type}</td>
                      <td>
                        <AllowedValues spec={s} />
                      </td>
                      <td>
                        <Description text={s.description} />
                      </td>
                      <td>{combos[s.name] ?? '—'}</td>
                      <td>
                        {value === undefined ? (
                          <span className="cell-sub">—</span>
                        ) : (
                          <code className="param-value" title={compactJson(value)}>
                            {compactJson(value)}
                          </code>
                        )}
                      </td>
                      <td className="param-edit">
                        <Editor spec={s} override={overrides[s.name]} onCommit={(v) => onOverride(s.name, v)} />
                        {manual && (
                          <button type="button" className="row-action" onClick={() => onOverride(s.name, undefined)}>
                            Quitar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <span className="cell-sub">Ningún parámetro coincide con los filtros.</span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Sheet>
  );
}
