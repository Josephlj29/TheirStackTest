import type { ProviderId } from '../providers/types';

/** Where a provider's answers come from: the documented responses (simulated) or the provider's service (real). */
export type DataMode = 'simulated' | 'real';

function storageKey(id: ProviderId): string {
  return `integra-scraping-test:datos:${id}`;
}

/** Saved choice of one provider; simulated unless the tester picked real on this browser. */
export function readDataMode(id: ProviderId): DataMode {
  try {
    if (localStorage.getItem(storageKey(id)) === 'real') return 'real';
  } catch {
    /* storage unavailable */
  }
  return 'simulated';
}

export function writeDataMode(id: ProviderId, mode: DataMode) {
  try {
    localStorage.setItem(storageKey(id), mode);
  } catch {
    /* storage unavailable: the choice still works for this visit */
  }
}
