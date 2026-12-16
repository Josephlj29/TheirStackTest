// Simulated provider answers of the company and job-offer lookups. Same routes and same response shapes as the real
// providers (taken from their OpenAPI documents and docs), but invented: nothing leaves the browser, nothing is charged,
// and the live transport is never asked for. The answers are deterministic for the same input and seed, and everything is
// fictional (example.com links, no real person, no contact data).

import { hashString, mulberry32, type Rng } from '../mock/synthetic';
import type { ProviderRequest } from '../batch/types';
import { type CallResult, type CallTransport, type LookupProviderId, type Rec, rec } from './lookup';

export interface CompanySimulationOptions {
  /** Pause range of each call, in ms, so the progress is visible; the default is 60 to 220. */
  delayMs?: [number, number];
  now?: () => number;
}

const INDUSTRIES = ['Software y servicios de TI', 'Servicios financieros', 'Retail y comercio', 'Minería', 'Telecomunicaciones', 'Educación superior', 'Logística y transporte', 'Salud y farmacéutica'];
const SIZES: [number, number][] = [
  [11, 50],
  [51, 200],
  [201, 500],
  [501, 1000],
  [1001, 5000],
];
const CITIES: Record<string, [string, string][]> = {
  PE: [['Lima', 'Perú'], ['Arequipa', 'Perú'], ['Trujillo', 'Perú']],
  MX: [['Ciudad de México', 'México'], ['Monterrey', 'México']],
  CO: [['Bogotá', 'Colombia'], ['Medellín', 'Colombia']],
  CL: [['Santiago', 'Chile']],
  AR: [['Buenos Aires', 'Argentina']],
  US: [['Austin', 'Estados Unidos']],
  ES: [['Madrid', 'España']],
};
const TITLES = ['Analista de datos', 'Ejecutivo comercial', 'Desarrollador full stack', 'Jefe de operaciones', 'Asistente administrativo', 'Ingeniero de soporte', 'Especialista en marketing digital', 'Coordinador de logística', 'Gerente de proyectos', 'Analista de finanzas', 'Diseñador UX', 'Representante de atención al cliente'];
const MODALITIES = ['Remoto', 'Híbrido', 'Presencial'];

interface Identity {
  name: string;
  domain: string;
  slug: string;
  country: string;
}

const titleCase = (s: string) => s.replace(/(^|\s)(\p{L})/gu, (_m, a, b) => a + String(b).toUpperCase());
const slugify = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'empresa';
const firstString = (v: unknown): string => (Array.isArray(v) ? (typeof v[0] === 'string' ? v[0] : '') : typeof v === 'string' ? v : '');

/** Every condition value of a Crustdata filter group, by field. */
function conditionsOf(filters: unknown, out: Record<string, unknown> = {}): Record<string, unknown> {
  const f = rec(filters);
  if (typeof f.field === 'string') out[f.field] = f.value;
  if (Array.isArray(f.conditions)) for (const c of f.conditions) conditionsOf(c, out);
  return out;
}

