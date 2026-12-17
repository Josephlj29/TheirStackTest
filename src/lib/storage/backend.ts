// The two ways to keep records in this browser behind one small interface: IndexedDB (see idb.ts) and plain memory,
// which is also the fallback when IndexedDB is not available (private windows, blocked storage).

import type { Rec, StoreName } from './types';

export interface Backend {
  readonly kind: 'indexeddb' | 'memory';
  /** Highest `id` in the store; 0 when it is empty. */
  maxId(store: StoreName): Promise<number>;
  /** Inserts a record; rejects with a `ConstraintError` when its `id` is taken. */
  add(store: StoreName, rec: Rec): Promise<void>;
  /** Inserts or replaces a record. */
  put(store: StoreName, rec: Rec): Promise<void>;
  get(store: StoreName, id: number): Promise<Rec | undefined>;
  /** Visits the records of a store, newest `id` first, until `visit` returns false. */
  scan(store: StoreName, visit: (rec: Rec) => boolean | void): Promise<void>;
  count(store: StoreName): Promise<number>;
  /** Empties every store. */
  clear(): Promise<void>;
}

export const STORE_NAMES: StoreName[] = ['consultas', 'lotes'];

export class ConstraintError extends Error {
  constructor(message = 'id already exists') {
    super(message);
    this.name = 'ConstraintError';
  }
}

/** Independent copy, like the one IndexedDB makes: callers never share objects with the store. */
export function copyOf<T>(value: T): T {
  return typeof structuredClone === 'function' ? structuredClone(value) : (JSON.parse(JSON.stringify(value)) as T);
}

export class MemoryBackend implements Backend {
  readonly kind = 'memory' as const;
  private data: Record<StoreName, Map<number, Rec>> = { consultas: new Map(), lotes: new Map() };

  async maxId(store: StoreName): Promise<number> {
    let max = 0;
    for (const id of this.data[store].keys()) if (id > max) max = id;
    return max;
  }

  async add(store: StoreName, rec: Rec): Promise<void> {
    if (this.data[store].has(rec.id)) throw new ConstraintError();
    this.data[store].set(rec.id, copyOf(rec));
  }

  async put(store: StoreName, rec: Rec): Promise<void> {
    this.data[store].set(rec.id, copyOf(rec));
  }

  async get(store: StoreName, id: number): Promise<Rec | undefined> {
    const rec = this.data[store].get(id);
    return rec ? copyOf(rec) : undefined;
  }

  async scan(store: StoreName, visit: (rec: Rec) => boolean | void): Promise<void> {
    const ids = [...this.data[store].keys()].sort((a, b) => b - a);
    for (const id of ids) {
      const rec = this.data[store].get(id);
      if (rec && visit(copyOf(rec)) === false) return;
    }
  }

  async count(store: StoreName): Promise<number> {
    return this.data[store].size;
  }

  async clear(): Promise<void> {
    for (const name of STORE_NAMES) this.data[name].clear();
  }
}
