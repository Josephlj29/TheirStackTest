import type { ProviderAdapter, ProviderCode } from '../types';
import { crustdataAdapter } from './crustdata';
import { enrichlayerAdapter } from './enrichlayer';

/** Providers of the batch, in display order. TheirStack has no people data and is not part of it. */
export const BATCH_ADAPTERS: ProviderAdapter[] = [enrichlayerAdapter, crustdataAdapter];

export function adapterOf(id: ProviderCode): ProviderAdapter {
  return BATCH_ADAPTERS.find((a) => a.id === id) ?? enrichlayerAdapter;
}
