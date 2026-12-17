// Provider relay (TheirStack, EnrichLayer, Crustdata) shared by the Vercel function and the Vite dev middleware.
// Pure Web-standard code: takes a Request, returns a Response. It never logs and never echoes the key.

import { KEY_HEADER, QUERY_HEADER } from '../src/lib/keys/constants.js';
import { pickKey } from '../src/lib/keys/server.js';
import { BodyTooLargeError, json, readCapped } from './http.js';

export type RelayProvider = 'theirstack' | 'enrichlayer' | 'crustdata';

interface ProviderSpec {
  /** Fixed upstream host: the client can never choose it. */
  host: string;
  /** Allowed path prefixes (each ends with a slash). */
  prefixes: string[];
  /** Public documents that may be fetched without a key. */
  publicPaths: string[];
  /** Headers the provider requires on every authenticated call. */
  extraHeaders?: Record<string, string>;
}

const SPECS: Record<RelayProvider, ProviderSpec> = {
  theirstack: { host: 'api.theirstack.com', prefixes: ['/v0/', '/v1/'], publicPaths: ['/openapi.json'] },
  enrichlayer: { host: 'enrichlayer.com', prefixes: ['/api/v2/'], publicPaths: ['/docs/api/v2/openapi.json'] },
  crustdata: {
    host: 'api.crustdata.com',
    // Top-level groups of public/specs/crustdata-2025-11-01.json.
    prefixes: ['/person/', '/company/', '/job/', '/social_post/', '/web/', '/account/'],
    publicPaths: [],
    // Required on every call (the balance endpoint fails without it).
    extraHeaders: { 'x-api-version': '2025-11-01' },
  },
};

/** Largest JSON body the relay accepts. */
export const RELAY_MAX_BODY = 64 * 1024;
/** Upstream timeout. The Vercel function allows 120 s (vercel.json), so this stays under it; providers advise ~90 s clients. */
export const RELAY_TIMEOUT_MS = 100_000;
const MAX_QUERY = 4096;
const SAFE_PATH = /^\/[A-Za-z0-9._~\-/]*$/;
const SAFE_ACCEPT = /^[A-Za-z0-9/+.*;=, _-]{1,200}$/;
/** Response headers the app reads; everything else the provider sends is dropped. */
const FORWARD_HEADERS = ['content-type', 'x-credits-charged', 'x-credits-remaining', 'x-credits-used', 'retry-after'];

export interface RelayOptions {
  /** Server-side keys, passed in by the dev server only. The deployed build never passes them. */
  envKeys?: Partial<Record<RelayProvider, string>>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function isRelayProvider(v: unknown): v is RelayProvider {
  return v === 'theirstack' || v === 'enrichlayer' || v === 'crustdata';
}

/** The normalized path when it is safe and allowed for the provider; otherwise null. */
export function validateRelayPath(provider: RelayProvider, raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length < 2 || raw.length > 300) return null;
  // Rejects %, backslash, ?, #, spaces, control characters and anything else outside a plain path.
  if (!SAFE_PATH.test(raw) || raw.includes('//')) return null;
  if (raw.split('/').some((s) => s === '.' || s === '..')) return null;
  const spec = SPECS[provider];
  if (spec.publicPaths.includes(raw)) return raw;
  return spec.prefixes.some((p) => raw.startsWith(p) && raw.length > p.length) ? raw : null;
}

function cleanQuery(search: string): string | null {
  if (search === '' || search === '?') return '';
  if (search.length > MAX_QUERY || /[\x00-\x1f\x7f]/.test(search)) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const out = params.toString();
  return out ? '?' + out : '';
}

/** Relays one call. `path` and `search` come from the client URL after the provider prefix was removed. */
export async function handleRelay(request: Request, provider: RelayProvider, path: string, search: string, opts: RelayOptions = {}): Promise<Response> {
  const fail = (status: number, error: string, extra?: Record<string, string>) => json(status, { ok: false, error }, extra);
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'POST') return fail(405, 'method_not_allowed', { allow: 'GET, POST' });
  const spec = SPECS[provider];
  const safePath = validateRelayPath(provider, path);
  const query = cleanQuery(search);
  if (!safePath || query === null) return fail(400, 'invalid_path');

  const isPublic = spec.publicPaths.includes(safePath);
  // The key comes from the browser header; a server key exists only when the dev server passes it in.
  const key = isPublic ? '' : pickKey(request.headers.get(KEY_HEADER) ?? undefined, opts.envKeys?.[provider] ?? '');
  if (!isPublic && !key) return fail(401, 'not_configured');

  let body: string | undefined;
  if (method === 'POST') {
    let text: string;
    try {
      text = await readCapped(request, RELAY_MAX_BODY);
    } catch (e) {
      return e instanceof BodyTooLargeError ? fail(413, 'body_too_large') : fail(400, 'invalid_body');
    }
    if (text.trim() !== '') {
      if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail(415, 'json_required');
      try {
        JSON.parse(text);
      } catch {
        return fail(400, 'invalid_json');
      }
      body = text;
    }
  }

  const url = `https://${spec.host}${safePath}${query}`;
  if (new URL(url).host !== spec.host) return fail(400, 'invalid_path');

  const accept = request.headers.get('accept');
  const headers: Record<string, string> = { Accept: accept && SAFE_ACCEPT.test(accept) ? accept : 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (key) {
    headers.Authorization = `Bearer ${key}`;
    Object.assign(headers, spec.extraHeaders);
  }

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), opts.timeoutMs ?? RELAY_TIMEOUT_MS);
  try {
    const upstream = await (opts.fetchImpl ?? fetch)(url, { method, headers, body, redirect: 'manual', signal: abort.signal });
    const out = new Headers({ 'cache-control': 'no-store' });
    for (const name of FORWARD_HEADERS) {
      const v = upstream.headers.get(name);
      if (v !== null) out.set(name, v);
    }
    const bytes = upstream.status === 204 || upstream.status === 304 ? null : await upstream.arrayBuffer();
    return new Response(bytes, { status: upstream.status, headers: out });
  } catch (e) {
    return abort.signal.aborted || (e instanceof Error && e.name === 'AbortError') ? fail(504, 'upstream_timeout') : fail(502, 'upstream_unavailable');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Entry point of the Vercel function. vercel.json rewrites `/api-<provider>/:path*` to
 * `/api/relay?__prov=<provider>&__path=:path*`; the client's own query string arrives next to those two parameters.
 */
export function handleRewrittenRelay(request: Request, opts: RelayOptions = {}): Promise<Response> {
  const url = new URL(request.url);
  const provs = url.searchParams.getAll('__prov');
  const paths = url.searchParams.getAll('__path');
  if (provs.length !== 1 || paths.length !== 1 || !isRelayProvider(provs[0])) return Promise.resolve(json(400, { ok: false, error: 'invalid_path' }));
  url.searchParams.delete('__prov');
  url.searchParams.delete('__path');
  // When the rewrite dropped the client's query string, use the copy the client sent in a header. It goes
  // through the same cleanQuery validation inside handleRelay.
  const search = url.searchParams.toString() || (request.headers.get(QUERY_HEADER) ?? '');
  return handleRelay(request, provs[0], '/' + paths[0], search, opts);
}
