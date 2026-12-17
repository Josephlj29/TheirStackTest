// Body of `/__key-status`. Shared by the Vercel function and the Vite dev middleware.

import { json } from './http.js';

type Provider = 'theirstack' | 'enrichlayer' | 'crustdata' | 'peopledatalabs' | 'lusha';

export interface KeyStatusBody {
  /** Kept for compatibility; same as providers.theirstack. */
  configured: boolean;
  providers: Record<Provider, boolean>;
  deployment: 'vercel' | 'local';
}

/** Deployed build: the server holds no provider keys at all, so every flag is false whatever the environment says. */
export function vercelKeyStatus(): KeyStatusBody {
  return {
    configured: false,
    providers: { theirstack: false, enrichlayer: false, crustdata: false, peopledatalabs: false, lusha: false },
    deployment: 'vercel',
  };
}

/** Dev server: which keys the local environment holds (booleans only; the values never leave the server). */
export function localKeyStatus(envKeys: Partial<Record<Provider, string>>): KeyStatusBody {
  const has = (id: Provider) => (envKeys[id] ?? '').length > 0;
  return {
    configured: has('theirstack'),
    providers: { theirstack: has('theirstack'), enrichlayer: has('enrichlayer'), crustdata: has('crustdata'), peopledatalabs: has('peopledatalabs'), lusha: has('lusha') },
    deployment: 'local',
  };
}

export const keyStatusResponse = (body: KeyStatusBody): Response => json(200, body);
