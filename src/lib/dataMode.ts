import type { ProviderId } from '../providers/types';

/**
 * Where a provider's answers come from:
 * - `examples`: the responses the provider's documentation shows (documented scenarios).
 * - `synthetic`: invented records that follow the tester's filters.
 * - `real`: the provider's service (spends credits).
 */
export type DataMode = 'examples' | 'synthetic' | 'real';

export const DATA_MODES: { id: DataMode; label: string }[] = [
  { id: 'examples', label: 'Ejemplos' },
  { id: 'synthetic', label: 'Sintéticos' },
  { id: 'real', label: 'Reales' },
];

/** Stamp shown on results that did not come from the service. */
export function simulationMarker(synthetic?: boolean): string {
  return synthetic ? 'Datos sintéticos' : 'Ejemplo de la documentación';
}

function storageKey(id: ProviderId): string {
  return `integra-scraping-test:datos:${id}`;
}

/** Saved choice of one provider. The value `simulated` (stored by the previous version) means `examples`. */
export function readDataMode(id: ProviderId): DataMode {
  try {
    const saved = localStorage.getItem(storageKey(id));
    if (saved === 'real' || saved === 'synthetic') return saved;
  } catch {
    /* storage unavailable */
  }
  return 'examples';
}

export function writeDataMode(id: ProviderId, mode: DataMode) {
  try {
    localStorage.setItem(storageKey(id), mode);
  } catch {
    /* storage unavailable: the choice still works for this visit */
  }
}

// ---------- Confirmation before spending credits ----------

function confirmKey(id: ProviderId): string {
  return `integra-scraping-test:sin-confirmar:${id}`;
}

/** Whether the tester asked not to be asked again about spending credits during this session. */
export function readSkipConfirm(id: ProviderId): boolean {
  try {
    return sessionStorage.getItem(confirmKey(id)) === '1';
  } catch {
    return false;
  }
}

export function writeSkipConfirm(id: ProviderId) {
  try {
    sessionStorage.setItem(confirmKey(id), '1');
  } catch {
    /* storage unavailable: the dialog just keeps asking */
  }
}
