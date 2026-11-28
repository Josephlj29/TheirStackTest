import { useMemo, useState } from 'react';
import type { Company, Job } from '../api/theirstack';
import {
  WORKPLACE_LABEL,
  countryLabel,
  hiringMagnitude,
  platformLabel,
  relativeDays,
  salaryRange,
  seniorityLabel,
  sourceDomain,
  workplaceOf,
} from '../lib/classify';
import { fieldLabel } from '../lib/fieldLabels';
import { formatFieldValue, getByPath, readableValue } from '../lib/fields';
import type { Mode } from '../lib/filters';
import { ChevronDown } from './Icons';

type Dir = 'ascending' | 'descending';

export interface Column<T> {
  id: string;
  label: string;
  numeric?: boolean;
  sortValue?: (row: T) => string | number | null | undefined;
  render: (row: T) => React.ReactNode;
}

function useSorted<T>(rows: T[], columns: Column<T>[]) {
  const [sort, setSort] = useState<{ id: string; dir: Dir } | null>(null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.id === sort.id);
    if (!col?.sortValue) return rows;
    const get = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'es');
      return sort.dir === 'ascending' ? cmp : -cmp;
    });
  }, [rows, columns, sort]);

  const toggle = (id: string) =>
    setSort((s) => (s?.id === id ? { id, dir: s.dir === 'ascending' ? 'descending' : 'ascending' } : { id, dir: 'descending' }));

  return { sorted, sort, toggle };
}

export function Table<T>({
  rows,
  columns,
  rowKey,
  onOpen,
  caption,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  onOpen: (row: T) => void;
  caption: string;
}) {
  const { sorted, sort, toggle } = useSorted(rows, columns);
  return (
    <div className="table-scroll">
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.id} className={c.numeric ? 'num' : undefined} aria-sort={sort?.id === c.id ? sort.dir : undefined}>
                {c.sortValue ? (
                  <button type="button" onClick={() => toggle(c.id)}>
                    {c.label}
                    {sort?.id === c.id && (
                      <ChevronDown size={12} style={{ rotate: sort.dir === 'ascending' ? '180deg' : '0deg' }} />
                    )}
                  </button>
                ) : (
                  <span className="th">{c.label}</span>
                )}
              </th>
            ))}
            <th>
              <span className="th">
                <span className="sr-only">Acciones</span>
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr
              key={rowKey(row)}
              tabIndex={0}
              onClick={() => onOpen(row)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpen(row);
                }
              }}
            >
              {columns.map((c) => (
                <td key={c.id} className={c.numeric ? 'num' : undefined}>
                  {c.render(row)}
                </td>
              ))}
              <td>
                <button
                  type="button"
                  className="row-action"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(row);
                  }}
                >
                  Ver ficha
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Magnitude({ jobs }: { jobs?: number | null }) {
  const m = hiringMagnitude(jobs);
  const words = ['', 'baja', 'media', 'alta', 'muy alta'];
  return (
    <span className="magnitude" data-m={m} title={`Contratación ${words[m]}: ${jobs ?? 0} ofertas en 30 días`}>
      <i />
      <span className="sr-only">Contratación {words[m]}</span>
    </span>
  );
}

const SQUARE = (m: 1 | 2 | 3 | 4) => (
  <span className="magnitude" data-m={m} aria-hidden="true">
    <i />
  </span>
);

/** Visible key for the hiring-volume squares, so the encoding never depends on a tooltip. */
export function MagnitudeKey() {
  return (
    <p className="magnitude-key">
      <span>Ofertas de la empresa en 30 días:</span>
      <span>{SQUARE(1)} menos de 5</span>
      <span>{SQUARE(2)} 5 a 24</span>
      <span>{SQUARE(3)} 25 a 99</span>
      <span>{SQUARE(4)} 100 o más</span>
    </p>
  );
}

const JOB_HAND: Column<Job>[] = [
  {
    id: 'title',
    label: 'Puesto',
    sortValue: (j) => j.job_title,
    render: (j) => (
      <>
        <div className="cell-title">{j.job_title}</div>
        {j.normalized_title && j.normalized_title.toLowerCase() !== j.job_title.toLowerCase() && (
          <div className="cell-sub">{j.normalized_title}</div>
        )}
      </>
    ),
  },
  {
    id: 'company',
    label: 'Empresa',
    sortValue: (j) => j.company,
    render: (j) => (
      <span className="company-cell">
        <Magnitude jobs={j.company_object?.num_jobs_last_30_days} />
        {j.company}
      </span>
    ),
  },
  {
    id: 'seniority',
    label: 'Seniority',
    sortValue: (j) => j.seniority,
    render: (j) => seniorityLabel(j.seniority),
  },
  {
    id: 'workplace',
    label: 'Modalidad',
    sortValue: (j) => workplaceOf(j),
    render: (j) => {
      const w = workplaceOf(j);
      return w ? WORKPLACE_LABEL[w] : '—';
    },
  },
  {
    id: 'location',
    label: 'Ubicación',
    sortValue: (j) => j.short_location ?? j.location,
    render: (j) => j.short_location ?? j.location ?? countryLabel(j.country_code),
  },
  {
    id: 'origin',
    label: 'Origen',
    sortValue: (j) => platformLabel(sourceDomain(j)),
    render: (j) => platformLabel(sourceDomain(j)) ?? '—',
  },
  {
    id: 'posted',
    label: 'Publicada',
    sortValue: (j) => new Date(j.date_posted).getTime(),
    render: (j) => relativeDays(j.date_posted),
  },
  {
    id: 'salary',
    label: 'Salario USD/año',
    numeric: true,
    sortValue: (j) => j.avg_annual_salary_usd ?? j.min_annual_salary_usd ?? null,
    render: (j) => salaryRange(j) ?? '—',
  },
];

