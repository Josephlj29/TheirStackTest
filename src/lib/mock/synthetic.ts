// Synthetic data: a plausible response body for ANY operation of ANY provider, built from the
// operation's response schema, with varied invented values that follow the tester's request
// (record count, countries, seniority, dates, salary, technologies, names...).
//
// Pure and deterministic: the same request and seed always give the same body, so a query can be
// repeated; "Regenerar" only changes the seed. Everything invented is clearly fictional: company
// names are made up, domains end in `.example`, emails use `nombre.apellido@<empresa>.example`,
// profile links point to `example.com`, phones are the reserved `+51 900 000 0xx` range.
// Nothing here touches the network, so it can be checked without a browser.

import type { ProviderDefinition, ProviderId } from '../../providers/types';
import { isNullSchema, resolveNode } from './exampleFromSchema';
import type { MockScenario, ScenarioTarget } from './scenarios';

type Schema = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Rec = Record<string, unknown>;
export type Rng = () => number;

const MAX_RECORDS = 50;
const DEFAULT_RECORDS = 10;
const DAY_MS = 86_400_000;

// ---------- Seeded randomness ----------

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a, 32 bits. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const obj = value as Rec;
    return `{${Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function targetKey(target: ScenarioTarget): string {
  return target.kind === 'theirstack' ? `ts:${target.mode}` : `${target.method} ${target.path}`;
}

/** Seed of one request; `bump` is how many times the tester asked for "Regenerar". */
export function syntheticSeed(providerId: ProviderId, target: ScenarioTarget, request: Rec, bump: number): number {
  return (hashString(`${providerId}|${targetKey(target)}|${stableStringify(request)}`) + Math.imul(bump, 0x9e3779b1)) >>> 0;
}

const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)];
const int = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));
const logUniform = (rng: Rng, lo: number, hi: number): number => Math.round(Math.exp(Math.log(lo) + rng() * (Math.log(hi) - Math.log(lo))));

function weighted<T>(rng: Rng, items: readonly (readonly [T, number])[]): T {
  const total = items.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng() * total;
  for (const [value, w] of items) {
    roll -= w;
    if (roll < 0) return value;
  }
  return items[items.length - 1][0];
}

function sample<T>(rng: Rng, list: readonly T[], n: number): T[] {
  const copy = [...list];
  const out: T[] = [];
  while (out.length < n && copy.length > 0) out.push(copy.splice(Math.floor(rng() * copy.length), 1)[0]);
  return out;
}

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function slugify(text: string): string {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function titleCase(text: string): string {
  return text.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1));
}

const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

// ---------- Value pools (all invented) ----------

interface Geo {
  name: string;
  cities: string[];
}

const GEO: Record<string, Geo> = {
  PE: { name: 'Peru', cities: ['Lima', 'Arequipa', 'Trujillo', 'Cusco', 'Piura', 'Chiclayo', 'Huancayo'] },
  MX: { name: 'Mexico', cities: ['Ciudad de México', 'Guadalajara', 'Monterrey', 'Puebla', 'Querétaro'] },
  CO: { name: 'Colombia', cities: ['Bogotá', 'Medellín', 'Cali', 'Barranquilla'] },
  CL: { name: 'Chile', cities: ['Santiago', 'Valparaíso', 'Concepción'] },
  AR: { name: 'Argentina', cities: ['Buenos Aires', 'Córdoba', 'Rosario'] },
  EC: { name: 'Ecuador', cities: ['Quito', 'Guayaquil'] },
  BO: { name: 'Bolivia', cities: ['La Paz', 'Santa Cruz de la Sierra'] },
  UY: { name: 'Uruguay', cities: ['Montevideo'] },
  PY: { name: 'Paraguay', cities: ['Asunción'] },
  CR: { name: 'Costa Rica', cities: ['San José'] },
  PA: { name: 'Panama', cities: ['Ciudad de Panamá'] },
  DO: { name: 'Dominican Republic', cities: ['Santo Domingo'] },
  BR: { name: 'Brazil', cities: ['São Paulo', 'Río de Janeiro'] },
  ES: { name: 'Spain', cities: ['Madrid', 'Barcelona'] },
  US: { name: 'United States', cities: ['Austin', 'Miami', 'New York'] },
};

const DEFAULT_COUNTRIES: [string, number][] = [
  ['PE', 50],
  ['MX', 12],
  ['CO', 10],
  ['CL', 8],
  ['AR', 6],
  ['ES', 4],
  ['US', 4],
  ['EC', 3],
  ['BR', 3],
];

function geoOf(code: string): Geo {
  return GEO[code.toUpperCase()] ?? { name: code, cities: ['Ciudad Ejemplo'] };
}

const LEGAL_SUFFIX: Record<string, string[]> = {
  PE: ['S.A.C.', 'S.A.', 'E.I.R.L.'],
  MX: ['S.A. de C.V.', 'S.A.P.I.'],
  CO: ['S.A.S.'],
  CL: ['SpA', 'Ltda.'],
  AR: ['S.A.', 'S.R.L.'],
  ES: ['S.L.', 'S.A.'],
  US: ['Inc.', 'LLC'],
};

interface Industry {
  en: string;
  sector: string;
}

const INDUSTRIES: Industry[] = [
  { en: 'Retail', sector: 'Retail' },
  { en: 'Banking', sector: 'Finanzas' },
  { en: 'Mining', sector: 'Minera' },
  { en: 'Hospitals and Health Care', sector: 'Salud' },
  { en: 'Software Development', sector: 'Software' },
  { en: 'Telecommunications', sector: 'Telecom' },
  { en: 'Education', sector: 'Educación' },
  { en: 'Insurance', sector: 'Seguros' },
  { en: 'Logistics and Supply Chain', sector: 'Logística' },
  { en: 'Food and Beverage Manufacturing', sector: 'Alimentos' },
  { en: 'Construction', sector: 'Construcciones' },
  { en: 'Utilities', sector: 'Energía' },
  { en: 'Business Consulting and Services', sector: 'Consultores' },
  { en: 'Advertising Services', sector: 'Marketing' },
  { en: 'Farming', sector: 'Agroindustrial' },
  { en: 'IT Services and IT Consulting', sector: 'Tecnología' },
];

// Invented stems: none of them is a brand.
const NAME_STEMS = [
  'Altavia', 'Cumbrera', 'Norvalle', 'Selvamar', 'Vientosur', 'Marejada', 'Piedralta', 'Lomasol', 'Tierramar', 'Cerrobello',
  'Arenalto', 'Quebradasol', 'Rioclaro', 'Valleverde', 'Costanera', 'Puertoseco', 'Miradora', 'Pampalta', 'Sierramar', 'Brisanorte',
];

const FIRST_NAMES = ['Lucía', 'Mateo', 'Valentina', 'Diego', 'Camila', 'Sebastián', 'Renata', 'Andrés', 'Mariana', 'Joaquín', 'Fernanda', 'Gabriel', 'Daniela', 'Rodrigo', 'Paula', 'Iván'];
const LAST_NAMES = ['Quispe', 'Huamán', 'Flores', 'Rojas', 'Mendoza', 'Vargas', 'Castillo', 'Paredes', 'Salazar', 'Ramírez', 'Torres', 'Chávez', 'Delgado', 'Núñez', 'Campos', 'Cárdenas'];

const TECH_NAMES: Record<string, string> = {
  python: 'Python',
  sql: 'SQL',
  'power-bi': 'Power BI',
  excel: 'Excel',
  aws: 'AWS',
  azure: 'Azure',
  sap: 'SAP',
  java: 'Java',
  javascript: 'JavaScript',
  tableau: 'Tableau',
  typescript: 'TypeScript',
  react: 'React',
  'node-js': 'Node.js',
  docker: 'Docker',
  kubernetes: 'Kubernetes',
  git: 'Git',
  spark: 'Apache Spark',
  airflow: 'Apache Airflow',
  snowflake: 'Snowflake',
  dbt: 'dbt',
  looker: 'Looker',
  jira: 'Jira',
  scrum: 'Scrum',
  'google-analytics': 'Google Analytics',
};

type Family = 'data' | 'software' | 'general';

const FAMILY_TECH: Record<Family, string[]> = {
  data: ['python', 'sql', 'power-bi', 'tableau', 'excel', 'spark', 'airflow', 'aws', 'azure', 'snowflake', 'dbt', 'looker'],
  software: ['javascript', 'typescript', 'react', 'node-js', 'java', 'docker', 'kubernetes', 'git', 'aws', 'sql'],
  general: ['excel', 'sap', 'sql', 'power-bi', 'azure', 'aws', 'jira', 'scrum', 'google-analytics'],
};

const FAMILY_KEYWORDS: Record<Family, string[]> = {
  data: ['analisis-de-datos', 'reporting', 'visualizacion-de-datos', 'modelado-de-datos', 'etl'],
  software: ['desarrollo-de-software', 'api-rest', 'integracion-continua', 'metodologias-agiles'],
  general: ['gestion-de-proyectos', 'trabajo-en-equipo', 'reporting', 'mejora-continua'],
};

/** How each role keyword (see ROLE_FAMILIES) reads as a job title. */
const TITLE_DISPLAY: Record<string, string[]> = {
  'data analyst': ['Data Analyst', 'Analista de Datos'],
  'analista de datos': ['Analista de Datos', 'Data Analyst'],
  'data engineer': ['Data Engineer', 'Ingeniero de Datos'],
  'ingeniero de datos': ['Ingeniero de Datos', 'Data Engineer'],
  'data scientist': ['Data Scientist', 'Científico de Datos'],
  'cientifico de datos': ['Científico de Datos', 'Data Scientist'],
  'business intelligence': ['Analista de Business Intelligence', 'BI Developer'],
  'bi analyst': ['BI Analyst', 'Analista BI'],
  'software engineer': ['Software Engineer', 'Ingeniero de Software'],
  developer: ['Software Developer', 'Desarrollador de Software'],
  desarrollador: ['Desarrollador Backend', 'Desarrollador Full Stack'],
  programador: ['Programador Backend', 'Programador Web'],
  'full stack': ['Desarrollador Full Stack', 'Full Stack Developer'],
  backend: ['Desarrollador Backend', 'Backend Engineer'],
  frontend: ['Desarrollador Frontend', 'Frontend Engineer'],
  'project manager': ['Project Manager', 'Jefe de Proyectos'],
  'jefe de proyectos': ['Jefe de Proyectos', 'Project Manager'],
  'scrum master': ['Scrum Master'],
  pmo: ['Analista PMO', 'PMO Manager'],
  'product owner': ['Product Owner'],
  ciberseguridad: ['Analista de Ciberseguridad', 'Especialista en Ciberseguridad'],
  cybersecurity: ['Cybersecurity Analyst', 'Analista de Ciberseguridad'],
  docente: ['Docente', 'Docente de Posgrado'],
  instructor: ['Instructor', 'Instructor de Capacitación'],
  'e-learning': ['Diseñador de E-learning', 'Especialista en E-learning'],
  'analista financiero': ['Analista Financiero', 'Financial Analyst'],
  contador: ['Contador', 'Contador Senior'],
  'ingeniero de minas': ['Ingeniero de Minas', 'Mining Engineer'],
  'recursos humanos': ['Analista de Recursos Humanos', 'Business Partner de RR. HH.'],
  recruiter: ['Recruiter', 'Reclutador'],
  'marketing digital': ['Analista de Marketing Digital', 'Digital Marketing Specialist'],
  logistica: ['Analista de Logística', 'Coordinador de Logística'],
  'supply chain': ['Supply Chain Analyst', 'Analista de Cadena de Suministro'],
};

const GENERIC_TITLES = [
  'Analista de Datos', 'Desarrollador Backend', 'Jefe de Proyectos', 'Analista Financiero', 'Ejecutivo Comercial', 'Coordinador de Operaciones',
  'Especialista en Marketing Digital', 'Ingeniero de Procesos', 'Asistente Administrativo', 'Analista de Recursos Humanos', 'Data Engineer', 'Product Owner',
];

const SENIORITY_SUFFIX: Record<string, string> = { junior: ' Jr.', mid_level: ' Semi Sr.', senior: ' Sr.', staff: ' Lead' };

const SOURCE_HOSTS = ['pe.computrabajo.com', 'pe.indeed.com', 'boards.greenhouse.io', 'jobs.lever.co', 'www.bumeran.com.pe', 'empleos.example'];

const TECH_CATEGORIES = ['Analytics', 'Cloud', 'Database', 'Programming Language', 'Business Intelligence', 'Productivity'];

// ---------- Entities ----------

interface Company {
  name: string;
  slug: string;
  domain: string;
  industry: Industry;
  cc: string;
  city: string;
  employees: number;
  founded: number;
  recruiting: boolean;
}

interface Person {
  first: string;
  last: string;
  full: string;
  slug: string;
}

interface Tech {
  slug: string;
  name: string;
  category: string;
}

interface Ent {
  company?: Company;
  person?: Person;
  tech?: Tech;
  countryCode?: string;
}

interface CompanyOpts {
  countries?: string[];
  sizeMin?: number;
  sizeMax?: number;
  industries?: string[];
  names?: string[];
  domains?: string[];
  agency?: boolean | null;
}

function makeCompany(rng: Rng, opts: CompanyOpts = {}): Company {
  const cc = opts.countries?.length ? pick(rng, opts.countries).toUpperCase() : weighted(rng, DEFAULT_COUNTRIES);
  const wanted = opts.industries?.length ? pick(rng, opts.industries) : null;
  const industry = INDUSTRIES.find((i) => wanted && i.en.toLowerCase() === wanted.toLowerCase()) ?? (wanted ? { en: wanted, sector: titleCase(wanted.split(/\s+/)[0]) } : pick(rng, INDUSTRIES));
  const suffix = pick(rng, LEGAL_SUFFIX[cc] ?? ['S.A.']);
  const name = opts.names?.length ? pick(rng, opts.names) : `${pick(rng, NAME_STEMS)} ${industry.sector} ${suffix}`;
  const slug = slugify(name.replace(/\s(s\.a\.c\.|s\.a\.|s\.a\.s\.|s\.l\.|spa|ltda\.|inc\.|llc|e\.i\.r\.l\.|s\.r\.l\.|s\.a\. de c\.v\.|s\.a\.p\.i\.)$/i, '')) || 'empresa';
  const lo = opts.sizeMin ?? 10;
  const hi = Math.max(lo, opts.sizeMax ?? (opts.sizeMin ? opts.sizeMin * 6 : 20000));
  return {
    name,
    slug,
    domain: opts.domains?.length ? pick(rng, opts.domains) : `${slug}.example`,
    industry,
    cc,
    city: pick(rng, geoOf(cc).cities),
    employees: Math.min(hi, Math.max(lo, logUniform(rng, Math.max(lo, 1), Math.max(hi, 2)))),
    founded: int(rng, 1965, 2021),
    recruiting: opts.agency ?? rng() < 0.08,
  };
}

function makePerson(rng: Rng): Person {
  const first = pick(rng, FIRST_NAMES);
  const last = `${pick(rng, LAST_NAMES)} ${pick(rng, LAST_NAMES)}`;
  return { first, last, full: `${first} ${last}`, slug: slugify(`${first}-${last}`) };
}

function emailOf(person: Person, domain: string): string {
  const lastName = slugify(person.last.split(' ')[0]);
  return `${slugify(person.first)}.${lastName}@${domain}`;
}

function phone(rng: Rng): string {
  return `+51 900 000 0${String(int(rng, 10, 99))}`;
}

function sizeRange(n: number): string {
  if (n <= 10) return '1-10';
  if (n <= 50) return '11-50';
  if (n <= 200) return '51-200';
  if (n <= 500) return '201-500';
  if (n <= 1000) return '501-1000';
  if (n <= 5000) return '1001-5000';
  if (n <= 10000) return '5001-10000';
  return '10001+';
}

function readableAmount(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${Math.round(n / 1e6)}M`;
  return `${Math.round(n / 1e3)}K`;
}

