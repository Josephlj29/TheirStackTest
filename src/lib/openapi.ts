// Reads TheirStack's own OpenAPI spec (through the dev proxy) so the UI can list
// every request parameter an endpoint accepts, not only the ones the combos cover.

export type ParamKind = 'boolean' | 'number' | 'string' | 'enum' | 'array-enum' | 'array' | 'json';

export interface ParamSpec {
  name: string;
  /** Human summary such as "array<string>" or "integer". */
  type: string;
  kind: ParamKind;
  enumValues?: string[];
  itemType?: 'string' | 'integer' | 'number';
  defaultValue?: unknown;
  description: string;
  deprecated: boolean;
}

type Schema = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let specPromise: Promise<Schema> | null = null;

function fetchSpec(): Promise<Schema> {
  if (!specPromise) {
    specPromise = fetch('/api-theirstack/openapi.json')
      .then((r) => {
        if (!r.ok) throw new Error(`El servicio respondió ${r.status} al pedir el esquema.`);
        return r.json();
      })
      .catch((e) => {
        specPromise = null; // allow "Reintentar"
        throw e;
      });
  }
  return specPromise;
}

/** The raw OpenAPI document of TheirStack (cached); the simulated mode builds its scenarios from it. */
export function loadTheirStackSpec(): Promise<Schema> {
  return fetchSpec();
}

