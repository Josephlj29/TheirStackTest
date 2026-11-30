// Turns a provider's OpenAPI document into a catalog of operations the generic workspace can
// render: label, group, cost, form fields and validation hints. Pure parsing lives in
// `parseCatalog` so it can be checked without a browser.

import type { OperationGroup, ProviderDefinition } from '../providers/types';
import { humanizeParam } from './humanize';

type Schema = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type FieldKind = 'text' | 'number' | 'boolean' | 'enum' | 'json' | 'list';

export interface ParamOption {
  value: string;
  /** Text shown in the select. */
  label: string;
  isDefault: boolean;
  /** Original (English) explanation from the spec; used as tooltip. */
  hint: string;
}

export interface ParamField {
  /** Unique key in the form; `parent.child` for a flattened object property. */
  name: string;
  label: string;
  required: boolean;
  kind: FieldKind;
  location: 'query' | 'path' | 'body';
  /** Original (English) description from the spec. */
  description: string;
  example?: string;
  defaultValue?: string;
  options?: ParamOption[];
  /** Position inside the JSON body when it is not a top-level property (flattened objects). */
  bodyPath?: string[];
  /** Name of the object this field was flattened from. */
  parent?: string;
  /** Required whenever the parent object is used (it is not required on its own). */
  requiredInParent?: boolean;
  min?: number;
  max?: number;
  integer?: boolean;
  /** Lists: type of each item (one item per line in the form). */
  itemType?: 'string' | 'number';
  /** Lists: values the spec allows for each item. */
  itemOptions?: string[];
  /** Lists in the query string: comma-separated (`explode: false`) or repeated. */
  commaSeparated?: boolean;
}

/** Cross-field hint read from the spec: `any` = at least one of the names, `one` = exactly one. */
export interface ParamRule {
  kind: 'any' | 'one';
  names: string[];
}

/** What the spec says about charging when nothing matches. */
export type ChargeNote = 'on-empty' | 'free-on-empty' | null;

/** A named request example of a POST operation, ready to fill the form. */
export interface OperationExample {
  id: string;
  label: string;
  values: Record<string, string>;
}

export interface Operation {
  /** Unique key: `<method> <path>`. */
  id: string;
  path: string;
  method: 'get' | 'post';
  label: string;
  groupId: string;
  groupLabel: string;
  personalData: boolean;
  deprecated: boolean;
  /** Cost sentence as written in the spec, e.g. "Cost: 2 credits / successful request.". */
  costText: string | null;
  /** Credits per request (or per result when `perResult`); null when the spec states none. */
  costCredits: number | null;
  perResult: boolean;
  /** What a result is for per-result operations (e.g. "employee returned"). */
  costUnit: string;
  /** Only for annual or Enterprise plans. */
  restricted: boolean;
  /** The spec says premium data groups add to the base price, so any estimate is a lower bound. */
  costFrom: boolean;
  chargeNote: ChargeNote;
  /** First sentence of the spec description (English, or the provider's Spanish text), without the cost sentence. */
  detail: string;
  params: ParamField[];
  rules: ParamRule[];
  examples: OperationExample[];
  responseSchemaName: string | null;
}

export interface CatalogGroup {
  id: string;
  label: string;
  personalData: boolean;
  operations: Operation[];
}

export interface Catalog {
  operations: Operation[];
  groups: CatalogGroup[];
}

export type CatalogProviderConfig = Pick<ProviderDefinition, 'groups' | 'operationLabels' | 'operationDetails' | 'exampleLabels' | 'balance'>;

// ---------- OpenAPI helpers ----------

