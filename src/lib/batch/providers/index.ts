import type { ProviderAdapter, ProviderCode } from '../types';
import { peopledatalabsAdapter, lushaAdapter } from './onePass';
import { crustdataAdapter } from './crustdata';
import { enrichlayerAdapter } from './enrichlayer';

/** Providers of the batch, in display order. TheirStack has no people data and is not part of it. */
export const BATCH_ADAPTERS: ProviderAdapter[] = [enrichlayerAdapter, crustdataAdapter, peopledatalabsAdapter, lushaAdapter];

export function adapterOf(id: ProviderCode): ProviderAdapter {
  const adapter = BATCH_ADAPTERS.find((a) => a.id === id);
  if (!adapter) throw new Error('Proveedor no registrado.');
  return adapter;
}
