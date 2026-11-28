import { useMemo, useState, type ReactNode } from 'react';
import { formatFieldValue, getByPath } from '../lib/fields';
import { humanizeKey } from '../lib/humanize';
import { External } from './Icons';
import { JsonView } from './JsonView';
import { Table, type Column } from './ResultsTable';
import { Sheet } from './Sheet';

// Generic "Clasificación" of any JSON answer: lists of records become sortable tables,
// objects become fact grids, and nested objects or lists become numbered "Cuadros".

type Rec = Record<string, unknown>;
type Scalar = string | number | boolean | null | undefined;

const isRecord = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);
const isScalar = (v: unknown): v is Scalar => v === null || v === undefined || typeof v !== 'object';

const MAX_COLUMNS = 8;
const TITLE_KEYS = ['name', 'full_name', 'title', 'job_title', 'headline', 'linkedin_profile_url', 'profile_url', 'url', 'public_identifier'];
const PRIORITY_KEYS = ['name', 'full_name', 'title', 'job_title', 'headline', 'company', 'industry', 'location', 'country', 'city', 'email', 'website', 'linkedin_profile_url', 'profile_url', 'url'];
const HTTP_URL = /^https?:\/\/\S+$/i;

/** Number of rows a result holds: the length of its largest list, or 1 for a single record. */
export function countRecords(data: unknown): number {
  if (Array.isArray(data)) return data.length;
  if (!isRecord(data)) return data === null || data === undefined ? 0 : 1;
  const lists = Object.values(data).filter(Array.isArray) as unknown[][];
  return lists.length > 0 ? Math.max(...lists.map((l) => l.length)) : 1;
}

// ---------- Cells and values ----------

/** Numbers that are identifiers or years must not get thousands separators. */
function plainNumberKey(path: string): boolean {
  return /(year|(^|_)id$)/i.test(path.split('.').pop() ?? path);
}

function formatScalar(path: string, value: unknown, max?: number): string {
  return typeof value === 'number' && plainNumberKey(path) ? String(value) : formatFieldValue(value, max);
}

function ValueText({ path, value }: { path: string; value: Scalar }): ReactNode {
  if (typeof value === 'string' && HTTP_URL.test(value)) {
    return (
      <a href={value} target="_blank" rel="noreferrer noopener" title={value}>
        {value.length > 60 ? `${value.slice(0, 59)}…` : value}
        <External />
      </a>
    );
  }
  if (typeof value === 'string') return value;
  return formatScalar(path, value, 400);
}

function Fact({ path, label, value }: { path: string; label: string; value: Scalar }) {
  const empty = value === null || value === undefined || value === '';
  const long = typeof value === 'string' && value.length > 140;
  return (
    <div className={long ? 'fact wide' : 'fact'}>
      <dt>{label}</dt>
      <dd className={empty ? 'empty' : long ? 'long-text' : undefined}>{empty ? 'Sin dato' : <ValueText path={path} value={value} />}</dd>
    </div>
  );
}

function Tags({ items }: { items: unknown[] }) {
  return (
    <div className="tags">
      {items.map((t, i) => (
        <span className="tag" key={i}>
          {formatFieldValue(t, 120)}
        </span>
      ))}
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="sheet-section">
      <h3>
        <span className="num">Cuadro {n}.</span> {title}
      </h3>
      {children}
    </section>
  );
}

// ---------- Tables of records ----------

interface Row {
  i: number;
  record: Rec;
}

/** First scalar fields of the rows; when few, scalar fields of one nested object (e.g. `profile`) complete them. */
function columnPaths(rows: Rec[]): string[] {
  const sample = rows.slice(0, 25);
  const direct: string[] = [];
  const nested: string[] = [];
  for (const r of sample) {
    for (const [key, value] of Object.entries(r)) {
      if (isScalar(value)) {
        if (!direct.includes(key)) direct.push(key);
      } else if (isRecord(value)) {
        for (const [child, inner] of Object.entries(value)) {
          const path = `${key}.${child}`;
          if (isScalar(inner) && !nested.includes(path)) nested.push(path);
        }
      }
    }
  }
  const rank = (path: string) => {
    const last = path.split('.').pop() ?? path;
    const at = PRIORITY_KEYS.indexOf(last);
    return at === -1 ? PRIORITY_KEYS.length : at;
  };
  const byPriority = (list: string[]) => list.map((p, idx) => ({ p, idx })).sort((a, b) => rank(a.p) - rank(b.p) || a.idx - b.idx).map((x) => x.p);
  return [...byPriority(direct), ...byPriority(nested)].slice(0, MAX_COLUMNS);
}

function sortable(v: unknown): string | number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return null;
}

function recordTitle(record: Rec, index: number): string {
  for (const scope of [record, isRecord(record.profile) ? record.profile : null]) {
    if (!scope) continue;
    for (const key of TITLE_KEYS) {
      const v = scope[key];
      if (typeof v === 'string' && v.trim() !== '') return v;
    }
  }
  return `Registro ${index + 1}`;
}