function deref(spec: Schema, node: Schema | undefined): Schema {
  let cur = node ?? {};
  for (let i = 0; i < 12 && typeof cur.$ref === 'string'; i++) {
    const path = cur.$ref.replace(/^#\//, '').split('/');
    cur = path.reduce<Schema>((acc, key) => acc?.[key], spec) ?? {};
  }
  return cur;
}

function refName(node: Schema | undefined): string | null {
  const ref = node?.$ref;
  return typeof ref === 'string' ? (ref.split('/').pop() ?? null) : null;
}

/** Resolves `$ref` and merges `allOf`; `oneOf`/`anyOf` stay as they are (callers treat them as free-form JSON). */
function resolveSchema(spec: Schema, node: Schema | undefined, depth = 0): Schema {
  const base = deref(spec, node);
  if (!Array.isArray(base.allOf) || depth > 6) return base;
  const merged: Schema = { ...base };
  delete merged.allOf;
  for (const part of base.allOf as Schema[]) {
    const p = resolveSchema(spec, part, depth + 1);
    merged.properties = { ...(merged.properties ?? {}), ...(p.properties ?? {}) };
    merged.required = [...new Set([...(merged.required ?? []), ...(p.required ?? [])])];
    for (const key of ['type', 'enum', 'default', 'minimum', 'maximum', 'items', 'oneOf', 'anyOf', 'description', 'example']) {
      if (merged[key] === undefined && p[key] !== undefined) merged[key] = p[key];
    }
  }
  return merged;
}

const SCALAR_TYPES = new Set(['string', 'integer', 'number', 'boolean']);

function isScalarSchema(s: Schema): boolean {
  return SCALAR_TYPES.has(s.type) && !s.oneOf && !s.anyOf && !s.allOf;
}

// ---------- Text parsing ----------

const COST_RE = /^\s*Cost:\s*(\d+(?:\.\d+)?)\s*credits?\s*(?:\/\s*([^.]*))?\./i;

/** Prose pricing ("0.03 credits per result", "2 credits per returned match", "0.5 credits per post returned"). */
const PRICE_RE = /(\d+(?:\.\d+)?) credits? per (returned match|matched identifier|result|match|identifier|page|post|record|profile|started 10 results)/i;
const FREE_RE = /(?:endpoint is free|does not consume credits|free and consumes no credits)/i;

interface ParsedCost {
  text: string;
  credits: number;
  perResult: boolean;
  unit: string;
  restricted: boolean;
}

function sentenceContaining(description: string, needle: string): string {
  const flat = description.replace(/\s*\n\s*/g, ' ');
  const found = flat.split(/(?<=[.!?])\s+/).find((s) => s.includes(needle));
  return (found ?? needle).replace(/^(?:Pricing|Billing):\s*/i, '').replace(/\*\*/g, '').trim();
}

function parseCost(description: string): ParsedCost | null {
  const m = COST_RE.exec(description);
  if (m) {
    const unit = (m[2] ?? '').trim();
    return {
      text: m[0].trim(),
      credits: Number(m[1]),
      perResult: unit !== '' && !/^successful request/i.test(unit),
      unit,
      restricted: /annual subscription|enterprise/i.test(unit),
    };
  }
  const price = PRICE_RE.exec(description);
  if (price) {
    return { text: sentenceContaining(description, price[0]), credits: Number(price[1]), perResult: true, unit: price[2].toLowerCase(), restricted: false };
  }
  const free = FREE_RE.exec(description);
  if (free) return { text: sentenceContaining(description, free[0]), credits: 0, perResult: false, unit: '', restricted: false };
  return null;
}

function parseChargeNote(description: string): ChargeNote {
  if (/No credits are charged when/i.test(description)) return 'free-on-empty';
  if (/Unmatched identifiers are (?:free|never charged)/i.test(description)) return 'free-on-empty';
  if (/Credits are charged[^.]*(even when|including when)/i.test(description)) return 'on-empty';
  return null;
}

/** First sentence after the cost sentence. */
function parseDetail(description: string): string {
  const rest = description.replace(COST_RE, '').trim();
  const firstLine = rest.split('\n').find((l) => l.trim() !== '') ?? '';
  const sentence = firstLine.split(/(?<=[.!?])\s/)[0] ?? '';
  return sentence.trim();
}

/** Short Spanish labels for option values that show up across providers. */
const OPTION_LABELS: Record<string, string> = {
  skip: 'No',
  enrich: 'Sí, con perfiles',
  'if-present': 'Usar datos guardados',
  'if-recent': 'Datos recientes (máx. 29 días)',
  include: 'Incluir',
  exclude: 'Excluir',
  current: 'Actual',
  past: 'Anterior',
  all: 'Todos',
};

/** Spanish labels for enum values of JSON request bodies. */
const BODY_ENUM_LABELS: Record<string, string> = {
  hybrid: 'Híbrida',
  lexical: 'Por palabras exactas',
  semantic: 'Por significado',
};

const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_-]*$/;
const LABEL_MAX = 40;

function makeOption(value: string, isDefault: boolean, hint: string, colonText: string): ParamOption {
  const short = colonText !== '' && colonText.length <= LABEL_MAX ? colonText.replace(/[.;]$/, '') : value;
  const base = OPTION_LABELS[value] ?? short;
  return { value, label: isDefault ? `${base} (predeterminado)` : base, isDefault, hint };
}

