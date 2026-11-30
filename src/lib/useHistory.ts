import { useCallback, useEffect, useState } from 'react';
import { listHistory, type HistoryItem } from '../api/history';
import type { ConsultaTipo } from '../providers/types';

export interface HistoryOptions {
  /** False hides the history altogether (synthetic data, inactive workspace, operation that is not saved). */
  enabled: boolean;
  /** Whether the server has the test database configured; null while unknown. */
  storage: boolean | null;
  tipo: ConsultaTipo | null;
  /** Only this preset; null for every preset or for types without presets. */
  preset: string | null;
  limite?: number;
}

export interface HistoryList {
  /** `off`: nothing to show; `unavailable`: no database configured. */
  state: 'off' | 'unavailable' | 'loading' | 'ready' | 'error';
  items: HistoryItem[];
  /** Identifies what `items` answers (type and preset), so callers can tell a stale list from the current one. */
  key: string | null;
  reload: () => void;
}

/** Saved consultas of one type (and preset), newest first. Reads once per change of type or preset and on `reload`. */
export function useHistory({ enabled, storage, tipo, preset, limite }: HistoryOptions): HistoryList {
  const [loaded, setLoaded] = useState<{ key: string; items: HistoryItem[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const key = tipo ? `${tipo}|${preset ?? '*'}` : null;
  const active = enabled && tipo !== null && storage === true;

  useEffect(() => {
    if (!active || !tipo || !key) return;
    let live = true;
    setFailed(null);
    void listHistory({ tipo, preset, limite }).then((res) => {
      if (!live) return;
      if (res.status === 'ok') setLoaded({ key, items: res.items });
      else setFailed(key);
    });
    return () => {
      live = false;
    };
  }, [active, tipo, preset, limite, key, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  if (!enabled || tipo === null) return { state: 'off', items: [], key, reload };
  if (storage === false) return { state: 'unavailable', items: [], key, reload };
  if (failed === key) return { state: 'error', items: [], key, reload };
  if (loaded && loaded.key === key) return { state: 'ready', items: loaded.items, key, reload };
  return { state: 'loading', items: [], key, reload };
}
