import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handlePeople, resolveCall } from './people';

type Handler = (req: Request, path: string) => Promise<Response>;

/** Dev-mode handler: server keys as a fallback and the localhost host guard, like the Vite middleware. */
function handlerOf(keys: { peopledatalabs: string; lusha: string }): Handler {
  return (req, path) => handlePeople(req, path, { envKeys: keys, localOnly: true });
}

async function call(handler: Handler, req: { method: string; url: string; body?: unknown; headers?: Record<string, string> }) {
  const text = req.body === undefined ? '' : JSON.stringify(req.body);
  const headers = new Headers({ host: 'localhost:5180', ...(req.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(req.headers ?? {}) });
  const request = new Request('http://localhost:5180' + req.url, { method: req.method, headers, body: text || undefined });
  const res = await handler(request, req.url);
  return { status: res.status, body: await res.text() };
}

let fetchMock: ReturnType<typeof vi.fn>;
const upstreamHeaders = () => new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers);

beforeEach(() => {
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ pricing: { api_search: 1 }, status: 200, data: { secret: 'x' } })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const USAGE = '/lusha/v3/account/usage';
const AUTO = '/peopledatalabs/v5/autocomplete';

describe('/__people key resolution', () => {
  it('uses the key of the header when the server has none', async () => {
    const out = await call(handlerOf({ peopledatalabs: '', lusha: '' }), { method: 'GET', url: USAGE, headers: { 'x-integra-clave': 'tester-lusha-key-1' } });
    expect(out.status).toBe(200);
    expect(upstreamHeaders().get('api_key')).toBe('tester-lusha-key-1');
  });

  it('prefers the header over the server key and ignores an invalid header', async () => {
    const h = handlerOf({ peopledatalabs: '', lusha: 'server-lusha-key' });
    await call(h, { method: 'GET', url: USAGE, headers: { 'x-integra-clave': 'tester-lusha-key-1' } });
    expect(upstreamHeaders().get('api_key')).toBe('tester-lusha-key-1');
    fetchMock.mockClear();
    await call(h, { method: 'GET', url: USAGE, headers: { 'x-integra-clave': 'bad key' } });
    expect(upstreamHeaders().get('api_key')).toBe('server-lusha-key');
  });

  it('answers 401 not_configured only when neither key exists', async () => {
    const out = await call(handlerOf({ peopledatalabs: '', lusha: '' }), { method: 'GET', url: USAGE, headers: { 'x-integra-clave': 'short' } });
    expect(out.status).toBe(401);
    expect(JSON.parse(out.body)).toEqual({ error: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never echoes the key in a response or an error body', async () => {
    const key = 'tester-secret-key-99';
    const h = handlerOf({ peopledatalabs: '', lusha: '' });
    const ok = await call(h, { method: 'GET', url: USAGE, headers: { 'x-integra-clave': key } });
    fetchMock.mockResolvedValueOnce(new Response('{"echo":"tester-secret-key-99"}', { status: 401 }));
    const rejected = await call(h, { method: 'GET', url: USAGE, headers: { 'x-integra-clave': key } });
    fetchMock.mockRejectedValueOnce(new Error(`boom ${key}`));
    const down = await call(h, { method: 'GET', url: USAGE, headers: { 'x-integra-clave': key } });
    for (const out of [ok, rejected, down]) expect(out.body).not.toContain(key);
    expect(rejected.status).toBe(401);
    expect(JSON.parse(rejected.body)).toEqual({ error: 'provider_rejected' });
    expect(down.status).toBe(502);
  });

  it('keeps the origin check', async () => {
    const out = await call(handlerOf({ peopledatalabs: 'k'.repeat(10), lusha: '' }), { method: 'GET', url: AUTO, headers: { host: 'evil.example.com' } });
    expect(out.status).toBe(403);
  });
});

describe('People Data Labs autocomplete (key check)', () => {
  it('is an allowlisted GET with a fixed upstream query', () => {
    const c = resolveCall(AUTO, 'GET', null);
    expect(c).toMatchObject({ id: 'peopledatalabs', init: { method: 'GET' } });
    expect(c?.url).toBe('https://api.peopledatalabs.com/v5/autocomplete?field=country&text=peru&size=1');
    expect(resolveCall(AUTO, 'POST', {})).toBeNull();
    expect(resolveCall('/peopledatalabs/v5/autocomplete/other', 'GET', null)).toBeNull();
  });

  it('ignores any client params and sends the key in X-Api-Key', async () => {
    const out = await call(handlerOf({ peopledatalabs: '', lusha: '' }), {
      method: 'GET',
      url: `${AUTO}?field=email&text=a@b.com&size=100`,
      headers: { 'x-integra-clave': 'tester-pdl-key-123' },
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.peopledatalabs.com/v5/autocomplete?field=country&text=peru&size=1');
    expect(upstreamHeaders().get('x-api-key')).toBe('tester-pdl-key-123');
    expect(out.status).toBe(200);
  });

  it('reduces the answer to the status and never echoes the key', async () => {
    const out = await call(handlerOf({ peopledatalabs: 'server-pdl-key-1', lusha: '' }), { method: 'GET', url: AUTO });
    expect(JSON.parse(out.body)).toEqual({ status: 200 });
    expect(out.body).not.toContain('secret');
    expect(out.body).not.toContain('server-pdl-key-1');
  });

  it('passes the provider status through for 429 without any provider body', async () => {
    const h = handlerOf({ peopledatalabs: 'server-pdl-key-1', lusha: '' });
    fetchMock.mockResolvedValueOnce(new Response('{"error":"nope"}', { status: 429 }));
    const limited = await call(h, { method: 'GET', url: AUTO });
    expect(limited.status).toBe(429);
    expect(JSON.parse(limited.body)).toEqual({ error: 'provider_rejected' });
  });
});