const BULLET_RE = /^\s*[*\-•]\s+(?:`([^`]+)`|([A-Za-z][A-Za-z0-9_-]*)(?=\s*[:(]))\s*(\(default[^)]*\))?\s*([:\-–—])?\s*(.*)$/i;
const INLINE_TRIGGER_RE = /(?:accepts the following values|valid values are|possible values)\s*:?\s*/i;
const INLINE_OPTION_RE = /(?<![A-Za-z0-9_-])([A-Za-z][A-Za-z0-9_-]*)\s*(\(default(?: value)?\))?\s+-\s+/g;

/** Inline form: "values: if-present (default value) - text if-recent - text" (no line breaks). */
function parseInlineOptions(description: string): ParamOption[] {
  const trigger = INLINE_TRIGGER_RE.exec(description);
  if (!trigger) return [];
  const rest = description.slice(trigger.index + trigger[0].length).replace(/\s+/g, ' ');
  const found = [...rest.matchAll(INLINE_OPTION_RE)];
  // The first option must start right after the trigger phrase; otherwise this is ordinary prose.
  if (found.length < 2 || found[0].index !== 0) return [];
  const out: ParamOption[] = [];
  found.forEach((m, i) => {
    if (!IDENTIFIER.test(m[1])) return;
    const end = (m.index ?? 0) + m[0].length;
    const next = found[i + 1]?.index ?? rest.length;
    out.push(makeOption(m[1], Boolean(m[2]), rest.slice(end, next).trim(), ''));
  });
  return out.length >= 2 ? out : [];
}

/**
 * Options listed in a parameter description: bullet lines ("* `skip` (default): text",
 * "- skip (default): text", "* `NON_PROFIT` : Nonprofit") or the inline "accepts the following values" form.
 */
export function parseBulletOptions(description: string): ParamOption[] {
  const out: ParamOption[] = [];
  for (const line of description.split('\n')) {
    const m = BULLET_RE.exec(line);
    if (!m) continue;
    const value = m[1] ?? m[2];
    if (!value || /\s/.test(value)) continue;
    const text = m[5].trim();
    out.push(makeOption(value, Boolean(m[3]), text, m[4] === ':' ? text : ''));
  }
  return out.length >= 2 ? out : parseInlineOptions(description);
}

function parseRules(texts: string[], known: Set<string>): ParamRule[] {
  const seen = new Set<string>();
  const out: ParamRule[] = [];
  const add = (kind: ParamRule['kind'], names: string[]) => {
    const list = [...new Set(names)].filter((n) => known.has(n));
    if (list.length < 2) return;
    const key = `${kind}:${[...list].sort().join(',')}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, names: list });
  };
  for (const t of texts) {
    for (const m of t.matchAll(/Requires either\s+`(\w+)`\s+or\s+`(\w+)`/gi)) add('any', [m[1], m[2]]);
    for (const m of t.matchAll(/Include only one of:?\s*([^.]*)\./gi)) add('one', [...m[1].matchAll(/`(\w+)`/g)].map((x) => x[1]));
  }
  return out;
}

/** Rules a JSON body declares: `oneOf`/`anyOf` lists of `required` names at its root, and "Required when `x` is omitted". */
function bodyRules(body: Schema, params: ParamField[], known: Set<string>): ParamRule[] {
  const out: ParamRule[] = [];
  const push = (kind: ParamRule['kind'], names: string[]) => {
    const list = [...new Set(names)].filter((n) => known.has(n));
    if (list.length >= 2) out.push({ kind, names: list });
  };
  for (const [key, kind] of [['oneOf', 'one'], ['anyOf', 'any']] as const) {
    const alternatives: Schema[] = Array.isArray(body[key]) ? body[key] : [];
    const names = alternatives.flatMap((a) => (Array.isArray(a?.required) && a.required.length === 1 ? [String(a.required[0])] : []));
    if (names.length === alternatives.length && names.length >= 2) push(kind, names);
  }
  for (const p of params) {
    const m = /Required when `(\w+)` is omitted/i.exec(p.description);
    if (m) push('any', [p.name, m[1]]);
  }
  return out;
}

/** Default size of a page from the description ("The default value of this parameter is `10`"). */
function parseDefaultNumber(description: string): string | undefined {
  const m = /default value(?: of this parameter)? is\s+`?(\d+)`?/i.exec(description);
  return m ? m[1] : undefined;
}

const NUMERIC_NAME = /(^page_size$|^id$|_min$|_max$|_year$)/;

function stringify(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  return typeof v === 'string' ? v : JSON.stringify(v);
}

