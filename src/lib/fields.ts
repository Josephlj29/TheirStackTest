// Column selection, value formatting and CSV export for the "Campos disponibles" feature.

import { formatDate } from './classify';
import { fieldLabel } from './fieldLabels';
import type { Mode } from './filters';
import { EMPLOYMENT, FUNDING_STAGES, SENIORITY, type Option } from './options';

/** Fields the tables showed before the selection existed. The first one is always shown. */
export const DEFAULT_FIELDS: Record<Mode, string[]> = {
  jobs: ['job_title', 'company', 'seniority', 'remote', 'short_location', 'source_url', 'date_posted', 'min_annual_salary_usd'],
  companies: ['name', 'industry', 'country_code', 'employee_count', 'num_jobs_found', 'num_jobs_last_30_days'],
};

/** The title/name column cannot be removed: it identifies each row. */
export const FIRST_FIELD: Record<Mode, string> = { jobs: 'job_title', companies: 'name' };

export function normalizeSelection(mode: Mode, list: string[]): string[] {
  const first = FIRST_FIELD[mode];
  const unique = [...new Set(list)].filter((p) => p !== first);
  return [first, ...unique];
}

const STORAGE_KEY = 'integra-scraping-test:campos';

export function readSelection(): Record<Mode, string[]> {
  const fallback = { jobs: DEFAULT_FIELDS.jobs, companies: DEFAULT_FIELDS.companies };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Record<Mode, unknown>>;
    const pick = (mode: Mode) => {
      const v = parsed?.[mode];
      return Array.isArray(v) && v.every((x) => typeof x === 'string') ? normalizeSelection(mode, v as string[]) : fallback[mode];
    };
    return { jobs: pick('jobs'), companies: pick('companies') };
  } catch {
    return fallback;
  }
}

export function writeSelection(sel: Record<Mode, string[]>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sel));
  } catch {
    /* storage unavailable: the selection still works for this visit */
  }
}

/** Reads `a.b.c` from a row; undefined when any step is missing. */
export function getByPath(row: unknown, path: string): unknown {
  let cur: unknown = row;
  for (const key of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/;

function itemText(item: unknown): string {
  if (item === null || item === undefined) return '';
  if (typeof item !== 'object') return String(item);
  const o = item as Record<string, unknown>;
  const nested = o.technology && typeof o.technology === 'object' ? (o.technology as Record<string, unknown>).name : undefined;
  const label = o.full_name ?? o.name ?? o.job_title ?? nested;
  return typeof label === 'string' && label ? label : JSON.stringify(item);
}

const ENUM_LABELS: Record<string, Option[]> = {
  seniority: SENIORITY,
  employment_statuses: EMPLOYMENT,
  funding_stage: FUNDING_STAGES,
};

/** Replaces API enum codes (mid_level, full_time…) with their Spanish labels for non-technical readers. */
export function readableValue(path: string, value: unknown): unknown {
  const options = ENUM_LABELS[path.split('.').pop() ?? ''];
  if (!options) return value;
  const one = (v: unknown) => (typeof v === 'string' ? (options.find((o) => o.value === v)?.label ?? v.replace(/_/g, ' ')) : v);
  return Array.isArray(value) ? value.map(one) : one(value);
}

/** Compact display text for any value found in a result row. */
export function formatFieldValue(value: unknown, max = 80): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'number') return value.toLocaleString('es-PE');
  if (typeof value === 'string') return truncate(ISO_DATE.test(value) ? formatDate(value) : value, max);
  if (Array.isArray(value)) {
    if (value.length === 0) return '—';
    return truncate(value.map(itemText).join(', '), max);
  }
  return truncate(JSON.stringify(value), max);
}

/** Plain Spanish name for a schema type. */
export function typeLabel(type: string): string {
  if (type === 'date') return 'Fecha';
  if (type === 'boolean') return 'Sí/No';
  if (type === 'integer' || type === 'number') return 'Número';
  if (type === 'object') return 'Objeto';
  if (type.startsWith('array')) return 'Lista';
  return 'Texto';
}

function csvCell(value: unknown): string {
  let text = '';
  if (value === null || value === undefined) text = '';
  else if (typeof value === 'boolean') text = value ? 'Sí' : 'No';
  else if (Array.isArray(value)) text = value.map((v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''))).join(' | ');
  else if (typeof value === 'object') text = JSON.stringify(value);
  else text = String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildCsv(mode: Mode, rows: unknown[], paths: string[]): string {
  const header = paths.map((p) => csvCell(fieldLabel(mode, p))).join(',');
  const lines = rows.map((row) => paths.map((p) => csvCell(readableValue(p, getByPath(row, p)))).join(','));
  return [header, ...lines].join('\r\n');
}

/** Downloads the rows with the chosen fields: UTF-8 with BOM so Excel reads accents correctly. */
export function downloadCsv(mode: Mode, rows: unknown[], paths: string[]) {
  const stamp = new Date().toISOString().slice(0, 10);
  const name = `scraping-test-${mode === 'jobs' ? 'ofertas' : 'empresas'}-${stamp}.csv`;
  const url = URL.createObjectURL(new Blob(['﻿', buildCsv(mode, rows, paths)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
