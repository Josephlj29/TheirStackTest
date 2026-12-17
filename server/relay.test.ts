import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleRelay, handleRewrittenRelay, RELAY_MAX_BODY, validateRelayPath, type RelayOptions } from './relay';

const KEY = 'tester-secret-key-99';
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response('{"ok":1}', { status: 200, headers: { 'content-type': 'application/json', 'x-credits-charged': '2', 'set-cookie': 'a=b', 'x-evil': '1', 'retry-after': '3' } }));
});
afterEach(() => vi.unstubAllGlobals());

const opts = (extra: RelayOptions = {}): RelayOptions => ({ fetchImpl: fetchMock as unknown as typeof fetch, ...extra });
const req = (init: RequestInit & { key?: string | null } = {}) => {
  const { key, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (key !== null) headers.set('x-integra-clave', key ?? KEY);
  return new Request('https://app.vercel.app/x', { method: 'GET', ...rest, headers });
};
const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const sent = () => ({ url: fetchMock.mock.calls[0][0] as string, init: fetchMock.mock.calls[0][1] as RequestInit });
const sentHeaders = () => new Headers(sent().init.headers);

describe('validateRelayPath', () => {
  it('accepts the prefixes the app uses', () => {
    expect(validateRelayPath('theirstack', '/v1/jobs/search')).toBe('/v1/jobs/search');
    expect(validateRelayPath('theirstack', '/v0/x')).toBe('/v0/x');
    expect(validateRelayPath('theirstack', '/openapi.json')).toBe('/openapi.json');
    expect(validateRelayPath('enrichlayer', '/api/v2/company/employees/')).toBe('/api/v2/company/employees/');
    expect(validateRelayPath('enrichlayer', '/docs/api/v2/openapi.json')).toBe('/docs/api/v2/openapi.json');
    for (const g of ['person', 'company', 'job', 'social_post', 'web', 'account']) expect(validateRelayPath('crustdata', `/${g}/search`)).toBe(`/${g}/search`);
  });

  it('rejects paths outside the allowlist, per provider', () => {
    expect(validateRelayPath('theirstack', '/api/v2/profile')).toBeNull();
    expect(validateRelayPath('theirstack', '/v1')).toBeNull();
    expect(validateRelayPath('theirstack', '/v1/')).toBeNull();
    expect(validateRelayPath('theirstack', '/admin/users')).toBeNull();
    expect(validateRelayPath('enrichlayer', '/v1/jobs')).toBeNull();
    expect(validateRelayPath('enrichlayer', '/docs/other.json')).toBeNull();
    expect(validateRelayPath('crustdata', '/openapi.json')).toBeNull();
    expect(validateRelayPath('crustdata', '/internal/x')).toBeNull();
  });

  it('rejects traversal, double slashes, encodings, control characters and host tricks', () => {
    for (const bad of [
      '/v1/../admin',
      '/v1/./x',
      '/v1/..',
      '/v1//x',
      '//evil.com/v1/x',
      '/v1/%2e%2e/x',
      '/v1/%2F/x',
      '/v1/a%5Cb',
      '/v1/a\\b',
      '/v1/a\nb',
      '/v1/a\u0000b',
      '/v1/a b',
      '/v1/x?y=1',
      '/v1/x#y',
      '/v1/@evil.com/x',
      '/v1/a:b',
      'v1/x',
      '',
      '/v1/' + 'a'.repeat(400),
    ])
      expect(validateRelayPath('theirstack', bad), JSON.stringify(bad)).toBeNull();
  });
});

describe('handleRelay: calls and headers', () => {
  it('calls the fixed host with the key from the header and nothing else from the client', async () => {
    const res = await handleRelay(
      req({ headers: { accept: 'application/json', cookie: 'sid=1', authorization: 'Bearer client', 'x-forwarded-for': '1.2.3.4', 'x-evil': '1' } }),
      'theirstack',
      '/v1/billing/credit-balance',
      '?a=1',
      opts(),
    );
    expect(res.status).toBe(200);
    expect(sent().url).toBe('https://api.theirstack.com/v1/billing/credit-balance?a=1');
    const h = sentHeaders();
    expect(h.get('authorization')).toBe(`Bearer ${KEY}`);
    expect(h.get('x-integra-clave')).toBeNull();
    expect(h.get('cookie')).toBeNull();
    expect(h.get('x-evil')).toBeNull();
    expect(h.get('x-api-version')).toBeNull();
    expect(sent().init.redirect).toBe('manual');
  });

  it('sends the API version header to Crustdata on every authenticated call', async () => {
    await handleRelay(req(), 'crustdata', '/account/balance', '', opts());
    expect(sent().url).toBe('https://api.crustdata.com/account/balance');
    expect(sentHeaders().get('x-api-version')).toBe('2025-11-01');
    expect(sentHeaders().get('authorization')).toBe(`Bearer ${KEY}`);
  });

  it('forwards only the allowlisted response headers and passes status and body through', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"e":1}', { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '7', 'x-credits-remaining': '9', 'x-credits-used': '1', 'set-cookie': 's=1', server: 'x', 'x-ratelimit-limit': '5' } }));
    const res = await handleRelay(req(), 'enrichlayer', '/api/v2/profile', '?url=https%3A%2F%2Fx.com%2Fin%2Fa', opts());
    expect(res.status).toBe(429);
    expect(await res.text()).toBe('{"e":1}');
    expect(res.headers.get('retry-after')).toBe('7');
    expect(res.headers.get('x-credits-remaining')).toBe('9');
    expect(res.headers.get('x-credits-used')).toBe('1');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('server')).toBeNull();
    expect(res.headers.get('x-ratelimit-limit')).toBeNull();
    expect(sent().url).toBe('https://enrichlayer.com/api/v2/profile?url=https%3A%2F%2Fx.com%2Fin%2Fa');
  });

  it('forwards the credit headers of a normal answer', async () => {
    const res = await handleRelay(req(json({ q: 1 })), 'theirstack', '/v1/jobs/search', '', opts());
    expect(res.headers.get('x-credits-charged')).toBe('2');
    expect(res.headers.get('x-evil')).toBeNull();
    expect(sent().init.body).toBe('{"q":1}');
    expect(sentHeaders().get('content-type')).toBe('application/json');
  });
});

