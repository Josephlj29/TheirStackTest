import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handlePeople, handleRewrittenPeople, isSameOrigin } from './people';

const USAGE = '/lusha/v3/account/usage';
const SITE = 'https://integra-test.vercel.app';
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ pricing: { api_search: 1 } })));
});
afterEach(() => vi.unstubAllGlobals());

const req = (headers: Record<string, string> = {}, url = SITE + '/__people' + USAGE) => new Request(url, { headers: { 'x-integra-clave': 'tester-lusha-key-1', ...headers } });
const prod = (r: Request) => handlePeople(r, USAGE, { fetchImpl: fetchMock as unknown as typeof fetch });

describe('same-origin check', () => {
  it('accepts the page of the same origin and a missing Origin', () => {
    expect(isSameOrigin(req({ origin: SITE }))).toBe(true);
    expect(isSameOrigin(req())).toBe(true);
    expect(isSameOrigin(req({ 'sec-fetch-site': 'same-origin' }))).toBe(true);
    expect(isSameOrigin(req({ 'sec-fetch-site': 'same-site' }))).toBe(true);
    expect(isSameOrigin(req({ origin: 'http://localhost:5180' }, 'http://localhost:5180/__people' + USAGE))).toBe(true);
  });

  it('accepts the origin that matches the Host the browser used when the request URL differs', () => {
    expect(isSameOrigin(req({ origin: SITE, 'x-forwarded-host': 'integra-test.vercel.app' }, 'http://internal:3000/x'))).toBe(true);
  });

  it('rejects another origin, a null origin and cross-site fetches', () => {
    expect(isSameOrigin(req({ origin: 'https://evil.example.com' }))).toBe(false);
    expect(isSameOrigin(req({ origin: 'null' }))).toBe(false);
    expect(isSameOrigin(req({ origin: 'http://integra-test.vercel.app' }))).toBe(false);
    expect(isSameOrigin(req({ 'sec-fetch-site': 'cross-site' }))).toBe(false);
    expect(isSameOrigin(req({ origin: SITE, 'sec-fetch-site': 'cross-site' }))).toBe(false);
  });
});

describe('/__people in the deployed build', () => {
  it('works on the Vercel domain with the key from the header', async () => {
    const res = await prod(req({ origin: SITE }));
    expect(res.status).toBe(200);
    expect(new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers).get('api_key')).toBe('tester-lusha-key-1');
  });

  it('refuses a cross-site call with 403 and never reaches the provider', async () => {
    const res = await prod(req({ origin: 'https://evil.example.com', 'sec-fetch-site': 'cross-site' }));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('has no server keys: without the header it answers 401', async () => {
    process.env.LUSHA_API_KEY = 'env-secret-should-not-be-read';
    try {
      const res = await prod(new Request(SITE + '/__people' + USAGE));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'not_configured' });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      delete process.env.LUSHA_API_KEY;
    }
  });

  it('rebuilds the route from the rewrite parameter', async () => {
    vi.stubGlobal('fetch', fetchMock);
    const ok = await handleRewrittenPeople(req({}, SITE + '/api/people?__path=lusha%2Fv3%2Faccount%2Fusage'));
    expect(ok.status).toBe(200);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.lusha.com/v3/account/usage');
    const none = await handleRewrittenPeople(req({}, SITE + '/api/people'));
    expect(none.status).toBe(400);
  });
});
