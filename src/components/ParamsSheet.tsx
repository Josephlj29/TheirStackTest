import { useEffect, useMemo, useState } from 'react';
import { humanizeParam } from '../lib/humanize';
import type { Mode } from '../lib/filters';
import { loadRequestParams, type ParamSpec } from '../lib/openapi';
import { PARAM_GROUPS, SENT_GROUP_ID, friendlyType, groupOfParam, isDateParam, paramDescriptionEs, valueLabel } from '../lib/paramInfo';
import { ChevronDown } from './Icons';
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
    min_num_jobs_found: 'Automático',
    order_by: 'Ordenar por',
    limit: 'Resultados',
    page: 'Paginación',
    include_total_results: 'Conteo total',
  },
};

const MAX_TAGS = 14;
const MAX_VALUE_CHIPS = 8;
const OPEN_BY_DEFAULT = new Set([SENT_GROUP_ID, 'fechas', 'ubicacion']);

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
  if (isDateParam(spec.name)) return 'AAAA-MM-DD';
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
    const options = spec.kind === 'boolean' ? ['true', 'false'] : (spec.enumValues ?? []);
    const text = (o: string) => (spec.kind === 'boolean' ? (o === 'true' ? 'Sí' : 'No') : valueLabel(spec.name, o));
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
        <option value="">Sin valor manual</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {text(o)}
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

/** Values the parameter accepts, as chips with their Spanish names where we know them. */
function AllowedValues({ spec }: { spec: ParamSpec }) {
  if (!spec.enumValues?.length) return null;
  const shown = spec.enumValues.slice(0, MAX_TAGS);
  const rest = spec.enumValues.length - shown.length;
  return (
    <div className="param-line">
      <span className="param-line-label">Valores permitidos</span>
      <div className="tags">
        {shown.map((v) => (
          <span className="tag" key={v} title={v}>
            {valueLabel(spec.name, v)}
          </span>
        ))}
        {rest > 0 && <span className="cell-sub">+{rest} más</span>}
      </div>
    </div>
  );
}

/** The value being sent, as compact chips (a list) or one chip (a scalar); objects stay as short JSON. */
function CurrentValue({ name, value }: { name: string; value: unknown }) {
  if (value === undefined) return null;
  const items = Array.isArray(value) ? value : [value];
  const scalars = items.every((v) => v === null || typeof v !== 'object');
  return (
    <div className="param-line">
      <span className="param-line-label">Valor actual</span>
      {scalars ? (
        <div className="tags">
          {items.slice(0, MAX_VALUE_CHIPS).map((v, i) => (
            <span className="tag strong" key={`${String(v)}-${i}`} title={String(v)}>
              {typeof v === 'boolean' ? (v ? 'Sí' : 'No') : valueLabel(name, String(v))}
            </span>
          ))}
          {items.length > MAX_VALUE_CHIPS && <span className="cell-sub">+{items.length - MAX_VALUE_CHIPS} más</span>}
        </div>
      ) : (
        <code className="param-value" title={compactJson(value)}>
          {compactJson(value)}
        </code>
      )}
    </div>
  );
}

function OriginalDescription({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 150;
  return (
    <div className="param-original">
      <span className={open ? '' : 'clamp'} title={long && !open ? text : undefined}>
        Descripción original: {text}
      </span>
      {long && (
        <button type="button" className="row-action" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'ver menos' : 'ver más'}
        </button>
      )}
    </div>
  );
}

interface Entry {
  spec: ParamSpec;
  label: string;
  descriptionEs: string | undefined;
  group: string;
  sent: boolean;
  manual: boolean;
}

interface CardProps {
  entry: Entry;
  combo: string | undefined;
  /** The value that will be sent for this parameter (combo or manual). */
  value: unknown;
  override: unknown;
  onOverride: (v: unknown) => void;
}