// ---------- Field builders ----------

function buildField(
  spec: Schema,
  name: string,
  schemaNode: Schema,
  description: string,
  required: boolean,
  location: ParamField['location'],
  example: unknown,
  style?: Schema,
): ParamField {
  const schema = resolveSchema(spec, schemaNode);
  const base = { name, label: humanizeParam(name), required, location, description, example: stringify(example ?? schema.example) };

  if (schema.oneOf || schema.anyOf) return { ...base, kind: 'json' };
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    const options = schema.enum.map((v: unknown): ParamOption => {
      const value = String(v);
      const isDefault = schema.default !== undefined && String(schema.default) === value;
      const text = (location === 'body' ? BODY_ENUM_LABELS[value] : undefined) ?? value;
      return { value, label: isDefault ? `${text} (predeterminado)` : text, isDefault, hint: '' };
    });
    return { ...base, kind: 'enum', options, defaultValue: stringify(schema.default) };
  }
  const bullets = parseBulletOptions(description);
  if (bullets.length > 0) {
    return { ...base, kind: 'enum', options: bullets, defaultValue: bullets.find((o) => o.isDefault)?.value };
  }
  if (schema.type === 'boolean') return { ...base, kind: 'boolean', defaultValue: stringify(schema.default) };
  if (schema.type === 'integer' || schema.type === 'number') {
    return {
      ...base,
      kind: 'number',
      defaultValue: stringify(schema.default) ?? parseDefaultNumber(description),
      min: typeof schema.minimum === 'number' ? schema.minimum : undefined,
      max: typeof schema.maximum === 'number' ? schema.maximum : undefined,
      integer: schema.type === 'integer' ? true : undefined,
    };
  }
  if (schema.type === 'array') {
    const items = resolveSchema(spec, schema.items);
    if (items.type === 'string' || items.type === 'integer' || items.type === 'number') {
      const itemOptions = Array.isArray(items.enum) ? items.enum.map(String) : undefined;
      return {
        ...base,
        kind: 'list',
        itemType: items.type === 'string' ? 'string' : 'number',
        itemOptions,
        commaSeparated: style?.explode === false ? true : undefined,
      };
    }
    return { ...base, kind: 'json' };
  }
  if (schema.type === 'object') return { ...base, kind: 'json' };
  if (NUMERIC_NAME.test(name)) return { ...base, kind: 'number', defaultValue: stringify(schema.default) ?? parseDefaultNumber(description) };
  return { ...base, kind: 'text', defaultValue: stringify(schema.default) };
}

/** Objects whose properties are all plain scalars are flattened into one field per property. */
function flattenable(s: Schema): boolean {
  if (s.type !== 'object' || s.oneOf || s.anyOf || s.allOf) return false;
  const props = Object.values<Schema>(s.properties ?? {});
  return props.length > 0 && props.every((p) => isScalarSchema(p));
}

function bodyFields(spec: Schema, bodySchema: Schema, taken: ParamField[]): ParamField[] {
  const out: ParamField[] = [];
  const required: string[] = Array.isArray(bodySchema.required) ? bodySchema.required : [];
  for (const [name, node] of Object.entries<Schema>(bodySchema.properties ?? {})) {
    if (taken.some((f) => f.name === name)) continue;
    const resolved = resolveSchema(spec, node);
    const description = String(node.description ?? resolved.description ?? '').trim();
    if (flattenable(resolved)) {
      const subRequired: string[] = Array.isArray(resolved.required) ? resolved.required : [];
      for (const [subName, subNode] of Object.entries<Schema>(resolved.properties ?? {})) {
        const sub = resolveSchema(spec, subNode);
        const field = buildField(
          spec,
          `${name}.${subName}`,
          subNode,
          String(subNode.description ?? sub.description ?? '').trim(),
          required.includes(name) && subRequired.includes(subName),
          'body',
          sub.example,
        );
        out.push({
          ...field,
          label: `${humanizeParam(name)} · ${humanizeParam(subName)}`,
          bodyPath: [name, subName],
          parent: name,
          requiredInParent: subRequired.includes(subName),
        });
      }
      continue;
    }
    out.push(buildField(spec, name, node, description, required.includes(name), 'body', resolved.example));
  }
  return out;
}