function RecordsTable({ rows, caption, onOpen }: { rows: Rec[]; caption: string; onOpen: (row: Row) => void }) {
  const wrapped = useMemo<Row[]>(() => rows.map((record, i) => ({ i, record })), [rows]);
  const columns = useMemo<Column<Row>[]>(
    () =>
      columnPaths(rows).map((path) => ({
        id: path,
        label: humanizeKey(path),
        numeric: rows.some((r) => typeof getByPath(r, path) === 'number'),
        sortValue: (row) => sortable(getByPath(row.record, path)),
        render: (row) => <span className="cell-field">{formatScalar(path, getByPath(row.record, path))}</span>,
      })),
    [rows],
  );
  if (columns.length === 0) return <p className="cell-sub">Los registros no traen campos simples para mostrar en tabla. Abre cada fila para ver su contenido.</p>;
  return (
    <div className="panel table-panel">
      <Table rows={wrapped} columns={columns} rowKey={(r) => r.i} onOpen={onOpen} caption={caption} />
    </div>
  );
}

// ---------- Objects ----------

/** Sections a nested value renders below its own: objects expand into their nested entries, lists render none. */
function innerSections(value: unknown): number {
  if (!isRecord(value)) return 0;
  return Object.values(value).reduce<number>((sum, v) => (isScalar(v) ? sum : sum + 1 + innerSections(v)), 0);
}

function ListBody({ items, caption, onOpen }: { items: unknown[]; caption: string; onOpen: (row: Row) => void }) {
  if (items.length === 0) return <p className="cell-sub">Sin dato</p>;
  if (items.every(isRecord)) return <RecordsTable rows={items as Rec[]} caption={caption} onOpen={onOpen} />;
  if (items.every(isScalar)) return <Tags items={items} />;
  return <JsonView value={items} short label={caption} filename="lista.json" />;
}

/** `start` is the number of the first section this block renders; numbers follow the final document order. */
function ObjectBlock({ obj, start, onOpen }: { obj: Rec; start: number; onOpen: (row: Row) => void }) {
  const entries = Object.entries(obj);
  const scalars = entries.filter(([, v]) => isScalar(v));
  const nested = entries.filter(([, v]) => !isScalar(v));
  let next = start;
  return (
    <>
      {scalars.length > 0 && (
        <dl className="facts">
          {scalars.map(([key, value]) => (
            <Fact key={key} path={key} label={humanizeKey(key)} value={value as Scalar} />
          ))}
        </dl>
      )}
      {nested.map(([key, value]) => {
        const n = next;
        next += 1 + innerSections(value);
        if (Array.isArray(value)) {
          return (
            <Section key={key} n={n} title={`${humanizeKey(key)} (${value.length})`}>
              <ListBody items={value} caption={humanizeKey(key)} onOpen={onOpen} />
            </Section>
          );
        }
        return (
          <Section key={key} n={n} title={humanizeKey(key)}>
            <ObjectBlock obj={value as Rec} start={n + 1} onOpen={onOpen} />
          </Section>
        );
      })}
    </>
  );
}

function Body({ data, onOpen }: { data: unknown; onOpen: (row: Row) => void }) {
  if (Array.isArray(data)) {
    return (
      <Section n={1} title={`Registros encontrados (${data.length})`}>
        <ListBody items={data} caption="Registros encontrados" onOpen={onOpen} />
      </Section>
    );
  }
  if (isRecord(data)) {
    if (Object.keys(data).length === 0) return <p className="cell-sub">La consulta no devolvió datos.</p>;
    return <ObjectBlock obj={data} start={1} onOpen={onOpen} />;
  }
  return (
    <dl className="facts">
      <Fact path="valor" label="Valor" value={data as Scalar} />
    </dl>
  );
}

// ---------- Public component ----------

const DETAIL_TABS = [
  { id: 'ficha', label: 'Clasificación' },
  { id: 'json', label: 'JSON del registro' },
];

function RecordSheet({ row, onClose }: { row: Row; onClose: () => void }) {
  const [tab, setTab] = useState('ficha');
  const [child, setChild] = useState<Row | null>(null);
  return (
    <Sheet title={recordTitle(row.record, row.i)} subtitle={`Registro ${row.i + 1}`} tabs={DETAIL_TABS} activeTab={tab} onTab={setTab} onClose={onClose}>
      {tab === 'ficha' ? (
        <ObjectBlock obj={row.record} start={1} onOpen={setChild} />
      ) : (
        <JsonView value={row.record} filename={`registro-${row.i + 1}.json`} label="JSON del registro" />
      )}
      {child && <RecordSheet row={child} onClose={() => setChild(null)} />}
    </Sheet>
  );
}

/** Generic classified view of one provider answer. */
export function GenericResult({ data }: { data: unknown }) {
  const [open, setOpen] = useState<Row | null>(null);
  return (
    <div className="generic-result">
      <Body data={data} onOpen={setOpen} />
      {open && <RecordSheet row={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