// ---------- Request facts ----------

type Facts = Map<string, unknown[]>;

function normalizeFactKey(key: string): string {
  const last = key.split('.').pop() ?? key;
  return last.toLowerCase().replace(/_(or|in|not_in)$/, '');
}

/** Every named value of a request, flattened: `{ company_name: 'X' }`, `{ field: 'a.name', value: 'X' }` and nested objects all land in one map. */
function collectFacts(value: unknown, out: Facts, hint?: string): Facts {
  const push = (key: string, items: unknown[]) => {
    const k = normalizeFactKey(key);
    out.set(k, [...(out.get(k) ?? []), ...items]);
  };
  if (Array.isArray(value)) {
    const scalars = value.filter((v) => ['string', 'number'].includes(typeof v));
    if (hint && scalars.length > 0) push(hint, scalars);
    for (const v of value) if (v !== null && typeof v === 'object') collectFacts(v, out);
  } else if (value !== null && typeof value === 'object') {
    const obj = value as Rec;
    if (typeof obj.field === 'string' && 'value' in obj) {
      const v = obj.value;
      push(obj.field, Array.isArray(v) ? v.filter((x) => ['string', 'number'].includes(typeof x)) : ['string', 'number'].includes(typeof v) ? [v] : []);
    }
    for (const [k, v] of Object.entries(obj)) {
      if (['string', 'number'].includes(typeof v)) push(k, [v]);
      else collectFacts(v, out, k);
    }
  }
  return out;
}