function operationParams(spec: Schema, item: Schema, op: Schema): { params: ParamField[]; body: Schema | null } {
  const out: ParamField[] = [];
  const raw: Schema[] = [...(item.parameters ?? []), ...(op.parameters ?? [])];
  for (const p of raw) {
    const param = deref(spec, p);
    // Header parameters (such as the API version) are set by the proxy, never by the tester.
    if (param.in !== 'query' && param.in !== 'path') continue;
    if (out.some((f) => f.name === param.name)) continue;
    const description = String(param.description ?? '').trim();
    out.push(buildField(spec, String(param.name), param.schema ?? {}, description, param.required === true, param.in, param.example, param));
  }

  // POST/PUT JSON bodies: each top-level property becomes a field (plain objects are flattened).
  const body = deref(spec, op.requestBody);
  const bodySchema = body?.content?.['application/json']?.schema ? resolveSchema(spec, body.content['application/json'].schema) : null;
  if (bodySchema) out.push(...bodyFields(spec, bodySchema, out));
  return { params: out, body: bodySchema };
}

// ---------- Examples ----------

function readPath(value: unknown, path: string[]): unknown {
  let cur: unknown = value;
  for (const key of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

/** Form text of one example value, the inverse of what `buildRequest` parses. */
function encodeValue(field: ParamField, v: unknown): string {
  if (field.kind === 'list') return Array.isArray(v) ? v.map(String).join('\n') : String(v);
  if (field.kind === 'json') return JSON.stringify(v, null, 2);
  return String(v);
}

function exampleValues(params: ParamField[], value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of params) {
    if (f.location !== 'body') continue;
    const v = readPath(value, f.bodyPath ?? [f.name]);
    if (v === undefined || v === null) continue;
    out[f.name] = encodeValue(f, v);
  }
  return out;
}

function operationExamples(spec: Schema, op: Schema, params: ParamField[], labels: Record<string, string> | undefined): OperationExample[] {
  const body = deref(spec, op.requestBody);
  const examples: Schema = body?.content?.['application/json']?.examples ?? {};
  return Object.entries<Schema>(examples).flatMap(([key, raw]) => {
    const ex = deref(spec, raw);
    if (ex.value === undefined) return [];
    return [{ id: key, label: labels?.[key] ?? String(ex.summary ?? key), values: exampleValues(params, ex.value) }];
  });
}

// ---------- Catalog ----------

function cleanSummary(summary: string): string {
  return summary
    .replace(/`?DEPRECATED`?/gi, '')
    .replace(/\s+Endpoint\s*$/i, '')
    .trim();
}

export function parseCatalog(spec: Schema, provider: CatalogProviderConfig): Catalog {
  const groupByPath = new Map<string, OperationGroup>();
  for (const g of provider.groups ?? []) for (const p of g.paths) groupByPath.set(p, g);

  const operations: Operation[] = [];
  for (const [path, rawItem] of Object.entries<Schema>(spec.paths ?? {})) {
    const item = deref(spec, rawItem);
    for (const method of ['get', 'post'] as const) {
      const op: Schema | undefined = item[method];
      if (!op) continue;
      const summary = String(item.summary ?? op.summary ?? path);
      // Operations the provider marks as deprecated are left out of the catalog entirely.
      if (/DEPRECATED/.test(summary) || op.deprecated === true) continue;
      const description = String(op.description ?? '').trim();
      let cost = parseCost(description);
      const { params, body } = operationParams(spec, item, op);
      // The balance endpoint is free even when the spec does not say so.
      if (!cost && method === 'get' && provider.balance?.path === path) {
        cost = { text: '', credits: 0, perResult: false, unit: '', restricted: false };
      }
      const groupNames = params.flatMap((p) => (p.parent ? [p.parent] : []));
      const known = new Set([...params.map((p) => p.name), ...groupNames]);
      const ruleTexts = [description, ...params.map((p) => p.description)];
      const group = groupByPath.get(path);
      const tag = Array.isArray(op.tags) && op.tags.length > 0 ? String(op.tags[0]) : null;
      const response = deref(spec, op.responses?.['200']);
      const schema = response?.content?.['application/json']?.schema as Schema | undefined;

      operations.push({
        id: `${method} ${path}`,
        path,
        method,
        label: provider.operationLabels?.[path] ?? cleanSummary(summary),
        groupId: group?.id ?? (tag ? `tag:${tag}` : 'otras'),
        groupLabel: group?.label ?? tag ?? 'Otras operaciones',
        personalData: group?.personalData === true,
        deprecated: /DEPRECATED/.test(summary) || op.deprecated === true,
        costText: cost?.text ?? null,
        costCredits: cost?.credits ?? null,
        perResult: cost?.perResult ?? false,
        costUnit: cost?.unit ?? '',
        restricted: cost?.restricted ?? false,
        costFrom: /premium group/i.test(description),
        chargeNote: parseChargeNote(description),
        detail: provider.operationDetails?.[path] ?? parseDetail(description),
        params,
        rules: [...parseRules(ruleTexts, known), ...(body ? bodyRules(body, params, known) : [])],
        examples: operationExamples(spec, op, params, provider.exampleLabels),
        responseSchemaName: refName(schema),
      });
    }
  }

  // Groups follow the provider's order; operations inside follow its path list, then spec order.
  const groups: CatalogGroup[] = [];
  const byId = new Map<string, CatalogGroup>();
  const place = (op: Operation) => {
    let g = byId.get(op.groupId);
    if (!g) {
      g = { id: op.groupId, label: op.groupLabel, personalData: op.personalData, operations: [] };
      byId.set(op.groupId, g);
      groups.push(g);
    }
    g.operations.push(op);
  };
  for (const def of provider.groups ?? []) {
    for (const path of def.paths) for (const op of operations.filter((o) => o.path === path)) place(op);
  }
  for (const op of operations) if (!byId.get(op.groupId)?.operations.includes(op)) place(op);

  return { operations, groups };
}

// ---------- Loading ----------

const specCache = new Map<string, Promise<Schema>>();

/** Loads and caches the raw OpenAPI document of one provider; a failed load can be retried. */
export function loadSpec(provider: ProviderDefinition): Promise<Schema> {
  let pending = specCache.get(provider.id);
  if (!pending) {
    pending = fetch(provider.openApiUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`El servicio respondió ${r.status} al pedir el catálogo.`);
        return r.json() as Promise<Schema>;
      })
      .catch((e) => {
        specCache.delete(provider.id);
        throw e;
      });
    specCache.set(provider.id, pending);
  }
  return pending;
}

