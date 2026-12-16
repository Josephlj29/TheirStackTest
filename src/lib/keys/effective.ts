import { KEY_PROVIDERS, type KeyProviderId } from './constants';

/** A provider is available when the server holds its key or the tester entered their own. */
export function effectiveProviders(
  serverProviders: Partial<Record<KeyProviderId, boolean>>,
  browserKeys: Partial<Record<KeyProviderId, { value: string } | null>>,
): Record<KeyProviderId, boolean> {
  const out = {} as Record<KeyProviderId, boolean>;
  for (const { id } of KEY_PROVIDERS) out[id] = serverProviders[id] === true || !!browserKeys[id]?.value;
  return out;
}