const FACT_GROUPS = {
  name: ['company_name', 'company_names', 'names', 'name', 'company', 'current_company_name', 'legal_name', 'employer'],
  domain: ['company_domain', 'domain', 'domains', 'primary_domain', 'website', 'company_website_domain', 'domain_name'],
  country: ['country', 'hq_country', 'country_code', 'job_country_code', 'company_country_code'],
  title: ['title', 'job_title', 'current_role_title', 'role', 'role_search', 'keyword', 'keyword_boolean', 'headline'],
  query: ['query'],
  first: ['first_name'],
  last: ['last_name'],
} as const;

// ---------- Generation context ----------

interface Hooks {
  before?: (index: number, ctx: Ctx) => void;
  after?: (item: Rec, index: number, ctx: Ctx) => void;
  finish?: (items: Rec[], ctx: Ctx) => void;
}

interface Ctx {
  spec: Schema;
  rng: Rng;
  now: number;
  req: Rec;
  facts: Facts;
  /** What a bare `name` means in this operation. */
  entity: 'company' | 'person';
  listPath: string | null;
  count: number;
  index: number;
  single: boolean;
  ent: Ent;
  stack: string[];
  hooks: Hooks | null;
}

function fact(ctx: Ctx, group: keyof typeof FACT_GROUPS): string | undefined {
  for (const name of FACT_GROUPS[group]) {
    const values = ctx.facts.get(name);
    if (!values || values.length === 0) continue;
    const chosen = values.length > 1 ? values[ctx.index % values.length] : ctx.single || ctx.index === 0 ? values[0] : undefined;
    if (chosen !== undefined) return String(chosen);
  }
  return undefined;
}

function companyOf(ctx: Ctx): Company {
  if (!ctx.ent.company) {
    const name = fact(ctx, 'name');
    const domain = fact(ctx, 'domain');
    const code = fact(ctx, 'country');
    ctx.ent.company = makeCompany(ctx.rng, {
      names: name ? [name] : undefined,
      domains: domain ? [domain.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]] : undefined,
      countries: code && /^[A-Za-z]{2}$/.test(code) ? [code] : undefined,
    });
  }
  return ctx.ent.company;
}

function personOf(ctx: Ctx): Person {
  if (!ctx.ent.person) {
    const person = makePerson(ctx.rng);
    const first = fact(ctx, 'first');
    const last = fact(ctx, 'last');
    if (first) person.first = first;
    if (last) person.last = last;
    person.full = `${person.first} ${person.last}`;
    person.slug = slugify(person.full);
    ctx.ent.person = person;
  }
  return ctx.ent.person;
}

function techOf(ctx: Ctx): Tech {
  if (!ctx.ent.tech) {
    const slug = pick(ctx.rng, Object.keys(TECH_NAMES));
    ctx.ent.tech = { slug, name: TECH_NAMES[slug], category: pick(ctx.rng, TECH_CATEGORIES) };
  }
  return ctx.ent.tech;
}

function countryCodeOf(ctx: Ctx): string {
  const fromRequest = fact(ctx, 'country');
  if (fromRequest && /^[A-Za-z]{2}$/.test(fromRequest)) return fromRequest.toUpperCase();
  return ctx.ent.countryCode ?? companyOf(ctx).cc;
}

function queryWords(ctx: Ctx): string[] {
  const q = fact(ctx, 'query');
  if (!q) return [];
  const stop = new Set(['companies', 'company', 'empresas', 'empresa', 'in', 'en', 'de', 'the', 'and', 'y', 'with', 'con', 'that', 'for', 'para', 'of', 'a']);
  return q
    .toLowerCase()
    .split(/[^a-záéíóúñ0-9]+/)
    .filter((w) => w.length > 2 && !stop.has(w))
    .slice(0, 4);
}

// ---------- Scalars chosen by field name ----------

function valueTypeOf(s: Schema): string | undefined {
  const list: string[] = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];
  return list.find((t) => t !== 'null') ?? (s.properties ? 'object' : s.items ? 'array' : undefined);
}

function nameKind(path: string[], ctx: Ctx): 'company' | 'person' | 'tech' | 'school' {
  const p = path.join('.').toLowerCase();
  if (/technolog|tech_|tools/.test(p)) return 'tech';
  if (/school|educat|universit|institution/.test(p)) return 'school';
  if (/compan|organi|employer|customer|similar|affiliated/.test(p)) return 'company';
  if (/hiring|manager|person|employee|follower|student|author|people|member|founder|recruiter|contact/.test(p)) return 'person';
  return ctx.entity;
}

