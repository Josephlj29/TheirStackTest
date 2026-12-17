// Checks of a key from Configuración. They read endpoints that, per each provider's documentation, do not spend
// credits (Lusha's documentation does not say so for its usage call, so the interface never calls it "free").

import type { KeyProviderId } from './constants';
import { providerFetch } from './fetch';
import type { KeyCheck } from './store';

interface Route {
  url: string;
  /** Reads the balance out of a 200 answer; absent when the call only proves the key works. */
  balance?: (body: unknown) => number | null;
}

const at = (body: unknown, path: string[]): number | null => {
  let cur: unknown = body;
  for (const k of path) {
    if (cur === null || typeof cur !== 'object') return null;
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === 'number' && Number.isFinite(cur) ? cur : null;
};

export const CHECK_ROUTES: Record<KeyProviderId, Route> = {
  theirstack: { url: '/api-theirstack/v1/billing/credit-balance', balance: (b) => at(b, ['credits_left']) },
  enrichlayer: { url: '/api-enrichlayer/api/v2/credit-balance', balance: (b) => at(b, ['credit_balance']) },
  crustdata: { url: '/api-crustdata/account/credits', balance: (b) => at(b, ['account', 'credits']) },
  peopledatalabs: { url: '/__people/peopledatalabs/v5/autocomplete' },
  lusha: { url: '/__people/lusha/v3/account/usage' },
};

export const RATE_LIMIT_MESSAGE = 'Demasiadas pruebas seguidas; espera un minuto.';

/** Turns an HTTP status (and body) into a stored check. */
export function interpretCheck(id: KeyProviderId, status: number, body: unknown, now = Date.now()): KeyCheck {
  if (status >= 200 && status < 300) return { state: 'ok', at: now, balance: CHECK_ROUTES[id].balance?.(body) ?? null };
  if (status === 401 || status === 403) return { state: 'rejected', at: now };
  if (status === 402) return { state: 'no_credits', at: now };
  if (status === 429) return { state: 'error', at: now, detail: RATE_LIMIT_MESSAGE };
  return { state: 'error', at: now, detail: 'No se pudo comprobar. Intenta de nuevo.' };
}

/** Runs the check of one provider with the key stored in this browser. Never throws. */
export async function runKeyCheck(id: KeyProviderId): Promise<KeyCheck> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await providerFetch(id, CHECK_ROUTES[id].url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* no JSON body */
    }
    return interpretCheck(id, res.status, body);
  } catch {
    return { state: 'error', at: Date.now(), detail: 'No se pudo comprobar. Intenta de nuevo.' };
  } finally {
    clearTimeout(timer);
  }
}
