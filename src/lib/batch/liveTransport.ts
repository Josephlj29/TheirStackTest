// The real transport and clock of the batch: calls the provider through the dev proxy (which adds the credentials,
// or the tester's own key from the header)
// and waits with real timers. The engine receives these as plain functions, so tests replace them.

import { providerFetch } from '../keys/fetch';
import { adapterOf } from './providers';
import type { ProviderRequest, Transport, TransportResponse } from './types';

/** Providers document 90 s as the recommended client timeout. */
const TIMEOUT_MS = 90_000;

export function requestUrl(prefix: string, req: ProviderRequest): string {
  const query = req.query ? new URLSearchParams(Object.entries(req.query).filter(([, v]) => v !== '')).toString() : '';
  return `${prefix}${req.path}${query ? `?${query}` : ''}`;
}

export const liveTransport: Transport = async (providerId, req) => {
  const adapter = adapterOf(providerId);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = performance.now();
  try {
    const res = await providerFetch(providerId, requestUrl(adapter.proxyPrefix, req), {
      method: req.method,
      headers: { Accept: 'application/json', ...(req.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
      signal: controller.signal,
    });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      /* keep the raw text */
    }
    const out: TransportResponse = { status: res.status, body, header: (name) => res.headers.get(name), ms: Math.round(performance.now() - started) };
    return out;
  } finally {
    clearTimeout(timer);
  }
};

/** Waits `ms`; resolves early when the signal aborts (the run was cancelled). */
export function realSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
