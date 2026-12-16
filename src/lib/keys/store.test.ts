import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from './testStorage';
import {
  countOwnKeys,
  hasBrowserKey,
  maskKey,
  readKey,
  readUserName,
  removeKey,
  removeUserName,
  resetKeyStore,
  restoreKey,
  saveKey,
  saveUserName,
  setCheck,
  subscribe,
  validateKeyValue,
  validateUserName,
} from './store';

const KEY = 'sk-test-1234567890abcd';
let local: Storage;
let session: Storage;

beforeEach(() => {
  local = memoryStorage();
  session = memoryStorage();
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', session);
  resetKeyStore();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('key store', () => {
  it('saves, reads and removes a key', () => {
    expect(readKey('theirstack')).toBeNull();
    expect(saveKey('theirstack', `  ${KEY}  `, false)).toEqual({ ok: true, persisted: true });
    expect(readKey('theirstack')?.value).toBe(KEY);
    expect(hasBrowserKey('theirstack')).toBe(true);
    expect(hasBrowserKey('lusha')).toBe(false);
    removeKey('theirstack');
    expect(readKey('theirstack')).toBeNull();
  });

  it('remember goes to localStorage, otherwise to sessionStorage, never both', () => {
    saveKey('crustdata', KEY, true);
    expect(local.getItem('integra-scraping-test:clave:crustdata')).toContain(KEY);
    expect(session.getItem('integra-scraping-test:clave:crustdata')).toBeNull();
    expect(readKey('crustdata')?.remember).toBe(true);

    saveKey('crustdata', KEY, false);
    expect(session.getItem('integra-scraping-test:clave:crustdata')).toContain(KEY);
    expect(local.getItem('integra-scraping-test:clave:crustdata')).toBeNull();
    expect(readKey('crustdata')?.remember).toBe(false);
  });

  it('rejects empty, spaced, control-character and oversized values', () => {
    expect(validateKeyValue('   ').ok).toBe(false);
    expect(validateKeyValue('abc def').ok).toBe(false);
    expect(validateKeyValue('abc\ndef').ok).toBe(false);
    expect(validateKeyValue('abc\u0007def').ok).toBe(false);
    expect(validateKeyValue('a'.repeat(513)).ok).toBe(false);
    expect(validateKeyValue('a'.repeat(512)).ok).toBe(true);
    const res = saveKey('lusha', 'bad key', true);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/espacios/);
    expect(readKey('lusha')).toBeNull();
  });

  it('masks everything but the last four characters', () => {
    expect(maskKey('sk-test-1234567890abcd')).toBe('•••• abcd');
    expect(maskKey('short')).toBe('••••');
    expect(maskKey('')).toBe('');
    expect(maskKey(KEY)).not.toContain('sk-test');
  });

  it('keeps working when storage throws (key lives in memory for the visit)', () => {
    vi.stubGlobal('localStorage', memoryStorage({ throws: true }));
    vi.stubGlobal('sessionStorage', memoryStorage({ throws: true }));
    expect(saveKey('peopledatalabs', KEY, true)).toEqual({ ok: true, persisted: false });
    expect(readKey('peopledatalabs')?.value).toBe(KEY);
    removeKey('peopledatalabs');
    expect(readKey('peopledatalabs')).toBeNull();
    expect(saveUserName('ana.perez').ok).toBe(true);
    expect(readUserName()).toBe('ana.perez');
  });

  it('works when there is no storage at all', () => {
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('sessionStorage', undefined);
    expect(readKey('theirstack')).toBeNull();
    expect(saveKey('theirstack', KEY, false).ok).toBe(true);
    expect(readKey('theirstack')?.value).toBe(KEY);
  });

  it('ignores corrupt stored records', () => {
    local.setItem('integra-scraping-test:clave:lusha', '{not json');
    session.setItem('integra-scraping-test:clave:theirstack', JSON.stringify({ value: 42 }));
    expect(readKey('lusha')).toBeNull();
    expect(readKey('theirstack')).toBeNull();
  });

  it('stores the check next to the key and restores a removed key with it', () => {
    saveKey('enrichlayer', KEY, false);
    setCheck('enrichlayer', { state: 'ok', at: 1, balance: 120 });
    const rec = readKey('enrichlayer')!;
    expect(rec.check).toEqual({ state: 'ok', at: 1, balance: 120 });
    removeKey('enrichlayer');
    setCheck('enrichlayer', { state: 'ok', at: 2 });
    expect(readKey('enrichlayer')).toBeNull();
    restoreKey('enrichlayer', rec);
    expect(readKey('enrichlayer')?.check?.balance).toBe(120);
  });

  it('notifies subscribers on every change and stops after unsubscribe', () => {
    const fn = vi.fn();
    const off = subscribe(fn);
    saveKey('theirstack', KEY, false);
    setCheck('theirstack', { state: 'rejected', at: 1 });
    removeKey('theirstack');
    expect(fn).toHaveBeenCalledTimes(3);
    off();
    saveKey('theirstack', KEY, false);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('counts the providers with an own key', () => {
    saveKey('theirstack', KEY, false);
    saveKey('lusha', KEY, true);
    const keys = { theirstack: readKey('theirstack'), enrichlayer: null, crustdata: null, peopledatalabs: null, lusha: readKey('lusha') };
    expect(countOwnKeys(keys)).toBe(2);
  });
});

describe('tester name', () => {
  it('accepts letters, digits and . _ @ -', () => {
    for (const ok of ['ana', 'ana.perez', 'a_b-c@bsg', 'X'.repeat(50)]) expect(validateUserName(ok).ok).toBe(true);
  });

  it('rejects empty, spaced, accented and too long names', () => {
    for (const bad of ['', '   ', 'ana perez', 'ánа', 'ana/perez', 'X'.repeat(51)]) expect(validateUserName(bad).ok).toBe(false);
  });

  it('saves and removes the name', () => {
    expect(saveUserName(' ana.perez ')).toEqual({ ok: true, value: 'ana.perez' });
    expect(readUserName()).toBe('ana.perez');
    expect(saveUserName('mal nombre').ok).toBe(false);
    expect(readUserName()).toBe('ana.perez');
    removeUserName();
    expect(readUserName()).toBeNull();
  });
});