const COMPANY_HAND: Column<Company>[] = [
  {
    id: 'name',
    label: 'Empresa',
    sortValue: (c) => c.name,
    render: (c) => (
      <>
        <div className="cell-title">{c.name}</div>
        {c.domain && <div className="cell-sub">{c.domain}</div>}
      </>
    ),
  },
  {
    id: 'industry',
    label: 'Industria',
    sortValue: (c) => c.industry,
    render: (c) => c.industry ?? '—',
  },
  {
    id: 'country',
    label: 'País',
    sortValue: (c) => c.country_code,
    render: (c) => countryLabel(c.country_code),
  },
  {
    id: 'size',
    label: 'Empleados',
    numeric: true,
    sortValue: (c) => c.employee_count,
    render: (c) => c.employee_count?.toLocaleString('es-PE') ?? c.employee_count_range ?? '—',
  },
  {
    id: 'found',
    label: 'Ofertas que coinciden',
    numeric: true,
    sortValue: (c) => c.num_jobs_found,
    render: (c) => c.num_jobs_found ?? '—',
  },
  {
    id: 'last30',
    label: 'Ofertas 30 días',
    numeric: true,
    sortValue: (c) => c.num_jobs_last_30_days,
    render: (c) => (
      <span className="company-cell" style={{ justifyContent: 'flex-end' }}>
        <Magnitude jobs={c.num_jobs_last_30_days} />
        {c.num_jobs_last_30_days ?? 0}
      </span>
    ),
  },
];

/** Which hand-made column renders each API field; fields not listed get a generic column. */
const JOB_FIELD_COLUMN: Record<string, string> = {
  job_title: 'title',
  company: 'company',
  seniority: 'seniority',
  remote: 'workplace',
  hybrid: 'workplace',
  short_location: 'location',
  source_url: 'origin',
  date_posted: 'posted',
  min_annual_salary_usd: 'salary',
  max_annual_salary_usd: 'salary',
};

const COMPANY_FIELD_COLUMN: Record<string, string> = {
  name: 'name',
  industry: 'industry',
  country_code: 'country',
  employee_count: 'size',
  num_jobs_found: 'found',
  num_jobs_last_30_days: 'last30',
};

function sortableValue(v: unknown): string | number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (Array.isArray(v)) return v.length ? formatFieldValue(v, 400) : null;
  return null;
}

function genericColumn<T>(mode: Mode, path: string, rows: T[]): Column<T> {
  return {
    id: path,
    label: fieldLabel(mode, path),
    numeric: rows.some((r) => typeof getByPath(r, path) === 'number'),
    sortValue: (r) => sortableValue(getByPath(r, path)),
    render: (r) => <span className="cell-field">{formatFieldValue(readableValue(path, getByPath(r, path)))}</span>,
  };
}

/** Title/name column first, then the selected fields in order; derived columns appear once. */
function buildColumns<T>(mode: Mode, rows: T[], selected: string[], hand: Column<T>[], fieldColumn: Record<string, string>): Column<T>[] {
  const byId = new Map(hand.map((c) => [c.id, c]));
  const out: Column<T>[] = [hand[0]];
  const seen = new Set([hand[0].id]);
  for (const path of selected) {
    const handId = fieldColumn[path];
    if (handId) {
      const col = byId.get(handId);
      if (col && !seen.has(col.id)) {
        seen.add(col.id);
        out.push(col);
      }
    } else if (!seen.has(path)) {
      seen.add(path);
      out.push(genericColumn(mode, path, rows));
    }
  }
  return out;
}

export function JobsTable({ jobs, selected, onOpen }: { jobs: Job[]; selected: string[]; onOpen: (j: Job) => void }) {
  const columns = useMemo(() => buildColumns('jobs', jobs, selected, JOB_HAND, JOB_FIELD_COLUMN), [jobs, selected]);
  return <Table rows={jobs} columns={columns} rowKey={(j) => j.id} onOpen={onOpen} caption="Ofertas encontradas" />;
}

export function CompaniesTable({
  companies,
  selected,
  onOpen,
}: {
  companies: Company[];
  selected: string[];
  onOpen: (c: Company) => void;
}) {
  const columns = useMemo(() => buildColumns('companies', companies, selected, COMPANY_HAND, COMPANY_FIELD_COLUMN), [companies, selected]);
  return <Table rows={companies} columns={columns} rowKey={(c) => c.id ?? c.name} onOpen={onOpen} caption="Empresas encontradas" />;
}