function numberFor(k: string, type: 'integer' | 'number', ctx: Ctx): number {
  const { rng } = ctx;
  const decimals = type === 'number' ? 100 : 1;
  if (/year/.test(k)) return /grad|start|end/.test(k) ? int(rng, 2005, 2024) : int(rng, 1985, 2022);
  if (/latitude/.test(k)) return Math.round((-12 + rng() * 4) * 1e4) / 1e4;
  if (/longitude/.test(k)) return Math.round((-77 + rng() * 3) * 1e4) / 1e4;
  if (/employee|headcount/.test(k)) return logUniform(rng, 10, 20000);
  if (/follower|connection/.test(k)) return logUniform(rng, 200, 500000);
  if (/salary|compensation|pay$/.test(k)) return int(rng, 12000, 90000);
  if (/revenue/.test(k)) return logUniform(rng, 1e6, 5e8);
  if (/funding|raised|valuation|amount/.test(k)) return logUniform(rng, 1e5, 5e7);
  if (/score|confidence|similarity|probability|ratio|rate|percent/.test(k)) return type === 'integer' ? int(rng, 50, 99) : Math.round((0.5 + rng() * 0.49) * 100) / 100;
  if (/(^|_)id$/.test(k)) return int(rng, 100000, 999999999);
  if (/rank/.test(k)) return int(rng, 1, 500000);
  if (/count|total|num_|number_of|quantity|jobs|size/.test(k)) return int(rng, 1, 300);
  if (/page|offset/.test(k)) return 0;
  return type === 'integer' ? int(rng, 1, 100) : Math.round(rng() * 100000) / decimals;
}

function stringFor(k: string, s: Schema, path: string[], ctx: Ctx): string {
  const { rng } = ctx;
  const p = path.join('.').toLowerCase();

  if (s.format === 'date-time' || /(_at|timestamp|discovered|created|updated|modified)$/.test(k)) return new Date(ctx.now - rng() * 60 * DAY_MS).toISOString();
  if (s.format === 'date' || /(^|_)(date|posted)/.test(k)) return isoDate(ctx.now - rng() * 60 * DAY_MS);
  if (/(^|_)id$|internal_id|^(public_identifier|vanity_id|universal_name_id|username|handle)$/.test(k)) return `ejemplo-${int(rng, 100000, 999999).toString(36)}`;
  if (/email/.test(k)) return emailOf(personOf(ctx), companyOf(ctx).domain);
  if (/phone|mobile|telephone/.test(k)) return phone(rng);
  if (/linkedin|profile_url|profile_link|public_url|social/.test(k)) {
    return /compan|organi|school|employer/.test(p) || (ctx.entity === 'company' && !/person|profile|employee|hiring/.test(p))
      ? `https://example.com/empresa/${companyOf(ctx).slug}`
      : `https://example.com/perfil/${personOf(ctx).slug}`;
  }
  if (/(logo|image|picture|pic_url|photo|avatar|cover)/.test(k)) return `https://example.com/img/${companyOf(ctx).slug}.png`;
  if (/website/.test(k)) return `https://${companyOf(ctx).domain}`;
  if (/(^|_)(url|link|uri|href)$|apply_url|api_url|page_url/.test(k) || s.format === 'uri') return `https://example.com/ejemplo/${int(rng, 1000, 999999)}`;
  if (/(^|_)(domain|primary_domain|company_domain|domain_name|website_domain)$|^domains?$/.test(k)) return companyOf(ctx).domain;
  if (/^(company|employer|organization|organisation|org|company_name|legal_name|current_company|current_company_name|employer_name)$/.test(k)) return companyOf(ctx).name;
  if (/^(first_name|given_name)$/.test(k)) return personOf(ctx).first;
  if (/^(last_name|family_name|surname)$/.test(k)) return personOf(ctx).last;
  if (/^(full_name|person_name|author|author_name)$/.test(k)) return personOf(ctx).full;
  if (k === 'name') {
    const kind = nameKind(path, ctx);
    if (kind === 'person') return personOf(ctx).full;
    if (kind === 'tech') return techOf(ctx).name;
    if (kind === 'school') return `Universidad ${pick(rng, NAME_STEMS)}`;
    return companyOf(ctx).name;
  }
  if (/(^|_)(title|job_title|occupation|role|position|current_title|current_role_title)$/.test(k)) {
    const wanted = fact(ctx, 'title');
    return wanted ? titleCase(wanted) : pick(rng, GENERIC_TITLES);
  }
  if (k === 'headline') return `${pick(rng, GENERIC_TITLES)} en ${companyOf(ctx).name}`;
  if (/(^|_)(city|hq_city|locality)$/.test(k) || /admin2/.test(k)) return ctx.ent.company && /compan|hq/.test(p) ? ctx.ent.company.city : pick(rng, geoOf(countryCodeOf(ctx)).cities);
  if (/(^|_)(state|region|province|hq_state)$|admin1_name/.test(k)) return pick(rng, geoOf(countryCodeOf(ctx)).cities);
  if (/country_code|admin1_code|iso/.test(k)) return countryCodeOf(ctx);
  if (/(^|_)(country|hq_country|country_name|country_full_name)$/.test(k)) return geoOf(countryCodeOf(ctx)).name;
  if (/location|geography|^hq$|display_name/.test(k)) return `${pick(rng, geoOf(countryCodeOf(ctx)).cities)}, ${geoOf(countryCodeOf(ctx)).name}`;
  if (/industr|sector/.test(k)) {
    const words = queryWords(ctx);
    return words.length > 0 ? titleCase(words[0]) : companyOf(ctx).industry.en;
  }
  if (/(description|summary|about|bio|tagline|overview|snippet)/.test(k)) {
    const co = companyOf(ctx);
    const words = queryWords(ctx);
    const topic = words.length > 0 ? ` relacionada con ${words.join(' ')}` : '';
    return `Texto sintético: ${co.name} es una empresa ficticia del sector ${co.industry.sector.toLowerCase()}${topic}, con sede en ${co.city}.`;
  }
  if (/seniority|experience_level/.test(k)) return weighted(rng, [['junior', 30], ['mid_level', 35], ['senior', 25], ['staff', 7], ['c_level', 3]]);
  if (/employment_type|employment_status|job_type/.test(k)) return weighted(rng, [['full_time', 80], ['contract', 8], ['part_time', 7], ['internship', 5]]);
  if (/slug/.test(k)) return /technolog|tech_/.test(p) ? techOf(ctx).slug : companyOf(ctx).slug;
  if (/category/.test(k)) return /technolog/.test(p) ? techOf(ctx).category : pick(rng, TECH_CATEGORIES);
  if (/currency/.test(k)) return 'USD';
  if (/language/.test(k)) return 'Español';
  if (/postal|zip/.test(k)) return String(int(rng, 10000, 99999));
  if (/confidence/.test(k)) return pick(rng, ['low', 'medium', 'high']);
  if (/employee_count_range|size_range|headcount_range/.test(k)) return sizeRange(logUniform(rng, 5, 20000));
  if (/continent/.test(k)) return 'South America';
  if (/state_code/.test(k)) return geoOf(countryCodeOf(ctx)).cities[0].slice(0, 2).toUpperCase();
  if (/profile_name|permalink/.test(k)) return companyOf(ctx).slug;
  if (/company_type|ownership/.test(k)) return pick(rng, ['Privately Held', 'Public Company', 'Partnership']);
  if (/(^|_)status$/.test(k)) return 'active';
  return 'Texto de ejemplo';
}

