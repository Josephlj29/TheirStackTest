// Thin client over the Vite dev proxy. The proxy adds the Authorization header: from the server's key, or from the
// tester's own key, which travels only in the `x-integra-clave` header (see lib/keys) and is never shown or saved.

import { providerFetch, storageFetch } from '../lib/keys/fetch';
import { runMock } from '../lib/mock/executor';
import type { MockScenario } from '../lib/mock/scenarios';
import type { ConsultaTipo, ProviderId } from '../providers/types';

export interface Metadata {
  total_results?: number | null;
  total_companies?: number | null;
  truncated_results?: number | null;
  truncated_companies?: number | null;
}

export interface CompanyRef {
  id?: string;
  name: string;
  domain?: string | null;
  industry?: string | null;
  country?: string | null;
  country_code?: string | null;
  employee_count?: number | null;
  employee_count_range?: string | null;
  logo?: string | null;
  num_jobs?: number;
  num_jobs_last_30_days?: number;
  num_jobs_found?: number | null;
  linkedin_url?: string | null;
  url?: string | null;
  founded_year?: number | null;
  annual_revenue_usd_readable?: string | null;
  total_funding_usd?: number | null;
  funding_stage?: string | null;
  city?: string | null;
  long_description?: string | null;
  seo_description?: string | null;
  is_recruiting_agency?: boolean | null;
  technology_slugs?: string[] | null;
  technology_names?: string[] | null;
  company_keywords?: string[] | null;
  has_blurred_data?: boolean;
}

export interface Job {
  id: number;
  job_title: string;
  normalized_title?: string | null;
  url?: string;
  final_url?: string | null;
  source_url?: string | null;
  date_posted: string;
  discovered_at?: string;
  company: string;
  company_domain?: string | null;
  company_object?: CompanyRef;
  location?: string | null;
  short_location?: string | null;
  long_location?: string | null;
  country?: string | null;
  country_code?: string | null;
  remote?: boolean | null;
  hybrid?: boolean | null;
  seniority?: string | null;
  employment_statuses?: string[];
  salary_string?: string | null;
  min_annual_salary_usd?: number | null;
  max_annual_salary_usd?: number | null;
  avg_annual_salary_usd?: number | null;
  technology_slugs?: string[];
  keyword_slugs?: string[];
  description?: string | null;
  easy_apply?: boolean | null;
  reposted?: boolean | null;
  hiring_team?: { full_name?: string; role?: string; linkedin_url?: string }[] | null;
  has_blurred_data?: boolean;
}

export type Company = CompanyRef & {
  jobs_found?: Job[];
  technologies_found?: { technology?: { name?: string; slug?: string; category?: string }; confidence?: string; jobs?: number }[];
};

export interface SearchResponse<T> {
  metadata: Metadata;
  data: T[];
}

export interface CreditBalance {
  credits: number;
  used_credits: number;
  credits_left: number;
  earliest_expiration?: string | null;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body: unknown,
  ) {
    super(message);
  }
}

interface CallResult<T> {
  data: T;
  ms: number;
  headers: Headers;
}

async function call<T>(path: string, init?: RequestInit): Promise<CallResult<T>> {
  const started = performance.now();
  const res = await providerFetch('theirstack', `/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(init?.headers ?? {}) },
  });
  const ms = Math.round(performance.now() - started);
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* keep raw text */
  }
  if (!res.ok) throw new ApiError(res.status, describeError(res.status, body), body);
  return { data: body as T, ms, headers: res.headers };
}

/** Plain-language message for the tester; the raw body stays available in the collapsible error detail. */
function describeError(status: number, _body: unknown): string {
  switch (status) {
    case 401:
    case 403:
      return 'La clave de acceso no es válida o no tiene acceso al servicio. Revisa tu clave en Configuración o avisa al administrador del módulo.';
    case 402:
      return 'No quedan créditos suficientes para esta búsqueda. Avisa al administrador del módulo.';
    case 422:
      return 'El servicio no aceptó alguno de los filtros elegidos. Revisa los valores ingresados a mano o prueba con otros filtros.';
    case 429:
      return 'Se hicieron demasiadas búsquedas seguidas. Espera un minuto y vuelve a intentarlo.';
    default:
      return `El servicio de datos respondió con un error (código ${status}). Intenta de nuevo en unos minutos.`;
  }
}

function numericHeader(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface SearchResult<T> {
  data: SearchResponse<T>;
  ms: number;
  /** Credits this response charged, from the billing headers; null when missing. */
  creditsCharged: number | null;
  /** Balance left after the charge; null when missing. */
  creditsRemaining: number | null;
}

export async function search<T>(endpoint: string, body: Record<string, unknown>): Promise<SearchResult<T>> {
  const { data, ms, headers } = await call<SearchResponse<T>>(endpoint, { method: 'POST', body: JSON.stringify(body) });
  return {
    data,
    ms,
    creditsCharged: numericHeader(headers, 'X-Credits-Charged'),
    creditsRemaining: numericHeader(headers, 'X-Credits-Remaining'),
  };
}

/** Simulated mode: the same result and the same errors as `search`, taken from a documented scenario instead of the network. */
export async function searchMock<T>(scenario: MockScenario): Promise<SearchResult<T>> {
  const res = await runMock(scenario);
  if (!res.ok) throw new ApiError(res.status, describeError(res.status, res.body), res.body);
  return {
    data: res.body as SearchResponse<T>,
    ms: res.ms,
    creditsCharged: numericHeader(res.headers, 'X-Credits-Charged'),
    creditsRemaining: numericHeader(res.headers, 'X-Credits-Remaining'),
  };
}

export function creditBalance() {
  return call<CreditBalance>('/v1/billing/credit-balance');
}

export interface ServiceStatus {
  /** TheirStack key present (kept for compatibility; same as providers.theirstack). */
  configured: boolean;
  storageConfigured: boolean;
  /** Whether the server holds credentials for each provider. */
  providers: Partial<Record<ProviderId | 'peopledatalabs' | 'lusha', boolean>>;
}

export async function serviceStatus(): Promise<ServiceStatus> {
  try {
    const res = await fetch('/__key-status');
    const json = (await res.json()) as Partial<ServiceStatus>;
    const configured = json.configured === true;
    return {
      configured,
      storageConfigured: json.storageConfigured === true,
      providers: { theirstack: configured, ...(json.providers ?? {}) },
    };
  } catch {
    return { configured: false, storageConfigured: false, providers: {} };
  }
}

export async function keyConfigured(): Promise<boolean> {
  return (await serviceStatus()).configured;
}

export interface SavePayload {
  tipo: ConsultaTipo;
  preset: string | null;
  cuerpo: Record<string, unknown>;
  respuesta: unknown;
  duracionMs: number | null;
  fechaEjecucion: string;
}

export interface SaveResult {
  ok: boolean;
  idConsulta?: number;
  esProcesada?: boolean;
  ofertaCantidad?: number;
  empresaCantidad?: number;
  error?: string;
}

/** Stores one live search (request + raw response) in the test database through the dev server. */
export async function saveSearch(payload: SavePayload): Promise<SaveResult> {
  try {
    const res = await storageFetch('/__guardar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    return (await res.json()) as SaveResult;
  } catch {
    return { ok: false, error: 'network' };
  }
}