describe('handleRelay: keys', () => {
  it('answers 401 not_configured without a key, and never calls the provider', async () => {
    const res = await handleRelay(req({ key: null }), 'theirstack', '/v1/jobs/search', '', opts());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('treats a malformed header as no key', async () => {
    const res = await handleRelay(req({ key: 'bad key' }), 'crustdata', '/person/search', '', opts());
    expect(res.status).toBe(401);
  });

  it('ignores the environment in production mode: server keys count only when the dev server passes them in', async () => {
    process.env.THEIRSTACK_API_KEY = 'env-secret-should-not-be-read';
    try {
      const res = await handleRelay(req({ key: null }), 'theirstack', '/v1/jobs/search', '', opts());
      expect(res.status).toBe(401);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      delete process.env.THEIRSTACK_API_KEY;
    }
  });

  it('falls back to the dev env key only when it is passed in, and the header still wins', async () => {
    await handleRelay(req({ key: null }), 'enrichlayer', '/api/v2/credit-balance', '', opts({ envKeys: { enrichlayer: 'dev-env-key-123' } }));
    expect(sentHeaders().get('authorization')).toBe('Bearer dev-env-key-123');
    fetchMock.mockClear();
    await handleRelay(req(), 'enrichlayer', '/api/v2/credit-balance', '', opts({ envKeys: { enrichlayer: 'dev-env-key-123' } }));
    expect(sentHeaders().get('authorization')).toBe(`Bearer ${KEY}`);
  });

  it('lets the public spec documents go without a key and without sending one', async () => {
    const a = await handleRelay(req({ key: null }), 'theirstack', '/openapi.json', '', opts());
    expect(a.status).toBe(200);
    expect(sentHeaders().get('authorization')).toBeNull();
    fetchMock.mockClear();
    const b = await handleRelay(req(), 'enrichlayer', '/docs/api/v2/openapi.json', '', opts());
    expect(b.status).toBe(200);
    expect(sent().url).toBe('https://enrichlayer.com/docs/api/v2/openapi.json');
    expect(sentHeaders().get('authorization')).toBeNull();
  });

  it('never puts the key in a response, an error or the provider URL', async () => {
    const outs: Response[] = [];
    outs.push(await handleRelay(req(), 'theirstack', '/v1/x', '', opts()));
    fetchMock.mockRejectedValueOnce(new Error(`boom ${KEY}`));
    outs.push(await handleRelay(req(), 'theirstack', '/v1/x', '', opts()));
    outs.push(await handleRelay(req(), 'theirstack', '/v1/../x', '', opts()));
    outs.push(await handleRelay(req({ key: null }), 'theirstack', '/v1/x', '', opts()));
    for (const o of outs) {
      expect(await o.text()).not.toContain(KEY);
      for (const [, v] of o.headers) expect(v).not.toContain(KEY);
    }
    expect(outs[1].status).toBe(502);
    expect(fetchMock.mock.calls.every((c) => !String(c[0]).includes(KEY))).toBe(true);
  });
});

describe('handleRelay: limits', () => {
  it('allows only GET and POST', async () => {
    for (const method of ['PUT', 'DELETE', 'PATCH']) {
      const res = await handleRelay(req({ method }), 'theirstack', '/v1/x', '', opts());
      expect(res.status).toBe(405);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 400 for a path outside the allowlist or a bad query', async () => {
    expect((await handleRelay(req(), 'theirstack', '/v1/../etc', '', opts())).status).toBe(400);
    expect((await handleRelay(req(), 'theirstack', '/v1/x', '?a=\u0001', opts())).status).toBe(400);
    expect((await handleRelay(req(), 'theirstack', '/v1/x', '?' + 'a'.repeat(5000), opts())).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects bodies that are too big, not JSON, or not declared as JSON', async () => {
    const big = await handleRelay(req(json({ pad: 'a'.repeat(RELAY_MAX_BODY) })), 'theirstack', '/v1/x', '', opts());
    expect(big.status).toBe(413);
    const bad = await handleRelay(req({ method: 'POST', body: '{nope', headers: { 'content-type': 'application/json' } }), 'theirstack', '/v1/x', '', opts());
    expect(bad.status).toBe(400);
    const plain = await handleRelay(req({ method: 'POST', body: '{"a":1}', headers: { 'content-type': 'text/plain' } }), 'theirstack', '/v1/x', '', opts());
    expect(plain.status).toBe(415);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 504 when the provider takes longer than the timeout', async () => {
    fetchMock.mockImplementationOnce((_u: string, init: RequestInit) => new Promise((_r, reject) => init.signal!.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))));
    const res = await handleRelay(req(), 'theirstack', '/v1/x', '', opts({ timeoutMs: 10 }));
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({ ok: false, error: 'upstream_timeout' });
  });
});

describe('handleRewrittenRelay (the Vercel entry point)', () => {
  const call = (qs: string, init: RequestInit = {}) => handleRewrittenRelay(new Request(`https://app.vercel.app/api/relay?${qs}`, { headers: { 'x-integra-clave': KEY }, ...init }), opts());

  it('rebuilds the provider path and keeps the client query string', async () => {
    const res = await call('__prov=crustdata&__path=person%2Fsearch&limit=5&q=a%20b');
    expect(res.status).toBe(200);
    expect(sent().url).toBe('https://api.crustdata.com/person/search?limit=5&q=a+b');
  });

  it('rejects an unknown provider and repeated or missing routing parameters', async () => {
    expect((await call('__prov=evil&__path=v1/x')).status).toBe(400);
    expect((await call('__path=v1/x')).status).toBe(400);
    expect((await call('__prov=theirstack&__prov=crustdata&__path=v1/x')).status).toBe(400);
    expect((await call('__prov=theirstack&__path=v1/x&__path=v1/y')).status).toBe(400);
    expect((await call('__prov=theirstack&__path=v1%2F..%2Fx')).status).toBe(400);
    expect((await call('__prov=theirstack&__path=')).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const withQuery = (q: string) => ({ headers: { 'x-integra-clave': KEY, 'x-integra-query': q } });

  it('falls back to the x-integra-query copy when the rewrite dropped the query string', async () => {
    const res = await call('__prov=enrichlayer&__path=api%2Fv2%2Fprofile', withQuery('profile_url=https%3A%2F%2Fwww.linkedin.com%2Fin%2Fx&skills=include'));
    expect(res.status).toBe(200);
    expect(sent().url).toBe('https://enrichlayer.com/api/v2/profile?profile_url=https%3A%2F%2Fwww.linkedin.com%2Fin%2Fx&skills=include');
  });

  it('prefers the query string that reached the URL over the header copy', async () => {
    await call('__prov=crustdata&__path=person%2Fsearch&limit=5', withQuery('limit=99'));
    expect(sent().url).toBe('https://api.crustdata.com/person/search?limit=5');
  });

  it('validates the header copy like any query string and never forwards the header', async () => {
    expect((await call('__prov=crustdata&__path=person%2Fsearch', withQuery('a=%0Ab' + 'x'.repeat(20000)))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    await call('__prov=crustdata&__path=person%2Fsearch', withQuery('limit=5'));
    expect(sentHeaders().has('x-integra-query')).toBe(false);
  });
});
