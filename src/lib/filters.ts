import { COMPANY_SIZE, LATAM, ROLE_FAMILIES } from './options';

export type Mode = 'jobs' | 'companies';

/** UI-level filter state. Every field is a combo; `toRequestBody` turns it into the API body. */
export interface Filters {
  countries: string[];
  maxAgeDays: number;
  roles: string[];
  skills: string[];
  seniority: string[];
  workplace: string[];
  employment: string[];
  companySize: string;
  companyType: string;
  minSalary: number;
  funding: string[];
  order: string;
  limit: number;
  includeTotal: boolean;
  /** Job source domains from the platform combo. */
  platforms: string[];
  platformMode: 'include' | 'exclude';
  /** Free text, comma separated: extra domains not in the combo. */
  customDomains: string;
}

export interface Preset {
  code: string;
  mode: Mode;
  name: string;
  question: string;
  filters: Partial<Filters>;
}

export const DEFAULT_FILTERS: Record<Mode, Filters> = {
  jobs: {
    countries: ['PE'],
    maxAgeDays: 30,
    roles: [],
    skills: [],
    seniority: [],
    workplace: [],
    employment: [],
    companySize: 'any',
    companyType: 'all',
    minSalary: 0,
    funding: [],
    order: 'date_posted',
    limit: 10,
    includeTotal: false,
    platforms: [],
    platformMode: 'include',
    customDomains: '',
  },
  companies: {
    countries: ['PE'],
    maxAgeDays: 30,
    roles: [],
    skills: [],
    seniority: [],
    workplace: [],
    employment: [],
    companySize: 'any',
    companyType: 'direct_employer',
    minSalary: 0,
    funding: [],
    order: 'num_jobs_found',
    limit: 10,
    includeTotal: false,
    platforms: [],
    platformMode: 'include',
    customDomains: '',
  },
};

export const PRESETS: Preset[] = [
  {
    code: 'P-01',
    mode: 'jobs',
    name: 'Datos y analítica · Perú',
    question: '¿Qué perfiles de datos se están pidiendo en Perú este mes?',
    filters: { countries: ['PE'], roles: ['data'], maxAgeDays: 30 },
  },
  {
    code: 'P-02',
    mode: 'jobs',
    name: 'Desarrollo de software · LATAM',
    question: '¿Cuánta demanda de desarrolladores hay en la región?',
    filters: { countries: LATAM, roles: ['software'], maxAgeDays: 15 },
  },
  {
    code: 'P-03',
    mode: 'jobs',
    name: 'Gestión de proyectos · Perú',
    question: '¿Qué piden las empresas a un jefe de proyectos?',
    filters: { countries: ['PE'], roles: ['projects'], maxAgeDays: 60 },
  },
  {
    code: 'P-04',
    mode: 'jobs',
    name: 'Ciberseguridad remota · LATAM',
    question: '¿Hay vacantes remotas de ciberseguridad en la región?',
    filters: { countries: LATAM, roles: ['security'], workplace: ['remote'], maxAgeDays: 30 },
  },
  {
    code: 'P-05',
    mode: 'jobs',
    name: 'Docencia y e-learning · Perú',
    question: '¿Quién contrata docentes y diseñadores instruccionales?',
    filters: { countries: ['PE'], roles: ['education'], maxAgeDays: 60 },
  },
  {
    code: 'P-06',
    mode: 'jobs',
    name: 'Power BI en el mercado peruano',
    question: '¿Qué puestos piden Power BI y con qué seniority?',
    filters: { countries: ['PE'], skills: ['power bi'], maxAgeDays: 30 },
  },
  {
    code: 'P-07',
    mode: 'jobs',
    name: 'Minería e ingeniería · Perú',
    question: '¿Qué perfiles técnicos busca la minería?',
    filters: { countries: ['PE'], roles: ['mining'], maxAgeDays: 60 },
  },
  {
    code: 'E-01',
    mode: 'companies',
    name: 'Empresas que contratan datos · Perú',
    question: '¿Qué empresas peruanas están armando equipos de datos?',
    filters: { countries: ['PE'], roles: ['data'], maxAgeDays: 60, order: 'num_jobs_found' },
  },
  {
    code: 'E-02',
    mode: 'companies',
    name: 'Grandes empleadores · Perú',
    question: '¿Qué empresas grandes están contratando ahora?',
    filters: { countries: ['PE'], companySize: 'xlarge', maxAgeDays: 30, order: 'num_jobs_last_30_days' },
  },
  {
    code: 'E-03',
    mode: 'companies',
    name: 'Startups financiadas · LATAM',
    question: '¿Qué startups con inversión están contratando?',
    filters: { countries: LATAM, funding: ['seed', 'series_a', 'series_b'], maxAgeDays: 60, order: 'num_jobs_last_30_days' },
  },
];