function ParamCard({ entry, combo, value, override, onOverride }: CardProps) {
  const { spec, label, descriptionEs, manual } = entry;
  return (
    <li className="param-card">
      <div className="param-head">
        <strong className="param-title">{label}</strong>
        <code className="param-code">{spec.name}</code>
        <span className="param-kind">{friendlyType(spec)}</span>
      </div>
      {(manual || combo || spec.deprecated) && (
        <div className="tags param-flags">
          {manual && <span className="tag manual">Manual</span>}
          {!manual && combo && <span className="tag">{combo === 'Automático' ? 'Automático' : `Combo: ${combo}`}</span>}
          {spec.deprecated && <span className="tag">Obsoleto</span>}
        </div>
      )}
      {descriptionEs ? <p className="param-desc-es">{descriptionEs}</p> : spec.description ? <OriginalDescription text={spec.description} /> : null}
      <AllowedValues spec={spec} />
      <CurrentValue name={spec.name} value={value} />
      <div className="param-editor">
        <Editor spec={spec} override={override} onCommit={onOverride} />
        {manual && (
          <button type="button" className="row-action" onClick={() => onOverride(undefined)}>
            Quitar
          </button>
        )}
      </div>
    </li>
  );
}

export function ParamsSheet({ mode, endpoint, body, overrides, onOverride, onClearOverrides, onClose }: Props) {
  const [specs, setSpecs] = useState<ParamSpec[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [onlySent, setOnlySent] = useState(false);
  const [hideDeprecated, setHideDeprecated] = useState(true);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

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
  const q = query.trim().toLowerCase();

  const entries = useMemo<Entry[]>(
    () =>
      (specs ?? []).map((spec) => ({
        spec,
        label: humanizeParam(spec.name),
        descriptionEs: paramDescriptionEs(spec.name),
        group: groupOfParam(spec.name),
        sent: body[spec.name] !== undefined,
        manual: spec.name in overrides,
      })),
    [specs, body, overrides],
  );

  const visible = useMemo(
    () =>
      entries.filter((e) => {
        // A deprecated parameter that is being sent (order_by, for one) stays visible.
        if (hideDeprecated && e.spec.deprecated && !e.sent && !e.manual) return false;
        if (onlySent && !e.sent) return false;
        return !q || [e.spec.name, e.label, e.descriptionEs ?? '', e.spec.description].some((text) => text.toLowerCase().includes(q));
      }),
    [entries, q, onlySent, hideDeprecated],
  );

  const sections = PARAM_GROUPS.map((g) => ({
    ...g,
    items: visible.filter((e) => (g.id === SENT_GROUP_ID ? e.sent : !e.sent && e.group === g.id)),
  })).filter((g) => g.items.length > 0);

  const inUse = entries.filter((e) => e.sent).length;

  return (
    <Sheet wide title="Parámetros de búsqueda" subtitle={`POST ${endpoint}`} onClose={onClose}>
      <p className="params-note">
        Los parámetros de «En esta solicitud» salen de los combos. Un valor que escribas aquí tiene prioridad y se envía tal cual («Manual»).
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
            {specs.length} parámetros · {inUse} en uso · {overrideCount} {overrideCount === 1 ? 'manual' : 'manuales'}
            {visible.length !== specs.length && ` · mostrando ${visible.length}`}
          </p>

          <div className="param-groups">
            {sections.map((g) => (
              <details
                key={g.id}
                className="param-group"
                open={q ? true : (openGroups[g.id] ?? OPEN_BY_DEFAULT.has(g.id))}
                onToggle={(e) => {
                  if (q) return;
                  const isOpen = e.currentTarget.open;
                  setOpenGroups((all) => (all[g.id] === isOpen ? all : { ...all, [g.id]: isOpen }));
                }}
              >
                <summary>
                  <ChevronDown className="group-chevron" />
                  <span className="group-name">{g.label}</span>
                  <span className="group-count">{g.items.length}</span>
                </summary>
                <ul className="param-list">
                  {g.items.map((e) => (
                    <ParamCard
                      key={e.spec.name}
                      entry={e}
                      combo={combos[e.spec.name]}
                      value={body[e.spec.name]}
                      override={overrides[e.spec.name]}
                      onOverride={(v) => onOverride(e.spec.name, v)}
                    />
                  ))}
                </ul>
              </details>
            ))}
            {sections.length === 0 && <p className="params-empty">Ningún parámetro coincide con los filtros.</p>}
          </div>
        </>
      )}
    </Sheet>
  );
}
