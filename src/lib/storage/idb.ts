// IndexedDB backend. Database `integra-scraping-test`, one object store per kind of record, keyed by the numeric `id`.

import { STORE_NAMES, type Backend } from './backend';
import type { Rec, StoreName } from './types';

export const DB_NAME = 'integra-scraping-test';
/** Bump when the layout changes and add the step to `upgrade`. */
export const DB_VERSION = 1;

/** Upgrade path: each step runs only for databases older than it, so a new version adds its step and nothing else. */
function upgrade(db: IDBDatabase, oldVersion: number) {
  if (oldVersion < 1) {
    for (const name of STORE_NAMES) db.createObjectStore(name, { keyPath: 'id' });
  }
}

class IdbBackend implements Backend {
  readonly kind = 'indexeddb' as const;

  constructor(private db: IDBDatabase) {}

  /** One transaction with one request; resolves when the transaction has committed. */
  private request<T>(stores: StoreName | StoreName[], mode: IDBTransactionMode, make: (tx: IDBTransaction) => IDBRequest<T> | null): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(stores, mode);
      let result: T | undefined;
      const req = make(tx);
      if (req) req.onsuccess = () => (result = req.result);
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? req?.error ?? new Error('transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
    });
  }

  maxId(store: StoreName): Promise<number> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(store, 'readonly');
      let max = 0;
      const req = tx.objectStore(store).openKeyCursor(null, 'prev');
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor && typeof cursor.key === 'number') max = cursor.key;
      };
      tx.oncomplete = () => resolve(max);
      tx.onerror = () => reject(tx.error ?? req.error);
      tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
    });
  }

  async add(store: StoreName, rec: Rec): Promise<void> {
    await this.request(store, 'readwrite', (tx) => tx.objectStore(store).add(rec));
  }

  async put(store: StoreName, rec: Rec): Promise<void> {
    await this.request(store, 'readwrite', (tx) => tx.objectStore(store).put(rec));
  }

  async get(store: StoreName, id: number): Promise<Rec | undefined> {
    return (await this.request<Rec | undefined>(store, 'readonly', (tx) => tx.objectStore(store).get(id))) ?? undefined;
  }

  scan(store: StoreName, visit: (rec: Rec) => boolean | void): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(store, 'readonly');
      const req = tx.objectStore(store).openCursor(null, 'prev');
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (visit(cursor.value as Rec) !== false) cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? req.error);
      tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
    });
  }

  async count(store: StoreName): Promise<number> {
    return (await this.request<number>(store, 'readonly', (tx) => tx.objectStore(store).count())) ?? 0;
  }

  async clear(): Promise<void> {
    await this.request(STORE_NAMES, 'readwrite', (tx) => {
      for (const name of STORE_NAMES) tx.objectStore(name).clear();
      return null;
    });
  }
}

/** Opens the database; rejects when IndexedDB is missing or refuses to open (the store then falls back to memory). */
export function openIdb(factory: IDBFactory | undefined = globalThis.indexedDB): Promise<Backend> {
  return new Promise((resolve, reject) => {
    if (!factory) {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(DB_NAME, DB_VERSION);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = (ev) => upgrade(req.result, ev.oldVersion);
    req.onsuccess = () => {
      const db = req.result;
      // Another tab asked for a newer version: let it go ahead.
      db.onversionchange = () => db.close();
      resolve(new IdbBackend(db));
    };
    req.onerror = () => reject(req.error ?? new Error('could not open the database'));
  });
}