function listFor(k: string, itemType: string | undefined, path: string[], ctx: Ctx): unknown[] {
  const { rng } = ctx;
  const p = path.join('.').toLowerCase();
  if (itemType === 'integer' || itemType === 'number') return sample(rng, [1, 2, 3, 4, 5, 6], int(rng, 1, 3));
  if (/technolog|tech_stack|tools|skill|slug/.test(k)) {
    const slugs = sample(rng, FAMILY_TECH[pick(rng, ['data', 'software', 'general'] as Family[])], int(rng, 2, 5));
    return /slug/.test(k) ? slugs : slugs.map((s) => TECH_NAMES[s]);
  }
  if (/keyword|tag/.test(k)) return sample(rng, [...FAMILY_KEYWORDS.data, ...FAMILY_KEYWORDS.software], int(rng, 2, 4));
  if (/industr|categor/.test(k)) return [companyOf(ctx).industry.en];
  if (/country_codes?$/.test(k)) return [countryCodeOf(ctx)];
  if (/countries/.test(k)) return [geoOf(countryCodeOf(ctx)).name];
  if (/cities/.test(k)) return [companyOf(ctx).city];
  if (/email/.test(k)) return [emailOf(personOf(ctx), companyOf(ctx).domain)];
  if (/phone|numbers?$/.test(k)) return [phone(rng)];
  if (/domain/.test(k)) return [companyOf(ctx).domain];
  if (/language/.test(k)) return ['Español', 'Inglés'];
  if (/employment_status/.test(k)) return ['full_time'];
  if (/investor/.test(k)) return ['Fondo Ejemplo I', 'Capital Andino Ejemplo'];
  if (/specialit|market/.test(k)) return sample(rng, ['Analítica', 'Consultoría', 'Logística', 'Tecnología', 'Servicios financieros'], int(rng, 1, 3));
  if (/continent/.test(k)) return ['South America'];
  if (/title|role/.test(k) && !/compan/.test(p)) return sample(rng, GENERIC_TITLES, int(rng, 1, 3));
  return Array.from({ length: int(rng, 1, 3) }, (_, i) => `Texto de ejemplo ${i + 1}`);
}

function scalar(key: string, s: Schema, path: string[], ctx: Ctx): unknown {
  const k = key.toLowerCase();
  const type = valueTypeOf(s);
  // Paging cursors are empty: a synthetic response is a single page.
  if (/^(next_page|next_cursor|next_page_no|next_page_api_url|previous_page_no|previous_page_api_url|update_url|cursor)$/.test(k)) return null;

  if (Array.isArray(s.enum) && s.enum.length > 0) {
    if (/total_count_relation/.test(k) && s.enum.includes('eq')) return 'eq';
    return pick(ctx.rng, s.enum as unknown[]);
  }
  if (type === 'boolean') return /blurred|recruiting|deprecated|closed/.test(k) ? false : ctx.rng() < 0.4;
  if (type === 'integer' || type === 'number') {
    const n = numberFor(k, type, ctx);
    return typeof s.minimum === 'number' && n < s.minimum ? s.minimum : n;
  }
  if (type === 'string') return stringFor(k, s, path, ctx);
  return null;
}

// ---------- Schema walk ----------

const MAX_DEPTH = 7;

function build(node: Schema | undefined, key: string, path: string[], ctx: Ctx, depth: number): unknown {
  if (!node || typeof node !== 'object') return null;
  const r = resolveNode(ctx.spec, node, ctx.stack);
  if (!r) return null;
  const s = r.schema;
  const here: Ctx = { ...ctx, stack: r.stack };

  const variants: Schema[] | undefined = Array.isArray(s.anyOf) ? s.anyOf : Array.isArray(s.oneOf) ? s.oneOf : undefined;
  if (variants) {
    const real = variants.filter((v) => !isNullSchema(v));
    return real.length === 0 ? null : build(real[0], key, path, here, depth);
  }

  const type = valueTypeOf(s);
  if (type === 'object') {
    if (depth >= MAX_DEPTH) return null;
    const out: Rec = {};
    for (const [name, prop] of Object.entries<Schema>(s.properties ?? {})) out[name] = build(prop, name, [...path, name], here, depth + 1);
    return out;
  }
  if (type === 'array') return buildArray(s, key, path, here, depth);
  return scalar(key, s, path, ctx);
}

function buildArray(s: Schema, key: string, path: string[], ctx: Ctx, depth: number): unknown[] {
  if (!s.items) return [];
  const ri = resolveNode(ctx.spec, s.items, ctx.stack);
  if (!ri) return [];
  let item = ri.schema;
  const variants: Schema[] | undefined = Array.isArray(item.anyOf) ? item.anyOf : Array.isArray(item.oneOf) ? item.oneOf : undefined;
  if (variants) item = resolveNode(ctx.spec, variants.find((v) => !isNullSchema(v)) ?? {}, ri.stack)?.schema ?? {};
  const itemType = valueTypeOf(item);

  if (itemType !== 'object') return listFor(key.toLowerCase(), itemType, path, ctx);

  const isMain = ctx.listPath !== null && path.join('.') === ctx.listPath;
  if (depth >= MAX_DEPTH) return [];
  const n = isMain ? ctx.count : depth <= 2 ? int(ctx.rng, 1, 2) : 1;
  const items: Rec[] = [];
  for (let i = 0; i < n; i++) {
    const child: Ctx = {
      ...ctx,
      stack: ctx.stack,
      index: isMain ? i : ctx.index,
      ent: isMain ? {} : { ...ctx.ent, person: undefined, tech: undefined },
      hooks: isMain ? ctx.hooks : null,
    };
    if (isMain) child.hooks?.before?.(i, child);
    const built = build(s.items, key, path, child, depth + 1);
    const rec = (built !== null && typeof built === 'object' ? built : {}) as Rec;
    if (isMain) child.hooks?.after?.(rec, i, child);
    items.push(rec);
  }
  if (isMain) ctx.hooks?.finish?.(items, ctx);
  return items;
}

// ---------- Response shape of an operation ----------

const TS_ENDPOINT = { jobs: '/v1/jobs/search', companies: '/v1/companies/search' } as const;

const KNOWN_LISTS = new Set([
  'data', 'companies', 'profiles', 'job_listings', 'jobs', 'results', 'employees', 'students', 'followers', 'posts', 'suggestions',
  'customers', 'buckets', 'endpoints', 'job', 'items', 'records', 'people', 'listings', 'matches', 'organizations',
]);

function deref(spec: Schema, node: Schema | undefined): Schema {
  return (node && resolveNode(spec, node, [])?.schema) ?? {};
}

function responseSchema(spec: Schema | null, target: ScenarioTarget): Schema | undefined {
  if (!spec) return undefined;
  const op: Schema | undefined = target.kind === 'theirstack' ? spec.paths?.[TS_ENDPOINT[target.mode]]?.post : spec.paths?.[target.path]?.[target.method];
  const responses: Schema = op?.responses ?? {};
  const code = Object.keys(responses)
    .filter((c) => /^2\d\d$/.test(c))
    .sort()[0];
  return code ? deref(spec, responses[code])?.content?.['application/json']?.schema : undefined;
}

