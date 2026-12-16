// Keys a tester enters in Configuración. They live only in that browser: localStorage when the tester asks to
// remember them, sessionStorage (cleared when the tab closes) otherwise. Every storage access is guarded.

import { useSyncExternalStore } from 'react';
import { KEY_PROVIDERS, USER_NAME_RE, type KeyProviderId } from './constants';

export type KeyCheckState = 'ok' | 'rejected' | 'no_credits' | 'error';

export interface KeyCheck {
  state: KeyCheckState;
  /** Epoch milliseconds of the check. */
  at: number;
  balance?: number | null;
  /** Extra explanation for `error` (for example "wait a minute"). */
  detail?: string;
}

export interface StoredKey {
  value: string;
  /** true: kept in this browser (localStorage); false: only this tab (sessionStorage). */
  remember: boolean;
  savedAt: number;
  check?: KeyCheck;
}

export type BrowserKeys = Record<KeyProviderId, StoredKey | null>;

const PREFIX = 'integra-scraping-test:clave:';
const USER_KEY = 'integra-scraping-test:usuario';
const MAX_KEY_LENGTH = 512;

type Kind = 'local' | 'session';

function area(kind: Kind): Storage | null {
  try {
    const s = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

/** Keys that could not be written to storage still work for this visit. */
const memory: Partial<Record<KeyProviderId, StoredKey>> = {};
let memoryUser: string | null = null;

const emptyKeys = (): BrowserKeys => ({ theirstack: null, enrichlayer: null, crustdata: null, peopledatalabs: null, lusha: null });

function parse(raw: string | null, remember: boolean): StoredKey | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Partial<StoredKey>;
    if (typeof j.value !== 'string' || j.value === '') return null;
    const check = j.check && typeof j.check === 'object' && typeof j.check.state === 'string' ? (j.check as KeyCheck) : undefined;
    return { value: j.value, remember, savedAt: typeof j.savedAt === 'number' ? j.savedAt : 0, ...(check ? { check } : {}) };
  } catch {
    return null;
  }
}

function readFrom(kind: Kind, id: KeyProviderId): StoredKey | null {
  try {
    return parse(area(kind)?.getItem(PREFIX + id) ?? null, kind === 'local');
  } catch {
    return null;
  }
}

function dropFrom(kind: Kind, id: KeyProviderId) {
  try {
    area(kind)?.removeItem(PREFIX + id);
  } catch {
    /* storage unavailable */
  }
}

// ---------- subscription ----------

type Snapshot = { keys: BrowserKeys; user: string | null };
let cache: Snapshot | null = null;
const listeners = new Set<() => void>();

function changed() {
  cache = null;
  for (const l of [...listeners]) l();
}

let windowHooked = false;
function hookWindow() {
  if (windowHooked || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  windowHooked = true;
  // Another tab changed localStorage.
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key.startsWith(PREFIX) || e.key === USER_KEY) changed();
  });
}

