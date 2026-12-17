import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEY_HEADER, QUERY_HEADER } from './constants';
import { keyHeaders, providerFetch, queryHeader } from './fetch';
import { resetKeyStore, saveKey } from './store';
import { memoryStorage } from './testStorage';

let fetchMock: ReturnType<typeof vi.fn>;
const sent = (i = 0) => {
  const init = fetchMock.mock.calls[i][1] as RequestInit;
  return new Headers(init.headers);
};

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('sessionStorage', memoryStorage());
  fetchMock = vi.fn(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  resetKeyStore();
});
afterEach(() => vi.unstubAllGlobals());

describe('providerFetch', () => {
  it('sends no key header when the browser has no key', async () => {
    expect(keyHeaders('theirstack')).toEqual({});
    await providerFetch('theirstack', '/api-theirstack/x', { headers: { Accept: 'application/json' } });
    expect(sent().has(KEY_HEADER)).toBe(false);
    expect(sent().get('accept')).toBe('application/json');
  });

  it('sends the key of the right provider only', async () => {
    saveKey('crustdata', 'crust-key-123456', false);
    saveKey('lusha', 'lusha-key-123456', true);
    await providerFetch('crustdata', '/api-crustdata/account/credits');
    await providerFetch('lusha', '/__people/lusha/v3/account/usage');
    await providerFetch('enrichlayer', '/api-enrichlayer/api/v2/credit-balance');
    expect(sent(0).get(KEY_HEADER)).toBe('crust-key-123456');
    expect(sent(1).get(KEY_HEADER)).toBe('lusha-key-123456');
    expect(sent(2).has(KEY_HEADER)).toBe(false);
  });

  it('keeps method, body and the other headers', async () => {
    saveKey('theirstack', 'ts-key-1234567', false);
    await providerFetch('theirstack', '/api-theirstack/v1/jobs/search', { method: 'POST', body: '{"a":1}', headers: { 'Content-Type': 'application/json' } });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"a":1}');
    expect(sent().get('content-type')).toBe('application/json');
    expect(fetchMock.mock.calls[0][0]).toBe('/api-theirstack/v1/jobs/search');
  });

  it('copies the query string into x-integra-query, percent-encoded, and only when there is one', async () => {
    await providerFetch('enrichlayer', '/api-enrichlayer/api/v2/profile?profile_url=https%3A%2F%2Fwww.linkedin.com%2Fin%2Fx&skills=include');
    await providerFetch('enrichlayer', '/api-enrichlayer/api/v2/company?name=Compañía Ñ');
    await providerFetch('enrichlayer', '/api-enrichlayer/api/v2/credit-balance');
    expect(sent(0).get(QUERY_HEADER)).toBe('profile_url=https%3A%2F%2Fwww.linkedin.com%2Fin%2Fx&skills=include');
    expect(sent(1).get(QUERY_HEADER)).toBe('name=Compa%C3%B1%C3%ADa%20%C3%91');
    expect(sent(2).has(QUERY_HEADER)).toBe(false);
    expect(queryHeader('/x?')).toEqual({});
  });
});