function rootOf(spec: Schema | null, target: ScenarioTarget): Schema | null {
  const schema = responseSchema(spec, target);
  if (!spec || !schema) return null;
  let root = deref(spec, schema);
  const variants: Schema[] | undefined = root.anyOf ?? root.oneOf;
  if (variants) root = deref(spec, variants.find((v) => !isNullSchema(v)));
  return root;
}

/** First property of the response that is a list of records ("data", "companies", "results"...). */
function listKeyOf(spec: Schema, root: Schema): string | null {
  for (const [name, raw] of Object.entries<Schema>(root.properties ?? {})) {
    if (!KNOWN_LISTS.has(name)) continue;
    const prop = deref(spec, raw);
    const variants: Schema[] | undefined = prop.anyOf ?? prop.oneOf;
    const list = variants ? deref(spec, variants.find((v) => !isNullSchema(v))) : prop;
    if (list.type === 'array' && valueTypeOf(deref(spec, list.items)) === 'object') return name;
  }
  return null;
}

const LIMIT_KEYS = ['limit', 'page_size', 'pagesize', 'per_page', 'size', 'max_results', 'num_results', 'count'];

function limitOf(request: Rec): number | null {
  for (const key of LIMIT_KEYS) {
    const v = request[key];
    if (typeof v === 'number' && Number.isFinite(v)) return Math.min(MAX_RECORDS, Math.max(0, Math.round(v)));
  }
  return null;
}

function identifiersIn(request: Rec): number {
  let best = 0;
  for (const v of Object.values(request)) if (Array.isArray(v) && v.every((x) => typeof x !== 'object')) best = Math.max(best, v.length);
  return Math.min(MAX_RECORDS, best);
}

export interface SyntheticPlan {
  /** How many records the response will carry. */
  count: number;
  /** Property of the response that holds the records; null for a single record or a list at the root. */
  listKey: string | null;
  /** The response is one record, not a list. */
  single: boolean;
  rootArray: boolean;
}

/** What `generateSynthetic` will produce for a request: used to tell the tester "Se generan N registros". */
export function planSynthetic(spec: Schema | null, target: ScenarioTarget, request: Rec): SyntheticPlan {
  const limit = limitOf(request);
  const root = rootOf(spec, target);
  if (!spec || !root) return { count: limit ?? DEFAULT_RECORDS, listKey: null, single: false, rootArray: false };
  if (root.type === 'array') return { count: Math.max(1, identifiersIn(request)), listKey: null, single: false, rootArray: true };
  const listKey = listKeyOf(spec, root);
  if (listKey) return { count: limit ?? DEFAULT_RECORDS, listKey, single: false, rootArray: false };
  return { count: 1, listKey: null, single: true, rootArray: false };
}

function operationEntity(target: ScenarioTarget): 'company' | 'person' {
  if (target.kind === 'theirstack') return 'company';
  return /person|profile|employee|student|follower|find\/company\/role|resolve\/(email|phone)|contact/.test(target.path) ? 'person' : 'company';
}

// ---------- Totals ----------

const TOTAL_KEYS = /^(total_results|total_count|total_result_count|total_companies|total_jobs|total_profiles|total_matches|result_count)$/;

function applyTotals(body: unknown, count: number, limit: number | null, rng: Rng) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return;
  const root = body as Rec;
  const total = limit !== null && limit > 0 && count >= limit ? Math.max(count, limit * int(rng, 2, 30) + int(rng, 0, limit)) : count;
  for (const holder of [root, root.metadata]) {
    if (holder === null || typeof holder !== 'object' || Array.isArray(holder)) continue;
    const rec = holder as Rec;
    for (const k of Object.keys(rec)) {
      if (TOTAL_KEYS.test(k)) rec[k] = total;
      else if (/^truncated_/.test(k)) rec[k] = 0;
    }
  }
}

// ---------- TheirStack: records that follow the search filters ----------

const strList = (req: Rec, key: string): string[] => (Array.isArray(req[key]) ? (req[key] as unknown[]).filter((v): v is string => typeof v === 'string') : []);
const numOf = (req: Rec, key: string): number | undefined => (typeof req[key] === 'number' && Number.isFinite(req[key]) ? (req[key] as number) : undefined);

function familyOfTitle(title: string): Family {
  const t = stripAccents(title).toLowerCase();
  if (/\bdat|\bbi\b|analytic|scien|cientif|intelligence/.test(t)) return 'data';
  if (/develop|desarroll|software|backend|frontend|full stack|program|engineer/.test(t)) return 'software';
  return 'general';
}

function buildTitle(rng: Rng, keywords: string[], seniority: string): string {
  let base: string;
  if (keywords.length > 0) {
    const kw = pick(rng, keywords);
    const known = TITLE_DISPLAY[stripAccents(kw).toLowerCase()] ?? TITLE_DISPLAY[kw.toLowerCase()];
    base = known ? pick(rng, known) : titleCase(kw);
  } else {
    base = pick(rng, GENERIC_TITLES);
  }
  if (base === 'Analista de Datos' && rng() < 0.3) base += ` de ${pick(rng, ['Marketing', 'Operaciones', 'Riesgos', 'Ventas'])}`;
  if (seniority === 'c_level') return `Head of ${base}`;
  return `${base}${SENIORITY_SUFFIX[seniority] ?? ''}`;
}

const SALARY_BASE: Record<string, [number, number]> = {
  junior: [8000, 20000],
  mid_level: [18000, 36000],
  senior: [32000, 60000],
  staff: [50000, 85000],
  c_level: [70000, 140000],
};

function assignExisting(target: Rec, values: Rec) {
  for (const [k, v] of Object.entries(values)) if (k in target) target[k] = v;
}

function companyOverlay(co: Company, rng: Rng, now: number): Rec {
  const geo = geoOf(co.cc);
  const funding = logUniform(rng, 1e5, 5e7);
  const revenue = logUniform(rng, 1e6, 5e8);
  return {
    id: co.slug,
    name: co.name,
    domain: co.domain,
    industry: co.industry.en,
    country: geo.name,
    country_code: co.cc,
    employee_count: co.employees,
    employee_count_range: sizeRange(co.employees),
    logo: `https://example.com/img/${co.slug}.png`,
    url: `https://${co.domain}`,
    linkedin_url: `https://example.com/empresa/${co.slug}`,
    is_recruiting_agency: co.recruiting,
    founded_year: co.founded,
    city: co.city,
    annual_revenue_usd: revenue,
    annual_revenue_usd_readable: readableAmount(revenue),
    total_funding_usd: funding,
    last_funding_round_date: isoDate(now - int(rng, 30, 900) * DAY_MS),
    last_funding_round_amount_readable: `$${readableAmount(Math.round(funding / 2))}`,
    long_description: `Texto sintético: ${co.name} es una empresa ficticia del sector ${co.industry.sector.toLowerCase()} con sede en ${co.city}.`,
    possible_domains: [co.domain],
    publicly_traded_symbol: null,
    publicly_traded_exchange: null,
    yc_batch: null,
  };
}

