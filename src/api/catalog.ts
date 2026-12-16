// Generic client for catalog providers, over the Vite dev proxy. The proxy adds the credentials; the tester's own
// key (if any) goes only in the `x-integra-clave` header through `providerFetch`.

import { providerFetch } from '../lib/keys/fetch';
import type { BuiltRequest } from '../lib/catalogRequest';
import { runMock } from '../lib/mock/executor';
import { PROBE_NETWORK_ERROR, type ProbeState } from '../lib/probe';
import type { MockScenario } from '../lib/mock/scenarios';
import type { ProviderDefinition, ProviderId } from '../providers/types';

export class CatalogError extends Error {
  constructor(
    public status: number,
    message: string,
    public body: unknown,
  ) {
    super(message);
  }
}

export interface CatalogResponse {
  data: unknown;
  ms: number;
  /** Exact credits of this call from the provider's cost header; null when the provider has none or it was absent. */
  creditsUsed: number | null;
}

/** Providers document 90 s as the recommended client timeout. */
const TIMEOUT_MS = 90_000;

async function fetchJson(id: ProviderId, url: string, init: RequestInit, timeoutMs: number): Promise<{ status: number; ok: boolean; body: unknown; ms: number; headers: Headers }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  try {
    const res = await providerFetch(id, url, { ...init, signal: controller.signal });
    const ms = Math.round(performance.now() - started);
    const text = await res.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      /* keep raw text */
    }
    return { status: res.status, ok: res.ok, body, ms, headers: res.headers };
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new CatalogError(0, 'La consulta tardó demasiado en responder. Intenta de nuevo en unos minutos.', null);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Runs one operation. Throws CatalogError for non-2xx answers and timeouts. */
export async function callOperation(provider: ProviderDefinition, request: BuiltRequest): Promise<CatalogResponse> {
  const init: RequestInit = {
    method: request.method.toUpperCase(),
    headers: { Accept: 'application/json', ...(request.body ? { 'Content-Type': 'application/json' } : {}) },
    ...(request.body ? { body: JSON.stringify(request.body) } : {}),
  };
  const res = await fetchJson(provider.id, `${provider.proxyPrefix}${request.path}${request.query}`, init, TIMEOUT_MS);
  if (!res.ok) throw new CatalogError(res.status, describeCatalogError(res.status, provider.name, res.body), res.body);
  return { data: res.body, ms: res.ms, creditsUsed: readCostHeader(provider, res.headers) };
}

/** Simulated mode: the same result and the same errors as `callOperation`, taken from a documented scenario instead of the network. */
export async function callOperationMock(provider: ProviderDefinition, scenario: MockScenario): Promise<CatalogResponse> {
  const res = await runMock(scenario);
  if (!res.ok) throw new CatalogError(res.status, describeCatalogError(res.status, provider.name, res.body), res.body);
  return { data: res.body, ms: res.ms, creditsUsed: readCostHeader(provider, res.headers) };
}

/** Reads the provider's credit balance; null when it cannot be read (never throws). */
export async function fetchBalance(provider: ProviderDefinition): Promise<number | null> {
  if (!provider.balance) return null;
  try {
    const res = await fetchJson(provider.id, `${provider.proxyPrefix}${provider.balance.path}`, { headers: { Accept: 'application/json' } }, 20_000);
    return res.ok ? readBalance(provider, res.body) : null;
  } catch {
    return null;
  }
}

/** "Probar conexión": reads the free balance endpoint and says whether it worked, with a friendly message when it did not. Never throws. */
export async function probeBalance(provider: ProviderDefinition): Promise<ProbeState> {
  if (!provider.balance) return { status: 'error', message: `${provider.name} no tiene una consulta gratuita de saldo.` };
  try {
    const res = await fetchJson(provider.id, `${provider.proxyPrefix}${provider.balance.path}`, { headers: { Accept: 'application/json' } }, 20_000);
    if (!res.ok) return { status: 'error', message: describeCatalogError(res.status, provider.name, res.body) };
    return { status: 'ok', balance: readBalance(provider, res.body) };
  } catch (e) {
    return { status: 'error', message: e instanceof CatalogError ? e.message : PROBE_NETWORK_ERROR };
  }
}

/** Credits of one call from the provider's cost header (a decimal, 0 for free calls); null when not available. */
function readCostHeader(provider: ProviderDefinition, headers: Headers): number | null {
  if (!provider.costHeader) return null;
  const raw = headers.get(provider.costHeader);
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Extracts the balance number from a balance response; the configured field may be a dotted path. */
export function readBalance(provider: ProviderDefinition, body: unknown): number | null {
  if (!provider.balance) return null;
  let cur: unknown = body;
  for (const key of provider.balance.field.split('.')) {
    if (cur === null || typeof cur !== 'object') return null;
    cur = (cur as Record<string, unknown>)[key];
  }
  return typeof cur === 'number' && Number.isFinite(cur) ? cur : null;
}

/** Error type of an envelope such as { error: { type, message } }; null for other shapes. */
function errorType(body: unknown): string | null {
  if (body === null || typeof body !== 'object') return null;
  const e = (body as Record<string, unknown>).error;
  if (e === null || typeof e !== 'object') return null;
  const t = (e as Record<string, unknown>).type;
  return typeof t === 'string' ? t : null;
}

/** Plain-language message for the tester; the raw body stays in the collapsible error detail. */
export function describeCatalogError(status: number, providerName: string, body?: unknown): string {
  // Providers that name the kind of error (Crustdata) get a message for that kind first.
  switch (errorType(body)) {
    case 'insufficient_credits':
      return `No quedan créditos suficientes en ${providerName}.`;
    case 'permission_error':
      return `Tu plan de ${providerName} no incluye esta consulta o alguno de los datos pedidos.`;
    case 'service_unavailable':
      return 'El servicio de datos no está disponible por ahora. Intenta de nuevo en unos minutos.';
    default:
      break;
  }
  switch (status) {
    case 400:
      return 'El servicio no aceptó alguno de los datos ingresados. Revísalos e intenta de nuevo.';
    case 401:
      return 'La clave de acceso no es válida o no tiene acceso al servicio. Revisa tu clave en Configuración o avisa al administrador del módulo.';
    case 402:
      return `No quedan créditos suficientes en ${providerName}.`;
    case 403:
      return `No quedan créditos suficientes en ${providerName}.`;
    case 404:
      return 'No se encontró ningún resultado para esos datos. Esta consulta no consumió créditos.';
    case 429:
      return 'Se hicieron demasiadas consultas seguidas. Espera un minuto y vuelve a intentarlo.';
    case 503:
      return 'El proveedor no pudo completar el enriquecimiento. Intenta de nuevo.';
    default:
      return `El servicio de datos respondió con un error (código ${status}). Intenta de nuevo en unos minutos.`;
  }
}
