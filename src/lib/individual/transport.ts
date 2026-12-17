// The real transport of the company and job-offer lookups: every request goes through `providerFetch`, which adds the
// tester's own key when there is one; the local server adds the administrator's key otherwise. Nothing here knows a key.

import { providerFetch } from '../keys/fetch';
import type { ProviderRequest } from '../batch/types';
import type { CallResult, CallTransport, LookupProviderId } from './lookup';

/** Route of each provider on the local server. */
export const ROUTE_PREFIX: Record<LookupProviderId, string> = {
  theirstack: '/api-theirstack',
  enrichlayer: '/api-enrichlayer',
  crustdata: '/api-crustdata',
  peopledatalabs: '/__people/peopledatalabs',
  lusha: '/__people/lusha',
};

/** Providers document 90 s as the recommended client timeout. */
const TIMEOUT_MS = 90_000;

export function routeUrl(providerId: LookupProviderId, request: ProviderRequest): string {
  const query = request.query ? new URLSearchParams(Object.entries(request.query).filter(([, v]) => v !== '')).toString() : '';
  return `${ROUTE_PREFIX[providerId]}${request.path}${query ? `?${query}` : ''}`;
}

export const liveCallTransport: CallTransport = async (providerId, request, signal) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const started = performance.now();
  try {
    const res = await providerFetch(providerId, routeUrl(providerId, request), {
      method: request.method,
      headers: { Accept: 'application/json', ...(request.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(request.body !== undefined ? { body: JSON.stringify(request.body) } : {}),
      signal: controller.signal,
    });
    const raw = await res.text();
    let body: unknown = raw;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      /* keep the raw text */
    }
    const out: CallResult = { status: res.status, body, ms: Math.round(performance.now() - started), header: (name) => res.headers.get(name) };
    return out;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
};