function jobDescription(title: string, co: Company, city: string, place: string, techs: string[], patterns: string[], seniority: string): string {
  const years = { junior: '0 a 2 años', mid_level: '2 a 5 años', senior: 'más de 5 años', staff: 'más de 7 años', c_level: 'más de 10 años' }[seniority] ?? '2 a 5 años';
  const modality = place === 'remote' ? 'modalidad remota' : place === 'hybrid' ? 'modalidad híbrida' : 'modalidad presencial';
  return [
    'Texto sintético: esta oferta es inventada para probar la interfaz.',
    `${co.name} busca un perfil de ${title} para su equipo en ${city} (${modality}).`,
    'Responsabilidades:\n- Diseñar y mantener reportes y modelos que apoyen las decisiones del negocio.\n- Trabajar con las áreas usuarias para entender sus necesidades.\n- Documentar procesos y presentar resultados.',
    `Requisitos:\n- Experiencia de ${years} en puestos similares.\n- Manejo de ${techs.map((t) => TECH_NAMES[t] ?? t).join(', ')}.${patterns.length > 0 ? `\n- Se valora experiencia en ${patterns.join(', ')}.` : ''}`,
  ].join('\n\n');
}

/** Country of a job: one of the countries the request asks for, otherwise a LATAM-weighted mix. */
function pickJobCountry(rng: Rng, req: Rec): string {
  const countries = strList(req, 'job_country_code_or').map((x) => x.toUpperCase());
  const excluded = new Set(strList(req, 'job_country_code_not').map((x) => x.toUpperCase()));
  const cc = countries.length > 0 ? pick(rng, countries) : weighted(rng, DEFAULT_COUNTRIES.filter(([code]) => !excluded.has(code)));
  return excluded.has(cc) ? 'PE' : cc;
}

function refineJob(job: Rec, i: number, c: Ctx, req: Rec) {
  const { rng } = c;
  const co = c.ent.company ?? companyOf(c);
  const cc = c.ent.countryCode ?? pickJobCountry(rng, req);
  const geo = geoOf(cc);
  const city = pick(rng, geo.cities);

  const wanted = strList(req, 'job_seniority_or');
  const seniority = wanted.length > 0 ? pick(rng, wanted) : weighted(rng, [['junior', 30], ['mid_level', 35], ['senior', 25], ['staff', 7], ['c_level', 3]]);

  const keywords = [...strList(req, 'job_title_or'), ...strList(req, 'job_title_pattern_or')];
  const title = buildTitle(rng, keywords, seniority);
  const family = familyOfTitle(title);

  let places = strList(req, 'workplace_types_or');
  if (req.remote === true) places = ['remote'];
  const place = places.length > 0 ? pick(rng, places) : weighted(rng, [['remote', 25], ['hybrid', 35], ['on_site', 40]]);

  const statuses = strList(req, 'employment_statuses_or');
  const status = statuses.length > 0 ? pick(rng, statuses) : weighted(rng, [['full_time', 80], ['contract', 8], ['part_time', 7], ['internship', 5]]);

  // Dates: inside the window the request asks for (relative to today).
  const maxAge = numOf(req, 'posted_at_max_age_days');
  const minAge = numOf(req, 'posted_at_min_age_days') ?? 0;
  let oldest = maxAge ?? 45;
  let newest = minAge;
  const gte = typeof req.posted_at_gte === 'string' ? Date.parse(req.posted_at_gte) : NaN;
  const lte = typeof req.posted_at_lte === 'string' ? Date.parse(req.posted_at_lte) : NaN;
  if (Number.isFinite(gte)) oldest = Math.min(oldest, Math.max(0, Math.floor((c.now - gte) / DAY_MS)));
  if (Number.isFinite(lte)) newest = Math.max(newest, Math.ceil((c.now - lte) / DAY_MS));
  if (newest > oldest) newest = oldest;
  const ageDays = int(rng, newest, oldest);
  const postedMs = c.now - ageDays * DAY_MS;
  const discoveredMs = Math.min(c.now, postedMs + int(rng, 0, 30) * 3_600_000);

  // Technologies: those the request asks for first, then the usual ones of the role family.
  const patterns = [...strList(req, 'job_description_pattern_or'), ...strList(req, 'job_description_contains_or')];
  const banned = new Set(strList(req, 'job_technology_slug_not'));
  const wantedTech = [...patterns.map(slugify), ...strList(req, 'job_technology_slug_or')].filter(Boolean);
  const techs = [...new Set([...wantedTech.slice(0, 3), ...sample(rng, FAMILY_TECH[family], int(rng, 3, 5))])].filter((t) => !banned.has(t)).slice(0, 6);

  // Salary: above the minimum when the request sets one.
  const [lo, hi] = SALARY_BASE[seniority] ?? SALARY_BASE.mid_level;
  const minSalary = numOf(req, 'min_salary_usd');
  const maxSalary = numOf(req, 'max_salary_usd');
  const hasSalary = minSalary !== undefined || rng() < 0.65;
  let salaryMin = Math.round(int(rng, lo, hi) / 1000) * 1000;
  if (minSalary !== undefined) salaryMin = Math.max(salaryMin, minSalary) + int(rng, 0, 6) * 1000;
  let salaryMax = salaryMin + int(rng, 2, 10) * 1000;
  if (maxSalary !== undefined && salaryMax > maxSalary) {
    salaryMax = maxSalary;
    salaryMin = Math.min(salaryMin, maxSalary);
  }
  const money = (n: number) => `US$ ${n.toLocaleString('es-PE')}`;

  // Source: the platforms the request names, otherwise a mix.
  const only = strList(req, 'url_domain_or');
  const notHosts = strList(req, 'url_domain_not');
  const hostPool = SOURCE_HOSTS.filter((h) => !notHosts.some((n) => h.endsWith(n)));
  const host = only.length > 0 ? `www.${pick(rng, only).replace(/^www\./, '')}` : pick(rng, hostPool.length > 0 ? hostPool : ['empleos.example']);
  const id = 1_000_000 + int(rng, 0, 8_000_000) + i;

  const patch: Rec = {
    id,
    job_title: title,
    normalized_title: stripAccents(title).toLowerCase().replace(/\./g, ''),
    url: `https://example.com/empleos/${id}`,
    final_url: `https://${co.domain}/empleos/${id}`,
    source_url: `https://${host}/ejemplo/empleo/${id}`,
    date_posted: isoDate(postedMs),
    discovered_at: new Date(discoveredMs).toISOString(),
    company: co.name,
    company_domain: co.domain,
    location: city,
    short_location: `${city}, ${cc}`,
    long_location: `${city}, ${geo.name}`,
    country: geo.name,
    country_code: cc,
    country_codes: [cc],
    countries: [geo.name],
    cities: [city],
    postal_code: String(int(rng, 10000, 99999)),
    remote: place === 'remote',
    hybrid: place === 'hybrid',
    seniority,
    employment_statuses: [status],
    technology_slugs: techs,
    keyword_slugs: [...new Set([...keywords.map(slugify).filter(Boolean), ...sample(rng, FAMILY_KEYWORDS[family], 2)])],
    description: jobDescription(title, co, city, place, techs, patterns, seniority),
    easy_apply: rng() < 0.4,
    reposted: false,
    date_reposted: null,
    closed_at: null,
    is_closed: false,
    matching_words: patterns,
    ...(hasSalary
      ? {
          salary_string: `${money(salaryMin)} - ${money(salaryMax)} al año`,
          salary_currency: 'USD',
          min_annual_salary: salaryMin,
          max_annual_salary: salaryMax,
          min_annual_salary_usd: salaryMin,
          max_annual_salary_usd: salaryMax,
          avg_annual_salary_usd: (salaryMin + salaryMax) / 2,
          min_salary: Math.round(salaryMin / 12),
          max_salary: Math.round(salaryMax / 12),
        }
      : {
          salary_string: null,
          salary_currency: null,
          min_annual_salary: null,
          max_annual_salary: null,
          min_annual_salary_usd: null,
          max_annual_salary_usd: null,
          avg_annual_salary_usd: null,
          min_salary: null,
          max_salary: null,
        }),
  };
  assignExisting(job, patch);
  if ('salary_period' in job) job.salary_period = hasSalary ? 'month' : null;
  if (job.company_object !== null && typeof job.company_object === 'object') {
    assignExisting(job.company_object as Rec, companyOverlay(co, rng, c.now));
  }
}

