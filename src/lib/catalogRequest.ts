// Validates the form of a catalog operation and builds the exact request that will be sent.

import { humanizeParam } from './humanize';
import type { Operation, ParamField } from './openapiCatalog';

export type FormValues = Record<string, string>;

export interface BuiltRequest {
  method: 'get' | 'post';
  /** Path with path parameters already filled in. */
  path: string;
  /** Query string with the leading `?`, or an empty string. */
  query: string;
  /** JSON body for POST operations. */
  body?: Record<string, unknown>;
  /** Parameters actually sent, by name (what the technical sheet shows); the JSON body for POST operations. */
  params: Record<string, unknown>;
}

export interface Validation {
  /** Message per field name. */
  fields: Record<string, string>;
  /** Messages about groups of fields ("complete at least one of…"). */
  general: string[];
}

export type BuildResult = { ok: true; request: BuiltRequest } | { ok: false; validation: Validation };

const NUMBER_RE = /^-?\d+(\.\d+)?$/;
const INTEGER_RE = /^-?\d+$/;

export const JSON_FORMAT_MESSAGE = 'El texto no tiene un formato válido. Revisa que las llaves, corchetes, comillas y comas estén completos.';

function labelOf(op: Operation, name: string): string {
  return op.params.find((p) => p.name === name)?.label ?? humanizeParam(name);
}

function joinLabels(labels: string[]): string {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} o ${labels[labels.length - 1]}`;
}

/** Items of a list field: one per line, blanks ignored. */
export function listItems(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
}

/** Whether the field, or any field flattened from the object of that name, has a value. */
function filledName(values: FormValues, name: string): boolean {
  return Object.entries(values).some(([key, v]) => (key === name || key.startsWith(`${name}.`)) && v.trim() !== '');
}

/** Rule names that concern a field: its own name or the object it was flattened from. */
export function fieldInRule(op: Operation, field: ParamField): boolean {
  return op.rules.some((r) => r.names.includes(field.name) || (field.parent !== undefined && r.names.includes(field.parent)));
}

function typed(field: ParamField, raw: string): unknown {
  if (field.kind === 'number') return Number(raw);
  if (field.kind === 'boolean') return raw === 'true';
  if (field.kind === 'json') return JSON.parse(raw);
  if (field.kind === 'list') {
    const items = listItems(raw);
    if (field.itemType !== 'number') return items;
    const numbers = items.map(Number);
    if (numbers.some((n) => !Number.isFinite(n))) throw new Error('not a number');
    return numbers;
  }
  return raw;
}

export function validate(op: Operation, values: FormValues): Validation {
  const fields: Record<string, string> = {};
  const general: string[] = [];

  for (const f of op.params) {
    const raw = (values[f.name] ?? '').trim();
    if (raw === '') {
      if (f.required) fields[f.name] = 'Este dato es obligatorio.';
      else if (f.requiredInParent && f.parent !== undefined && filledName(values, f.parent)) fields[f.name] = 'Este dato es obligatorio si usas este grupo de datos.';
      continue;
    }
    if (f.kind === 'number') {
      const n = Number(raw);
      if (!(f.integer ? INTEGER_RE : NUMBER_RE).test(raw)) fields[f.name] = f.integer ? 'Escribe un número entero.' : 'Escribe un número.';
      else if (f.min !== undefined && f.max !== undefined && (n < f.min || n > f.max)) fields[f.name] = `Escribe un número entre ${f.min} y ${f.max}.`;
      else if (f.min !== undefined && n < f.min) fields[f.name] = `Escribe un número mayor o igual a ${f.min}.`;
      else if (f.max !== undefined && n > f.max) fields[f.name] = `Escribe un número menor o igual a ${f.max}.`;
    }
    if (f.kind === 'json') {
      try {
        JSON.parse(raw);
      } catch {
        fields[f.name] = JSON_FORMAT_MESSAGE;
      }
    }
    if (f.kind === 'list' && f.itemType === 'number' && !listItems(raw).every((i) => NUMBER_RE.test(i))) {
      fields[f.name] = 'Escribe un número por línea.';
    }
  }

  for (const rule of op.rules) {
    const labels = rule.names.map((n) => labelOf(op, n));
    const count = rule.names.filter((n) => filledName(values, n)).length;
    if (rule.kind === 'any' && count === 0) general.push(`Completa al menos uno de estos datos: ${joinLabels(labels)}.`);
    if (rule.kind === 'one' && count === 0) general.push(`Completa uno de estos datos: ${joinLabels(labels)}.`);
    if (rule.kind === 'one' && count > 1) general.push(`Usa solo uno de estos datos: ${joinLabels(labels)}.`);
  }
  return { fields, general };
}

export function isValid(v: Validation): boolean {
  return Object.keys(v.fields).length === 0 && v.general.length === 0;
}

function setPath(target: Record<string, unknown>, path: string[], value: unknown) {
  let cur = target;
  for (const key of path.slice(0, -1)) {
    const next = cur[key];
    if (next === null || typeof next !== 'object') cur[key] = {};
    cur = cur[key] as Record<string, unknown>;
  }
  cur[path[path.length - 1]] = value;
}

/** Assembles the request; with `lenient`, fields that cannot be parsed yet are left out instead of failing. */
function assemble(op: Operation, values: FormValues, lenient: boolean): BuiltRequest {
  let path = op.path;
  const query: string[] = [];
  const body: Record<string, unknown> = {};
  const params: Record<string, unknown> = {};

  for (const f of op.params) {
    const raw = (values[f.name] ?? '').trim();
    if (raw === '') continue;
    let value: unknown;
    try {
      value = typed(f, raw);
    } catch (e) {
      if (lenient) continue;
      throw e;
    }
    if (f.kind === 'number' && typeof value === 'number' && !Number.isFinite(value)) continue;
    if (f.location === 'path') {
      params[f.name] = value;
      path = path.replace(`{${f.name}}`, encodeURIComponent(raw));
    } else if (f.location === 'body') {
      setPath(body, f.bodyPath ?? [f.name], value);
    } else {
      params[f.name] = value;
      if (Array.isArray(value)) {
        if (f.commaSeparated) query.push(`${encodeURIComponent(f.name)}=${value.map((v) => encodeURIComponent(String(v))).join(',')}`);
        else for (const v of value) query.push(`${encodeURIComponent(f.name)}=${encodeURIComponent(String(v))}`);
      } else query.push(`${encodeURIComponent(f.name)}=${encodeURIComponent(String(value))}`);
    }
  }

  return {
    method: op.method,
    path,
    query: query.length > 0 ? `?${query.join('&')}` : '',
    ...(op.method === 'post' ? { body } : {}),
    params: op.method === 'post' ? body : params,
  };
}

/** Validates and builds the request; empty fields are not sent. */
export function buildRequest(op: Operation, values: FormValues): BuildResult {
  const validation = validate(op, values);
  if (!isValid(validation)) return { ok: false, validation };
  return { ok: true, request: assemble(op, values, false) };
}

/** Request as it would be sent, ignoring validation problems; used by "Ver solicitud" before a run. */
export function previewRequest(op: Operation, values: FormValues): BuiltRequest {
  return assemble(op, values, true);
}

/** Same form content, ignoring blanks and surrounding spaces. */
export function sameValues(a: FormValues, b: FormValues): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] ?? '').trim() !== (b[k] ?? '').trim()) return false;
  return true;
}
