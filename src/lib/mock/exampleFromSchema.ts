// Builds a plausible response body from an OpenAPI response schema. Each property takes its first
// documented `examples` value (or `example`, or `default`); properties without any get a neutral,
// type-correct value. Pure and cycle-safe, so it can be checked without a browser.

type Schema = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface BuildOptions {
  /** Arrays found at this depth or above get one built item; deeper ones stay empty. The root object is depth 0. */
  arrayExpandDepth?: number;
  /** Nesting limit; beyond it objects become null and arrays empty. */
  maxDepth?: number;
}

const DEFAULT_MAX_DEPTH = 8;

export function lookup(spec: Schema, ref: string): Schema | undefined {
  if (!ref.startsWith('#/')) return undefined;
  return ref
    .slice(2)
    .split('/')
    .reduce<Schema | undefined>((acc, key) => acc?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], spec);
}

export interface Resolved {
  schema: Schema;
  /** `$ref`s followed on the way down, used to stop cycles. */
  stack: string[];
}

/** Follows `$ref` and merges `allOf`. The keywords written next to a `$ref` (examples, default) win over the target's. Returns null on a cycle. */
export function resolveNode(spec: Schema, node: Schema, stack: string[]): Resolved | null {
  let cur: Schema = node;
  let seen = stack;
  const overlay: Schema = {};
  for (let i = 0; i < 12 && typeof cur.$ref === 'string'; i++) {
    for (const key of ['examples', 'example', 'default', 'nullable']) {
      if (cur[key] !== undefined && overlay[key] === undefined) overlay[key] = cur[key];
    }
    if (seen.includes(cur.$ref)) return null;
    seen = [...seen, cur.$ref];
    cur = lookup(spec, cur.$ref) ?? {};
  }

  let out: Schema = { ...cur };
  if (Array.isArray(cur.allOf)) {
    delete out.allOf;
    for (const part of cur.allOf as Schema[]) {
      const r = resolveNode(spec, part ?? {}, seen);
      if (!r) continue;
      seen = [...new Set([...seen, ...r.stack])];
      out.properties = { ...(r.schema.properties ?? {}), ...(out.properties ?? {}) };
      for (const key of ['type', 'enum', 'items', 'anyOf', 'oneOf', 'examples', 'example', 'default', 'nullable']) {
        if (out[key] === undefined && r.schema[key] !== undefined) out[key] = r.schema[key];
      }
    }
  }
  return { schema: { ...out, ...overlay }, stack: seen };
}

export function isNullSchema(s: Schema | undefined): boolean {
  return !!s && (s.type === 'null' || (Array.isArray(s.type) && s.type.length === 1 && s.type[0] === 'null'));
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function firstExample(s: Schema): { found: boolean; value?: unknown } {
  if (Array.isArray(s.examples) && s.examples.length > 0) return { found: true, value: s.examples[0] };
  if (s.example !== undefined) return { found: true, value: s.example };
  return { found: false };
}

function build(spec: Schema, node: Schema | undefined, depth: number, stack: string[], o: Required<BuildOptions>): unknown {
  if (!node || typeof node !== 'object') return null;
  const r = resolveNode(spec, node, stack);
  if (!r) return null;
  const s = r.schema;

  const ex = firstExample(s);
  if (ex.found) return clone(ex.value);

  const variants: Schema[] | undefined = Array.isArray(s.anyOf) ? s.anyOf : Array.isArray(s.oneOf) ? s.oneOf : undefined;
  const typeList: string[] = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];
  let nullable = s.nullable === true || typeList.includes('null');

  if (variants) {
    const real = variants.filter((v) => !isNullSchema(v));
    if (real.length < variants.length) nullable = true;
    if (s.default !== undefined && s.default !== null) return clone(s.default);
    if (real.length === 0) return null;
    // A variant may carry its own examples; build() on it handles that.
    return buildWithNullable(spec, real[0], depth, r.stack, o, nullable);
  }

  if (s.const !== undefined) return clone(s.const);
  if (Array.isArray(s.enum) && s.enum.length > 0) return clone(s.enum[0]);
  if (s.default !== undefined && s.default !== null) return clone(s.default);

  return neutral(spec, s, typeList, nullable, depth, r.stack, o);
}

/** Builds a variant of an anyOf/oneOf; scalars come out null when the union allowed null. */
function buildWithNullable(spec: Schema, variant: Schema, depth: number, stack: string[], o: Required<BuildOptions>, nullable: boolean): unknown {
  const r = resolveNode(spec, variant, stack);
  if (!r) return null;
  const s = r.schema;
  const ex = firstExample(s);
  if (ex.found) return clone(ex.value);
  if (s.const !== undefined) return clone(s.const);
  if (Array.isArray(s.enum) && s.enum.length > 0) return clone(s.enum[0]);
  if (s.default !== undefined && s.default !== null) return clone(s.default);
  const typeList: string[] = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];
  if (Array.isArray(s.anyOf) || Array.isArray(s.oneOf)) return build(spec, variant, depth, stack, o);
  return neutral(spec, s, typeList, nullable || s.nullable === true || typeList.includes('null'), depth, r.stack, o);
}

function neutral(spec: Schema, s: Schema, typeList: string[], nullable: boolean, depth: number, stack: string[], o: Required<BuildOptions>): unknown {
  const type = typeList.find((t) => t !== 'null') ?? (s.properties ? 'object' : s.items ? 'array' : undefined);
  switch (type) {
    case 'string':
      return nullable ? null : '';
    case 'integer':
    case 'number':
      return nullable ? null : 0;
    case 'boolean':
      return false;
    case 'array': {
      if (depth > o.arrayExpandDepth || depth >= o.maxDepth || !s.items) return [];
      const item = build(spec, s.items, depth + 1, stack, o);
      return item === null ? [] : [item];
    }
    case 'object': {
      if (depth >= o.maxDepth) return null;
      const out: Record<string, unknown> = {};
      for (const [name, prop] of Object.entries<Schema>(s.properties ?? {})) out[name] = build(spec, prop, depth + 1, stack, o);
      return out;
    }
    default:
      return null;
  }
}

/** Response body built from a schema node (it may be a `$ref`). */
export function exampleFromSchema(spec: Schema, schema: Schema | undefined, options: BuildOptions = {}): unknown {
  return build(spec, schema, 0, [], { arrayExpandDepth: options.arrayExpandDepth ?? 1, maxDepth: options.maxDepth ?? DEFAULT_MAX_DEPTH });
}