function tsCompanyOptions(kind: 'jobs' | 'companies', req: Rec): CompanyOpts {
  const type = req.company_type;
  return {
    countries: kind === 'companies' ? strList(req, 'company_country_code_or') : undefined,
    sizeMin: numOf(req, 'min_employee_count'),
    sizeMax: numOf(req, 'max_employee_count'),
    industries: strList(req, 'industry_or'),
    names: [...strList(req, 'company_name_or'), ...strList(req, 'company_name_case_insensitive_or')],
    domains: strList(req, 'company_domain_or'),
    agency: type === 'recruiting_agency' ? true : type === 'direct_employer' ? false : null,
  };
}

function sortBy(items: Rec[], req: Rec, fallback: Record<string, (r: Rec) => number | string | null>) {
  const order = Array.isArray(req.order_by) ? (req.order_by as Rec[]) : [];
  const first = order[0];
  if (!first || typeof first.field !== 'string') return;
  const read = fallback[first.field];
  if (!read) return;
  const dir = first.desc === false ? 1 : -1;
  items.sort((a, b) => {
    const x = read(a);
    const y = read(b);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x < y ? -1 : 1) * dir;
  });
}

function theirstackHooks(kind: 'jobs' | 'companies', req: Rec): Hooks {
  return {
    before: (_i, c) => {
      const jobFilters = kind === 'companies' && req.job_filters !== null && typeof req.job_filters === 'object' ? (req.job_filters as Rec) : req;
      const opts = tsCompanyOptions(kind, req);
      if (kind === 'jobs') {
        // The job is in one of the requested countries; its company too, unless the request names company countries.
        const cc = pickJobCountry(c.rng, jobFilters);
        opts.countries = strList(req, 'company_country_code_or').length > 0 ? strList(req, 'company_country_code_or') : [cc];
        c.ent.countryCode = cc;
      }
      c.ent.company = makeCompany(c.rng, opts);
      if (kind === 'companies') c.ent.countryCode = c.ent.company.cc;
    },
    after: (item, i, c) => {
      const co = c.ent.company ?? companyOf(c);
      if (kind === 'jobs') {
        refineJob(item, i, c, req);
        return;
      }
      assignExisting(item, companyOverlay(co, c.rng, c.now));
      const jobFilters = req.job_filters !== null && typeof req.job_filters === 'object' ? (req.job_filters as Rec) : {};
      const jobs = Array.isArray(item.jobs_found) ? (item.jobs_found as Rec[]) : [];
      const jobCtx: Ctx = { ...c, ent: { company: co, countryCode: co.cc } };
      // The jobs of a company are in the company's country, whatever the job filters say.
      const scoped = { ...jobFilters, job_country_code_or: [co.cc] };
      jobs.forEach((job, k) => refineJob(job, k, jobCtx, scoped));
      const techFilter = strList(req, 'company_technology_slug_or');
      const family = familyOfTitle(strList(jobFilters, 'job_title_or').join(' '));
      const slugs = [...new Set([...techFilter, ...sample(c.rng, FAMILY_TECH[family], int(c.rng, 3, 5))])];
      assignExisting(item, {
        technology_slugs: slugs,
        technology_names: slugs.map((s) => TECH_NAMES[s] ?? s),
        num_jobs_last_30_days: int(c.rng, Math.max(1, jobs.length), 120),
        num_jobs_found: Math.max(numOf(req, 'min_num_jobs_found') ?? 1, jobs.length, int(c.rng, jobs.length, 40)),
      });
      if ('num_jobs' in item) item.num_jobs = Math.max(Number(item.num_jobs_last_30_days) || 1, Number(item.num_jobs_found) || 1) * int(c.rng, 2, 6);
      const stages = strList(req, 'funding_stage_or');
      if (stages.length > 0 && 'funding_stage' in item) item.funding_stage = pick(c.rng, stages);
    },
    finish: (items) => {
      if (kind === 'jobs') {
        sortBy(items, req, {
          date_posted: (r) => (typeof r.date_posted === 'string' ? r.date_posted : null),
          discovered_at: (r) => (typeof r.discovered_at === 'string' ? r.discovered_at : null),
          salary: (r) => (typeof r.avg_annual_salary_usd === 'number' ? r.avg_annual_salary_usd : null),
        });
      } else {
        const num = (key: string) => (r: Rec) => (typeof r[key] === 'number' ? (r[key] as number) : null);
        sortBy(items, req, {
          num_jobs_found: num('num_jobs_found'),
          num_jobs_last_30_days: num('num_jobs_last_30_days'),
          employee_count: num('employee_count'),
        });
      }
    },
  };
}

// ---------- Public ----------

export interface SyntheticInput {
  providerId: ProviderId;
  /** The provider's OpenAPI document. */
  spec: Schema | null;
  target: ScenarioTarget;
  /** What would be sent: the JSON body of a POST, or the query and path parameters of a GET. */
  request: Rec;
  seed: number;
  /** Reference "today" for dates; defaults to now. */
  now?: Date;
}

export interface SyntheticResult {
  body: unknown;
  count: number;
}

export function generateSynthetic(input: SyntheticInput): SyntheticResult {
  const { spec, target, request } = input;
  const root = rootOf(spec, target);
  if (!spec || !root) return { body: {}, count: 0 };

  const rng = mulberry32(input.seed);
  const plan = planSynthetic(spec, target, request);
  const ctx: Ctx = {
    spec,
    rng,
    // Dates are relative to the start of today (UTC), so the same request gives the same body all day.
    now: Math.floor((input.now ?? new Date()).getTime() / DAY_MS) * DAY_MS,
    req: request,
    facts: collectFacts(request, new Map()),
    entity: operationEntity(target),
    listPath: plan.rootArray ? '' : plan.listKey,
    count: plan.count,
    index: 0,
    single: plan.single || plan.rootArray,
    ent: {},
    stack: [],
    hooks: target.kind === 'theirstack' ? theirstackHooks(target.mode, request) : null,
  };

  const body = build(root, '', [], ctx, 0);
  applyTotals(body, plan.count, limitOf(request), rng);
  return { body, count: plan.single ? 1 : plan.count };
}

/** Wraps a generated body in the scenario shape the simulated call layer reads. */
export function syntheticScenario(provider: Pick<ProviderDefinition, 'name'>, result: SyntheticResult): MockScenario {
  return {
    id: 'sintetico-generado',
    label: 'Datos sintéticos generados según tus filtros',
    status: 200,
    body: result.body,
    source: 'generado',
    sourceLabel: 'Datos sintéticos generados según tus filtros · no son datos reales',
    note: `Registros inventados con la forma de la respuesta de ${provider.name}; no salieron de ninguna base de datos.`,
  };
}