export function subscribe(listener: () => void): () => void {
  hookWindow();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test helper: forget the cached snapshot and the in-memory fallback. */
export function resetKeyStore() {
  cache = null;
  memoryUser = null;
  for (const p of KEY_PROVIDERS) delete memory[p.id];
}

// ---------- reads ----------

export function readKey(id: KeyProviderId): StoredKey | null {
  return readFrom('local', id) ?? readFrom('session', id) ?? memory[id] ?? null;
}

export function hasBrowserKey(id: KeyProviderId): boolean {
  return readKey(id) !== null;
}

function snapshot(): Snapshot {
  if (!cache) {
    const keys = emptyKeys();
    for (const p of KEY_PROVIDERS) keys[p.id] = readKey(p.id);
    cache = { keys, user: readUserName() };
  }
  return cache;
}

const SERVER_SNAPSHOT = emptyKeys();

/** The keys of this browser; re-renders when one is added, changed or removed (also from another tab). */
export function useProviderKeys(): BrowserKeys {
  return useSyncExternalStore(subscribe, () => snapshot().keys, () => SERVER_SNAPSHOT);
}

/** How many providers have a key of the tester. */
export function countOwnKeys(keys: BrowserKeys): number {
  return KEY_PROVIDERS.filter((p) => keys[p.id] !== null).length;
}

// ---------- writes ----------

export type Validation = { ok: true; value: string } | { ok: false; message: string };

export function validateKeyValue(raw: string): Validation {
  const value = (raw ?? '').trim();
  if (value === '') return { ok: false, message: 'Escribe tu clave de acceso (API key).' };
  if (value.length > MAX_KEY_LENGTH) return { ok: false, message: `La clave es demasiado larga (máximo ${MAX_KEY_LENGTH} caracteres).` };
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return { ok: false, message: 'La clave no puede tener espacios ni saltos de línea. Cópiala de nuevo desde el sitio del proveedor.' };
  return { ok: true, value };
}

function writeRecord(id: KeyProviderId, rec: StoredKey): boolean {
  const target: Kind = rec.remember ? 'local' : 'session';
  const other: Kind = rec.remember ? 'session' : 'local';
  const body = JSON.stringify({ value: rec.value, savedAt: rec.savedAt, ...(rec.check ? { check: rec.check } : {}) });
  let persisted = false;
  try {
    const s = area(target);
    if (s) {
      s.setItem(PREFIX + id, body);
      persisted = true;
    }
  } catch {
    persisted = false;
  }
  if (persisted) {
    dropFrom(other, id);
    delete memory[id];
  } else {
    memory[id] = rec;
  }
  return persisted;
}

export type SaveResult = { ok: true; persisted: boolean } | { ok: false; message: string };

export function saveKey(id: KeyProviderId, value: string, remember: boolean): SaveResult {
  const v = validateKeyValue(value);
  if (!v.ok) return v;
  const persisted = writeRecord(id, { value: v.value, remember, savedAt: Date.now() });
  changed();
  return { ok: true, persisted };
}

/** Puts back a key that was just removed (the "Deshacer" action), check included. */
export function restoreKey(id: KeyProviderId, rec: StoredKey) {
  writeRecord(id, rec);
  changed();
}

export function removeKey(id: KeyProviderId) {
  dropFrom('local', id);
  dropFrom('session', id);
  delete memory[id];
  changed();
}

/** Stores the outcome of a check next to the key it belongs to. */
export function setCheck(id: KeyProviderId, check: KeyCheck) {
  const cur = readKey(id);
  if (!cur) return;
  writeRecord(id, { ...cur, check });
  changed();
}

/** `•••• 1a2b`: only the last four characters are ever shown (none for very short values). */
export function maskKey(value: string): string {
  const v = (value ?? '').trim();
  if (v === '') return '';
  return v.length >= 8 ? `•••• ${v.slice(-4)}` : '••••';
}

// ---------- tester name ----------

export function validateUserName(raw: string): Validation {
  const value = (raw ?? '').trim();
  if (value === '') return { ok: false, message: 'Escribe un nombre.' };
  if (!USER_NAME_RE.test(value)) return { ok: false, message: 'Usa solo letras sin tilde, números, punto, guion, guion bajo o @, hasta 50 caracteres y sin espacios.' };
  return { ok: true, value };
}

export function readUserName(): string | null {
  try {
    const v = area('local')?.getItem(USER_KEY) ?? null;
    if (v !== null) return USER_NAME_RE.test(v) ? v : null;
  } catch {
    /* storage unavailable */
  }
  return memoryUser;
}

export function saveUserName(raw: string): Validation {
  const v = validateUserName(raw);
  if (!v.ok) return v;
  let persisted = false;
  try {
    const s = area('local');
    if (s) {
      s.setItem(USER_KEY, v.value);
      persisted = true;
    }
  } catch {
    persisted = false;
  }
  memoryUser = persisted ? null : v.value;
  changed();
  return v;
}

export function removeUserName() {
  try {
    area('local')?.removeItem(USER_KEY);
  } catch {
    /* storage unavailable */
  }
  memoryUser = null;
  changed();
}