/** What the request asks about, whatever the provider's own parameter names are. */
function identityOf(request: ProviderRequest): Identity {
  const body = rec(request.body);
  const query = request.query ?? {};
  const cond = conditionsOf(body.filters);
  const linkedin = firstString(body.company_linkedin_url_or) || firstString(body.professional_network_profile_urls) || (typeof body.profile === 'string' ? body.profile : '') || query.url || '';
  const slugFromLink = /company\/([^/?#]+)/i.exec(linkedin)?.[1] ?? '';
  const domain = firstString(body.company_domain_or) || firstString(body.domains) || (typeof body.website === 'string' ? body.website : '') || (typeof body.domain === 'string' ? body.domain : '') || query.company_domain || (typeof cond['company.basic_info.primary_domain'] === 'string' ? (cond['company.basic_info.primary_domain'] as string) : '');
  const name = firstString(body.company_name_case_insensitive_or) || firstString(body.names) || (typeof body.name === 'string' ? body.name : '') || query.company_name || (typeof cond['company.basic_info.name'] === 'string' ? (cond['company.basic_info.name'] as string) : '');
  const base = name || (domain ? domain.split('.')[0] : '') || slugFromLink.replace(/-/g, ' ') || 'Empresa Ejemplo';
  const slug = slugFromLink || slugify(base);
  const country = firstString(body.company_country_code_or) || firstString(body.job_country_code_or) || query.company_location || 'PE';
  return { name: titleCase(base.replace(/[-_]+/g, ' ')), domain: domain || `${slug}.example.com`, slug, country: country in CITIES ? country : 'PE' };
}

const pick = <T,>(rng: Rng, list: T[]): T => list[Math.floor(rng() * list.length)];
const int = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
/** A field the provider sometimes does not have. */
const sometimes = <T,>(rng: Rng, share: number, value: T): T | null => (rng() < share ? value : null);

function company(id: Identity, rng: Rng) {
  const [min, max] = pick(rng, SIZES);
  const [city, country] = pick(rng, CITIES[id.country]);
  return {
    name: id.name,
    domain: id.domain,
    industry: pick(rng, INDUSTRIES),
    min,
    max,
    count: int(rng, min, max),
    city,
    country,
    countryCode: id.country,
    founded: int(rng, 1975, 2020),
    link: `https://www.linkedin.com/company/${id.slug}`,
    description: `${id.name} es una empresa ficticia usada para recorrer la pantalla: ofrece servicios a clientes corporativos de la región con un equipo de ${min} a ${max} personas.`,
  };
}

// ---------- Company answers ----------

function theirstackCompany(id: Identity, rng: Rng): Rec {
  const c = company(id, rng);
  return {
    metadata: { total_results: 1 },
    data: [{ name: c.name, domain: c.domain, industry: c.industry, country: c.country, country_code: c.countryCode, city: c.city, employee_count: sometimes(rng, 0.6, c.count), employee_count_range: `${c.min}-${c.max}`, founded_year: sometimes(rng, 0.8, c.founded), linkedin_url: c.link, long_description: sometimes(rng, 0.85, c.description) }],
  };
}

function enrichlayerCompany(id: Identity, rng: Rng): Rec {
  const c = company(id, rng);
  return {
    name: c.name,
    website: `https://www.${c.domain}/`,
    industry: c.industry,
    company_size: [c.min, c.max],
    company_size_on_linkedin: c.count,
    hq: { city: c.city, country: c.countryCode },
    founded_year: sometimes(rng, 0.75, c.founded),
    description: c.description,
    universal_name_id: id.slug,
    search_id: String(hashString(id.slug)),
  };
}

function crustdataCompany(id: Identity, rng: Rng): Rec[] {
  const c = company(id, rng);
  return [
    {
      matched_on: id.domain,
      match_type: 'domain',
      matches: [
        {
          confidence_score: 1,
          company_data: {
            crustdata_company_id: hashString(id.slug) % 9_000_000,
            basic_info: { name: c.name, primary_domain: c.domain, website: `https://www.${c.domain}/`, professional_network_url: c.link, description: c.description, year_founded: sometimes(rng, 0.8, c.founded), employee_count_range: `${c.min}-${c.max}` },
            headcount: { total: sometimes(rng, 0.7, c.count) },
            locations: { country: c.country, city: c.city },
            taxonomy: { professional_network_industry: c.industry },
          },
        },
      ],
    },
  ];
}

function pdlCompany(id: Identity, rng: Rng): Rec {
  const c = company(id, rng);
  return {
    status: 200,
    likelihood: int(rng, 6, 10),
    data: { name: c.name.toLowerCase(), website: c.domain, industry: c.industry.toLowerCase(), size: `${c.min}-${c.max}`, employee_count: sometimes(rng, 0.7, c.count), founded: sometimes(rng, 0.7, c.founded), location: { name: `${c.city}, ${c.country}`.toLowerCase(), country: c.country.toLowerCase() }, linkedin_url: `linkedin.com/company/${id.slug}`, summary: sometimes(rng, 0.8, c.description) },
  };
}

function lushaCompany(id: Identity, rng: Rng): Rec {
  const c = company(id, rng);
  return {
    results: [{ id: String(hashString(id.slug) % 90_000_000), name: c.name, domain: `www.${c.domain}`, description: sometimes(rng, 0.8, c.description), yearFounded: sometimes(rng, 0.6, c.founded), employeeCount: { exact: sometimes(rng, 0.5, c.count), min: c.min, max: c.max }, industry: c.industry, location: { city: c.city, country: c.country, countryIso2: c.countryCode }, socialLinks: { linkedin: sometimes(rng, 0.8, c.link) } }],
    billing: { creditsCharged: 1, resultsReturned: 1 },
  };
}

// ---------- Job answers ----------

interface SimJob {
  title: string;
  where: string;
  city: string;
  country: string;
  date: string;
  modality: string;
  url: string;
}

function jobs(id: Identity, rng: Rng, count: number, days: number, now: number): SimJob[] {
  const list: SimJob[] = [];
  for (let i = 0; i < count; i++) {
    const [city, country] = pick(rng, CITIES[id.country]);
    list.push({
      title: pick(rng, TITLES),
      where: `${city}, ${country}`,
      city,
      country,
      date: new Date(now - int(rng, 0, Math.max(0, days - 1)) * 86_400_000).toISOString().slice(0, 10),
      modality: pick(rng, MODALITIES),
      url: `https://example.com/empleos/${id.slug}/${i + 1}`,
    });
  }
  return list.sort((a, b) => (a.date < b.date ? 1 : -1));
}

const jobCount = (rng: Rng, max: number) => int(rng, Math.max(1, Math.ceil(max * 0.4)), max);

function theirstackJobs(id: Identity, rng: Rng, request: ProviderRequest, now: number): Rec {
  const body = rec(request.body);
  const limit = typeof body.limit === 'number' ? body.limit : 10;
  const days = typeof body.posted_at_max_age_days === 'number' ? body.posted_at_max_age_days : 30;
  const list = jobs(id, rng, jobCount(rng, limit), days, now);
  return {
    metadata: { total_results: list.length + int(rng, 0, 12) },
    data: list.map((j, i) => ({ id: 900 + i, job_title: j.title, date_posted: j.date, company: id.name, company_domain: id.domain, location: j.where, short_location: j.city, country: j.country, remote: j.modality === 'Remoto', hybrid: j.modality === 'Híbrido', url: j.url })),
  };
}

function crustdataJobs(id: Identity, rng: Rng, request: ProviderRequest, now: number): Rec {
  const body = rec(request.body);
  const limit = typeof body.limit === 'number' ? body.limit : 10;
  const since = conditionsOf(body.filters)['metadata.date_added'];
  const days = typeof since === 'string' ? Math.max(1, Math.round((now - Date.parse(since)) / 86_400_000)) : 30;
  const list = jobs(id, rng, jobCount(rng, limit), days, now);
  return {
    job_listings: list.map((j) => ({ job_details: { title: j.title, url: j.url, workplace_type: j.modality === 'Presencial' ? 'On-site' : j.modality }, location: { raw: j.where, city: j.city, country: j.country }, metadata: { date_added: `${j.date}T09:00:00` }, company: { basic_info: { name: id.name } } })),
    next_cursor: null,
    total_count: list.length + int(rng, 0, 20),
  };
}

function enrichlayerJobs(id: Identity, rng: Rng, request: ProviderRequest, now: number): Rec {
  const when = request.query?.when;
  const days = when === 'past-week' ? 7 : when === 'past-month' ? 30 : 90;
  const list = jobs(id, rng, int(rng, 3, 12), days, now);
  return { job: list.map((j) => ({ company: id.name, company_url: `https://www.linkedin.com/company/${id.slug}`, job_title: j.title, job_url: j.url, list_date: j.date, location: j.where })), next_page_no: null, next_page_api_url: null };
}

// ---------- The transport ----------

function answer(providerId: LookupProviderId, request: ProviderRequest, seed: number, now: number): { status: number; body: unknown } {
  const id = identityOf(request);
  const rng = mulberry32((hashString(`${providerId}|${request.path}|${id.slug}|${id.domain}`) ^ seed) >>> 0);
  const path = request.path;
  if (providerId === 'theirstack' && path === '/v1/companies/search') return { status: 200, body: theirstackCompany(id, rng) };
  if (providerId === 'theirstack' && path === '/v1/jobs/search') return { status: 200, body: theirstackJobs(id, rng, request, now) };
  if (providerId === 'enrichlayer') {
    if (path === '/api/v2/company/resolve') return { status: 200, body: { url: `https://www.linkedin.com/company/${id.slug}`, profile: null, last_updated: null } };
    if (path === '/api/v2/company') return { status: 200, body: enrichlayerCompany(id, rng) };
    if (path === '/api/v2/company/employees/count') return { status: 200, body: { verified_employee_count: int(rng, 40, 4000), estimated_employee_count: null } };
    if (path === '/api/v2/company/job') return { status: 200, body: enrichlayerJobs(id, rng, request, now) };
  }
  if (providerId === 'crustdata' && path === '/company/enrich') return { status: 200, body: crustdataCompany(id, rng) };
  if (providerId === 'crustdata' && path === '/job/search') return { status: 200, body: crustdataJobs(id, rng, request, now) };
  if (providerId === 'peopledatalabs' && path === '/v5/company/enrich') {
    // A name alone rarely reaches the minimum likelihood of the real route.
    const body = rec(request.body);
    return body.website || body.profile ? { status: 200, body: pdlCompany(id, rng) } : { status: 404, body: { error: 'provider_rejected' } };
  }
  if (providerId === 'lusha' && path === '/v3/companies/search-and-enrich') return { status: 200, body: lushaCompany(id, rng) };
  return { status: 404, body: { error: 'unsupported_request' } };
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('aborted'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(timer), reject(new Error('aborted'))), { once: true });
  });
}

/** A transport that answers with invented data and never reaches a provider. */
export function createSimulatedCallTransport(seed: number, options: CompanySimulationOptions = {}): CallTransport {
  const [lo, hi] = options.delayMs ?? [60, 220];
  const now = options.now ?? (() => Date.now());
  return async (providerId, request, signal): Promise<CallResult> => {
    const wait = lo + Math.floor(mulberry32((hashString(request.path) ^ seed) >>> 0)() * Math.max(0, hi - lo));
    if (wait > 0) await pause(wait, signal);
    const out = answer(providerId, request, seed, now());
    return { status: out.status, body: out.body, ms: wait + 40, header: () => null };
  };
}