const cache = new Map<string, Promise<Catalog>>();

/** Loads and caches the catalog of one provider; a failed load can be retried. */
export function loadCatalog(provider: ProviderDefinition): Promise<Catalog> {
  let pending = cache.get(provider.id);
  if (!pending) {
    pending = loadSpec(provider)
      .then((spec) => parseCatalog(spec, provider))
      .catch((e) => {
        cache.delete(provider.id);
        throw e;
      });
    cache.set(provider.id, pending);
  }
  return pending;
}

// ---------- Spanish cost copy ----------

/** Credits as a number: up to 2 decimals (costs can be fractions such as 0.03), thousands grouped. */
export function formatCredits(n: number): string {
  if (n > 0 && n < 0.005) return `< ${(0.01).toLocaleString('es-PE')}`;
  return n.toLocaleString('es-PE', { maximumFractionDigits: 2 });
}

export function creditsText(n: number): string {
  return n === 1 ? '1 crédito' : `${formatCredits(n)} créditos`;
}

/** What one priced unit is, in Spanish ("por resultado", "por coincidencia devuelta"). */
export function unitEs(unit: string): string {
  if (/employee/i.test(unit)) return 'empleado devuelto';
  if (/student/i.test(unit)) return 'estudiante devuelto';
  if (/contact number/i.test(unit)) return 'número devuelto';
  if (/email/i.test(unit)) return 'email devuelto';
  if (/identifier/i.test(unit)) return 'identificador con coincidencia';
  if (/returned match|^match/i.test(unit)) return 'coincidencia devuelta';
  if (/^post/i.test(unit)) return 'publicación devuelta';
  if (/^page/i.test(unit)) return 'página';
  if (/^record/i.test(unit)) return 'registro';
  if (/^profile/i.test(unit)) return 'perfil';
  if (/started 10 results/i.test(unit)) return 'cada 10 resultados iniciados';
  return 'resultado';
}

/** The spec's cost sentence in Spanish for the operation header. */
export function costSentenceEs(op: Pick<Operation, 'costCredits' | 'perResult' | 'costUnit' | 'restricted' | 'costFrom'>): string | null {
  if (op.costCredits === null) return null;
  if (op.costCredits === 0) return 'Costo: 0 créditos, consulta gratuita';
  const base = op.perResult
    ? `Costo: ${creditsText(op.costCredits)} por ${unitEs(op.costUnit)}`
    : `Costo: ${creditsText(op.costCredits)} por consulta exitosa`;
  const extra = op.costFrom ? `${base}; puede sumar créditos por grupos de datos adicionales` : base;
  return op.restricted ? `${extra}, solo en planes anuales o Enterprise` : extra;
}