function deref(spec: Schema, node: Schema | undefined): Schema {
  let cur = node ?? {};
  for (let i = 0; i < 12 && typeof cur.$ref === 'string'; i++) {
    const path = cur.$ref.replace(/^#\//, '').split('/');
    cur = path.reduce<Schema>((acc, key) => acc?.[key], spec) ?? {};
  }
  return cur;
}

/** Resolves $ref and merges allOf; leaves anyOf/oneOf for the caller to pick from. */
function resolve(spec: Schema, node: Schema | undefined): Schema {
  const base = deref(spec, node);
  if (!Array.isArray(base.allOf)) return base;
  const merged: Schema = { ...base };
  delete merged.allOf;
  for (const part of base.allOf) {
    const r = resolve(spec, part);
    merged.properties = { ...(merged.properties ?? {}), ...(r.properties ?? {}) };
    for (const [k, v] of Object.entries(r)) if (k !== 'properties' && merged[k] === undefined) merged[k] = v;
  }
  return merged;
}

/** Picks the non-null branch of an anyOf/oneOf, resolved. */
function concrete(spec: Schema, node: Schema | undefined): Schema {
  const r = resolve(spec, node);
  const variants: Schema[] | undefined = r.anyOf ?? r.oneOf;
  if (!variants) return r;
  const real = variants.map((v) => resolve(spec, v)).filter((v) => v.type !== 'null');
  const pick = real[0] ?? {};
  return { ...pick, description: r.description ?? pick.description, default: r.default ?? pick.default, examples: r.examples ?? pick.examples };
}

function describe(spec: Schema, node: Schema): Pick<ParamSpec, 'type' | 'kind' | 'enumValues' | 'itemType'> {
  const s = concrete(spec, node);
  if (Array.isArray(s.enum)) return { type: 'string (enum)', kind: 'enum', enumValues: s.enum.map(String) };
  switch (s.type) {
    case 'boolean':
      return { type: 'boolean', kind: 'boolean' };
    case 'integer':
    case 'number':
      return { type: s.type, kind: 'number' };
    case 'string':
      return { type: 'string', kind: 'string' };
    case 'array': {
      const item = concrete(spec, s.items);
      if (Array.isArray(item.enum)) {
        return { type: 'array<enum>', kind: 'array-enum', enumValues: item.enum.map(String), itemType: 'string' };
      }
      if (item.type === 'string' || item.type === 'integer' || item.type === 'number') {
        return { type: `array<${item.type}>`, kind: 'array', itemType: item.type };
      }
      return { type: `array<${item.type ?? 'object'}>`, kind: 'json' };
    }
    default:
      return { type: s.type ?? 'object', kind: 'json' };
  }
}

function isDeprecated(node: Schema, description: string): boolean {
  return node.deprecated === true || /^\W*(warning:\s*)?deprecated/i.test(description) || /WARNING: Deprecated/i.test(description);
}

function requestSchema(spec: Schema, endpoint: string): Schema {
  const body = deref(spec, spec.paths?.[endpoint]?.post?.requestBody);
  const schema = body?.content?.['application/json']?.schema;
  if (!schema) throw new Error(`El esquema OpenAPI no declara un cuerpo para POST ${endpoint}.`);
  return resolve(spec, schema);
}

export function loadRequestParams(endpoint: string): Promise<ParamSpec[]> {
  return fetchSpec().then((spec) => {
    const root = requestSchema(spec, endpoint);
    const props: Schema = root.properties ?? {};
    return Object.entries(props).map(([name, raw]): ParamSpec => {
      const node = raw as Schema;
      const resolved = concrete(spec, node);
      const description = String(node.description ?? resolved.description ?? '').trim();
      return {
        name,
        ...describe(spec, node),
        defaultValue: node.default ?? resolved.default,
        description,
        deprecated: isDeprecated(node, description) || isDeprecated(resolved, description),
      };
    });
  });
}

/** One field a search result can carry, read from the response schema. */
export interface FieldSpec {
  /** Dotted path inside a result row, e.g. `job_title` or `company_object.industry`. */
  path: string;
  group: 'Oferta' | 'Empresa';
  /** Schema type: string, integer, number, boolean, date, enum, object or array<...>. */
  type: string;
  /** Original (English) description from the schema; may be empty. */
  description: string;
}

function typeOf(spec: Schema, node: Schema): string {
  const s = concrete(spec, node);
  if (s.format === 'date' || s.format === 'date-time') return 'date';
  if (Array.isArray(s.enum)) return 'enum';
  if (s.type === 'array') return `array<${concrete(spec, s.items).type ?? 'object'}>`;
  return s.type ?? 'object';
}

function responseItemSchema(spec: Schema, endpoint: string): Schema {
  const res = deref(spec, spec.paths?.[endpoint]?.post?.responses?.['200']);
  const schema = res?.content?.['application/json']?.schema;
  const items = concrete(spec, schema).properties?.data?.items;
  if (!items) throw new Error(`El esquema OpenAPI no declara la respuesta de POST ${endpoint}.`);
  return concrete(spec, items);
}

function describeNode(spec: Schema, node: Schema): string {
  return String(node.description ?? concrete(spec, node).description ?? '').trim();
}

const RESPONSE_ENDPOINT: Record<'jobs' | 'companies', string> = {
  jobs: '/v1/jobs/search',
  companies: '/v1/companies/search',
};

/** Every field the search response can return. For jobs, `company_object` is flattened into `company_object.<name>`. */
export function loadResponseFields(mode: 'jobs' | 'companies'): Promise<FieldSpec[]> {
  return fetchSpec().then((spec) => {
    const item = responseItemSchema(spec, RESPONSE_ENDPOINT[mode]);
    const props: Schema = item.properties ?? {};
    const out: FieldSpec[] = [];
    for (const [name, raw] of Object.entries(props)) {
      const node = raw as Schema;
      if (mode === 'jobs' && name === 'company_object') {
        const nested: Schema = concrete(spec, node).properties ?? {};
        for (const [child, childRaw] of Object.entries(nested)) {
          out.push({
            path: `company_object.${child}`,
            group: 'Empresa',
            type: typeOf(spec, childRaw as Schema),
            description: describeNode(spec, childRaw as Schema),
          });
        }
        continue;
      }
      out.push({
        path: name,
        group: mode === 'jobs' ? 'Oferta' : 'Empresa',
        type: typeOf(spec, node),
        description: describeNode(spec, node),
      });
    }
    return out;
  });
}
