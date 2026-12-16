import { defaultConfig } from './config';
import type { BatchConfig, ProviderCode } from './types';

export const BATCH_ONLY_PROVIDERS = ['peopledatalabs', 'lusha'] as const;

/** Derive a fresh draft from server-reported availability. It never changes an existing draft or starts a run. */
export function newDraft(keys: Partial<Record<ProviderCode, boolean>> = {}): BatchConfig {
  const draft = defaultConfig();
  for (const id of BATCH_ONLY_PROVIDERS) draft.providers[id].enabled = keys[id] === true;
  return draft;
}
