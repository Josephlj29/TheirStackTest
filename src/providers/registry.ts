import { crustdata } from './crustdata';
import { enrichlayer } from './enrichlayer';
import { theirstack } from './theirstack';
import type { ProviderDefinition, ProviderId } from './types';

/**
 * Every provider the tester can switch to, in display order.
 * To add one: create its definition file, list it here, extend `ProviderId`
 * and add its proxy entry in vite.config.ts.
 */
export const PROVIDERS: ProviderDefinition[] = [theirstack, enrichlayer, crustdata];

export const DEFAULT_PROVIDER_ID: ProviderId = 'theirstack';

export function isProviderId(value: unknown): value is ProviderId {
  return PROVIDERS.some((p) => p.id === value);
}

export function getProvider(id: ProviderId): ProviderDefinition {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];
}