export function applyPreset(preset: Preset): Filters {
  return { ...DEFAULT_FILTERS[preset.mode], ...preset.filters };
}

function titlesFor(roles: string[]): string[] {
  return ROLE_FAMILIES.filter((r) => roles.includes(r.value)).flatMap((r) => r.titles);
}

function sizeRange(size: string): { min?: number; max?: number } {
  const found = COMPANY_SIZE.find((s) => s.value === size);
  return found ? { min: found.min, max: found.max } : {};
}

/** Drops empty arrays and undefined values so the request body stays readable. */
function compact(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(body).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)),
  );
}

/** Reduces "https://www.Bumeran.com.pe/empleos" to "bumeran.com.pe". */
export function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#\s]/)[0];
}

/** Combo domains plus the free-text ones, normalised and de-duplicated. */
export function platformDomains(f: Pick<Filters, 'platforms' | 'customDomains'>): string[] {
  const custom = f.customDomains.split(/[,;]/).map(normalizeDomain);
  return [...new Set([...f.platforms, ...custom].filter(Boolean))];
}

export function toRequestBody(mode: Mode, f: Filters, page = 0): Record<string, unknown> {
  const { min, max } = sizeRange(f.companySize);
  const titles = titlesFor(f.roles);
  const domains = platformDomains(f);
  const domainKey = f.platformMode === 'exclude' ? 'url_domain_not' : 'url_domain_or';

  if (mode === 'jobs') {
    return compact({
      page,
      limit: f.limit,
      order_by: [{ desc: true, field: f.order }],
      posted_at_max_age_days: f.maxAgeDays,
      job_country_code_or: f.countries,
      job_title_or: titles,
      job_description_pattern_or: f.skills,
      job_seniority_or: f.seniority,
      workplace_types_or: f.workplace,
      employment_statuses_or: f.employment,
      [domainKey]: domains,
      min_salary_usd: f.minSalary > 0 ? f.minSalary : undefined,
      min_employee_count: min,
      max_employee_count: max,
      company_type: f.companyType !== 'all' ? f.companyType : undefined,
      include_total_results: f.includeTotal || undefined,
    });
  }

  const jobFilters = compact({
    posted_at_max_age_days: f.maxAgeDays,
    job_title_or: titles,
    job_description_pattern_or: f.skills,
    job_seniority_or: f.seniority,
    workplace_types_or: f.workplace,
    [domainKey]: domains,
  });

  return compact({
    page,
    limit: f.limit,
    order_by: [{ desc: true, field: f.order }],
    company_country_code_or: f.countries,
    min_employee_count: min,
    max_employee_count: max,
    funding_stage_or: f.funding,
    company_type: f.companyType !== 'all' ? f.companyType : undefined,
    job_filters: jobFilters,
    min_num_jobs_found: titles.length || f.skills.length || domains.length ? 1 : undefined,
    include_total_results: f.includeTotal || undefined,
  });
}

export const ENDPOINT: Record<Mode, string> = {
  jobs: '/v1/jobs/search',
  companies: '/v1/companies/search',
};
