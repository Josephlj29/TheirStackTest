// The page's results store. User data stays in memory and is not recovered from earlier releases' IndexedDB.

import { MemoryBackend, type Backend } from './backend';
import type { Rec, StoreName } from './types';

const errorName = (e: unknown): string => (typeof e === 'object' && e !== null && 'name' in e ? String((e as { name: unknown }).name) : '');

const isConstraint = (e: unknown) => errorName(e) === 'ConstraintError';
/** A full disk is a failed save, not a reason to forget everything that is already saved. */
const isQuota = (e: unknown) => errorName(e) === 'QuotaExceededError';

export class LocalStore {
  private backendPromise: Promise<Backend> | null = null;
  private counters: Partial<Record<StoreName, number>> = {};
  private listeners = new Set<() => void>();

  constructor(private open: () => Promise<Backend> = async () => new MemoryBackend()) {}

  private backend(): Promise<Backend> {
    this.backendPromise ??= Promise.resolve()
      .then(() => this.open())
      .catch(() => {
        queueMicrotask(() => this.notify());
        return new MemoryBackend() as Backend;
      });
    return this.backendPromise;
  }

  /** Calls `fn` when the store moves to memory (what was saved before is then out of reach until the page reloads). */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  private degrade(): Backend {
    const memory = new MemoryBackend();
    this.backendPromise = Promise.resolve(memory);
    this.counters = {};
    this.notify();
    return memory;
  }

  /** Whether what is saved lives only in memory and will be lost on reload. */
  async isVolatile(): Promise<boolean> {
    return (await this.backend()).kind === 'memory';
  }

  /** Runs one operation. An IndexedDB failure moves the store to memory and repeats the operation there once. */
  async run<T>(op: (backend: Backend) => Promise<T>): Promise<T> {
    const backend = await this.backend();
    try {
      return await op(backend);
    } catch (e) {
      if (backend.kind === 'memory' || isQuota(e)) throw e;
      return op(this.degrade());
    }
  }

  /** Adds a record under the next free id (ids grow by one per store; a clash with another tab picks a higher one). */
  insert<T extends Rec>(store: StoreName, build: (id: number) => T): Promise<T> {
    return this.run(async (backend) => {
      for (let attempt = 0; attempt < 5; attempt++) {
        const id = (this.counters[store] ?? (await backend.maxId(store))) + 1;
        this.counters[store] = id;
        const rec = build(id);
        try {
          await backend.add(store, rec);
          return rec;
        } catch (e) {
          if (!isConstraint(e)) throw e;
          this.counters[store] = await backend.maxId(store);
        }
      }
      throw new Error('could not allocate an id');
    });
  }

  get<T extends Rec>(store: StoreName, id: number): Promise<T | undefined> {
    return this.run(async (b) => (await b.get(store, id)) as T | undefined);
  }

  put(store: StoreName, rec: Rec): Promise<void> {
    return this.run((b) => b.put(store, rec));
  }

  /** Visits every record of a store, newest id first, until `visit` returns false. */
  scan<T extends Rec>(store: StoreName, visit: (rec: T) => boolean | void): Promise<void> {
    return this.run((b) => b.scan(store, (r) => visit(r as T)));
  }

  count(store: StoreName): Promise<number> {
    return this.run((b) => b.count(store));
  }

  async clear(): Promise<void> {
    await this.run((b) => b.clear());
    this.counters = {};
  }
}

let current: LocalStore | null = null;

/** The store of this page. */
export function getStore(): LocalStore {
  current ??= new LocalStore();
  return current;
}

/** Replaces the store (tests inject a memory backend or a failing one); with no argument the next call builds a fresh one. */
export function resetStore(store: LocalStore | null = null) {
  current = store;
}
