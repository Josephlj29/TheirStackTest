import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveCall, singleProviderPlugin } from './onePassProxy';

type Handler = (req: unknown, res: unknown) => Promise<void>;

function handlerOf(keys: { peopledatalabs: string; lusha: string }): Handler {
  let h: Handler | null = null;
  const plugin = singleProviderPlugin(keys);
  (plugin.configureServer as unknown as (s: unknown) => void)({ middlewares: { use: (_path: string, fn: Handler) => (h = fn) } });
  return h!;
}

/** The handler reads the body as a stream, like the real request. */
async function call(handler: Handler, req: { method: string; url: string; body?: unknown; headers?: Record<string, string> }) {
  const out = { status: 0, body: '' };
  const res = {
    writeHead: (s: number) => {
      out.status = s;
    },
    end: (b: string) => {
      out.body = b;
    },
  };
  const text = req.body === undefined ? '' : JSON.stringify(req.body);
  const stream = {
    headers: { host: 'localhost:5180', ...(req.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(req.headers ?? {}) },
    method: req.method,
    url: req.url,
    async *[Symbol.asyncIterator]() {
      if (text) yield Buffer.from(text);
    },
  };
  await handler(stream, res);
  return out;
}

const PDL = '/peopledatalabs/v5/company/enrich';
const LUSHA = '/lusha/v3/companies/search-and-enrich';

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('People Data Labs company route: what the client may send', () => {
  it('turns the allowlisted fields into the documented GET with a fixed likelihood and fixed returned fields', () => {
    const c = resolveCall(PDL, 'POST', { name: 'Acme', website: 'acme.com', profile: 'linkedin.com/company/acme', location: 'Peru' });
    expect(c).toMatchObject({ id: 'peopledatalabs', init: { method: 'GET' } });
    const url = new URL(c!.url);
    expect(url.origin + url.pathname).toBe('https://api.peopledatalabs.com/v5/company/enrich');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      name: 'Acme',
      website: 'acme.com',
      profile: 'linkedin.com/company/acme',
      location: 'Peru',
      min_likelihood: '6',
      data_include: 'name,website,industry,size,employee_count,founded,location,linkedin_url,summary',
    });
  });

  it('accepts the LinkedIn page with the scheme and sends it the way the provider documents it', () => {
    const c = resolveCall(PDL, 'POST', { profile: 'https://www.linkedin.com/company/acme' });
    expect(new URL(c!.url).searchParams.get('profile')).toBe('linkedin.com/company/acme');
  });

  it('needs the name, the website or the profile, and nothing outside the allowlist', () => {
    expect(resolveCall(PDL, 'POST', {})).toBeNull();
    expect(resolveCall(PDL, 'POST', { location: 'Peru' })).toBeNull();
    for (const extra of [{ email: 'a@b.com' }, { phone: '+51900000000' }, { min_likelihood: 1 }, { min_likelihood: '1' }, { data_include: 'employees' }, { required: 'x' }, { pdl_id: 'abc' }, { ticker: 'X' }, { reveal: ['x'] }]) {
      expect(resolveCall(PDL, 'POST', { name: 'Acme', ...extra })).toBeNull();
    }
  });

  it('validates the website, the LinkedIn page, the place and the size of every value', () => {
    expect(resolveCall(PDL, 'POST', { website: 'https://acme.com' })).toBeNull();
    expect(resolveCall(PDL, 'POST', { website: 'acme.com/x' })).toBeNull();
    expect(resolveCall(PDL, 'POST', { website: 'a@b.com' })).toBeNull();
    expect(resolveCall(PDL, 'POST', { profile: 'linkedin.com/in/ana' })).toBeNull();
    expect(resolveCall(PDL, 'POST', { profile: 'https://evil.com/company/acme' })).toBeNull();
    expect(resolveCall(PDL, 'POST', { profile: 'linkedin.com/company/acme/about' })).toBeNull();
    expect(resolveCall(PDL, 'POST', { name: 'Acme', location: 'Peru; drop table' })).toBeNull();
    expect(resolveCall(PDL, 'POST', { name: 'x'.repeat(261) })).toBeNull();
    expect(resolveCall(PDL, 'POST', { name: '' })).toBeNull();
    expect(resolveCall(PDL, 'POST', { name: 5 })).toBeNull();
    expect(resolveCall(PDL, 'POST', [{ name: 'Acme' }])).toBeNull();
    expect(resolveCall(PDL, 'GET', null)).toBeNull();
    expect(resolveCall(PDL + '/other', 'POST', { name: 'Acme' })).toBeNull();
  });
});

describe('Lusha company route: what the client may send', () => {
  it('forwards one company by domain or by name, and nothing else', () => {
    const byDomain = resolveCall(LUSHA, 'POST', { domain: 'acme.com' });
    expect(byDomain).toMatchObject({ id: 'lusha', url: 'https://api.lusha.com/v3/companies/search-and-enrich', init: { method: 'POST' } });
    expect(JSON.parse(String(byDomain!.init.body))).toEqual({ companies: [{ clientReferenceId: 'r1', domain: 'acme.com' }] });
    expect(JSON.parse(String(resolveCall(LUSHA, 'POST', { name: 'Acme' })!.init.body))).toEqual({ companies: [{ clientReferenceId: 'r1', name: 'Acme' }] });
  });

  it('never forwards a reveal, however it arrives', () => {
    for (const body of [{ domain: 'acme.com', reveal: ['directParent'] }, { reveal: ['fundingEvents'] }, { companies: [{ domain: 'acme.com' }], reveal: [] }, { domain: 'acme.com', Reveal: 'x' }]) {
      expect(resolveCall(LUSHA, 'POST', body)).toBeNull();
    }
    const ok = resolveCall(LUSHA, 'POST', { domain: 'acme.com' });
    expect(String(ok!.init.body)).not.toContain('reveal');
  });

  it('accepts exactly one of domain or name, valid and bounded', () => {
    for (const body of [{}, { domain: 'acme.com', name: 'Acme' }, { domain: 'https://acme.com' }, { domain: 'acme' }, { linkedinUrl: 'https://www.linkedin.com/company/acme' }, { linkedin: 'linkedin.com/company/acme' }, { name: 'x'.repeat(261) }, { name: '' }, { id: '123' }, { domain: ['acme.com'] }]) {
      expect(resolveCall(LUSHA, 'POST', body)).toBeNull();
    }
    expect(resolveCall(LUSHA, 'GET', null)).toBeNull();
  });
});

describe('the company answers the browser receives', () => {
  const pdlAnswer = {
    status: 200,
    likelihood: 9,
    name: 'acme',
    website: 'acme.com',
    industry: 'software',
    size: '51-200',
    employee_count: 140,
    founded: 2010,
    location: { name: 'lima, peru', country: 'peru', street_address: 'Calle Falsa 123' },
    linkedin_url: 'linkedin.com/company/acme',
    summary: 'S'.repeat(900),
    emails: ['ventas@acme.com'],
    phone: '+51 1 555 0000',
    affiliated_profiles: ['x'],
    funding_details: { total: 1 },
  };

  it('keeps only the professional data of People Data Labs, with a summary of 600 characters at most', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(pdlAnswer)));
    const out = await call(handlerOf({ peopledatalabs: 'server-pdl-key-1', lusha: '' }), { method: 'POST', url: PDL, body: { website: 'acme.com' } });
    expect(out.status).toBe(200);
    const body = JSON.parse(out.body);
    expect(Object.keys(body).sort()).toEqual(['data', 'likelihood', 'status']);
    expect(body.likelihood).toBe(9);
    expect(Object.keys(body.data).sort()).toEqual(['employee_count', 'founded', 'industry', 'linkedin_url', 'location', 'name', 'size', 'summary', 'website']);
    expect(body.data.linkedin_url).toBe('https://www.linkedin.com/company/acme');
    expect(body.data.summary).toHaveLength(600);
    expect(body.data.location).toEqual({ name: 'lima, peru', country: 'peru' });
    for (const leaked of ['ventas@acme.com', '555 0000', 'Calle Falsa', 'funding', 'affiliated']) expect(out.body).not.toContain(leaked);
  });

  it('keeps only the professional data of Lusha and the real charge, and drops contact details and parents', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          requestId: 'r',
          results: [
            { clientReferenceId: 'r1', id: '1', name: 'Acme', domain: 'www.acme.com', description: 'D'.repeat(900), industry: 'Software', yearFounded: 2010, employeeCount: { exact: 140, min: 51, max: 200 }, location: { city: 'Lima', country: 'Peru', zipCode: '15001' }, socialLinks: { linkedin: 'https://www.linkedin.com/company/acme', twitter: 'https://x.com/acme' }, emails: [{ email: 'support@acme.com' }], phones: [{ number: '+51 1 555 0000' }], directParent: { name: 'Matriz' }, funding: { rounds: [1] } },
          ],
          billing: { creditsCharged: 2, resultsReturned: 1, lowBalance: false },
        }),
      ),
    );
    const out = await call(handlerOf({ peopledatalabs: '', lusha: 'server-lusha-key-1' }), { method: 'POST', url: LUSHA, body: { domain: 'acme.com' } });
    expect(out.status).toBe(200);
    const body = JSON.parse(out.body);
    expect(body.billing).toEqual({ creditsCharged: 2 });
    expect(Object.keys(body.results[0]).sort()).toEqual(['description', 'domain', 'employeeCount', 'industry', 'location', 'name', 'socialLinks', 'yearFounded']);
    expect(body.results[0].description).toHaveLength(600);
    expect(body.results[0].socialLinks).toEqual({ linkedin: 'https://www.linkedin.com/company/acme' });
    for (const leaked of ['support@acme.com', '555 0000', 'Matriz', 'zipCode', 'twitter', 'funding']) expect(out.body).not.toContain(leaked);
  });

  it('passes a Lusha miss through as an error code, without the provider body', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ results: [{ error: { code: 'NOT_FOUND', message: 'internal detail' } }], billing: { creditsCharged: 0 } })));
    const out = await call(handlerOf({ peopledatalabs: '', lusha: 'server-lusha-key-1' }), { method: 'POST', url: LUSHA, body: { name: 'Nadie' } });
    expect(JSON.parse(out.body).results).toEqual([{ error: { code: 'NOT_FOUND' } }]);
    expect(out.body).not.toContain('internal detail');
  });

  it('answers 404 for a People Data Labs miss, and never echoes the key', async () => {
    const key = 'tester-secret-key-99';
    const h = handlerOf({ peopledatalabs: '', lusha: '' });
    fetchMock.mockResolvedValueOnce(new Response(`{"error":"${key}"}`, { status: 404 }));
    const miss = await call(h, { method: 'POST', url: PDL, body: { name: 'Acme' }, headers: { 'x-integra-clave': key } });
    expect(miss.status).toBe(404);
    expect(JSON.parse(miss.body)).toEqual({ error: 'provider_rejected' });
    fetchMock.mockRejectedValueOnce(new Error(`boom ${key}`));
    const down = await call(h, { method: 'POST', url: LUSHA, body: { domain: 'acme.com' }, headers: { 'x-integra-clave': key } });
    expect(down.status).toBe(502);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ results: [], billing: {} })));
    const ok = await call(h, { method: 'POST', url: LUSHA, body: { domain: 'acme.com' }, headers: { 'x-integra-clave': key } });
    for (const out of [miss, down, ok]) expect(out.body).not.toContain(key);
  });

  it('sends the key in the header each provider documents, and never in the URL or the body', async () => {
    const key = 'tester-secret-key-99';
    const h = handlerOf({ peopledatalabs: '', lusha: '' });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(pdlAnswer)));
    await call(h, { method: 'POST', url: PDL, body: { website: 'acme.com' }, headers: { 'x-integra-clave': key } });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ results: [], billing: {} })));
    await call(h, { method: 'POST', url: LUSHA, body: { domain: 'acme.com' }, headers: { 'x-integra-clave': key } });
    const [pdlUrl, pdlInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const [lushaUrl, lushaInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(new Headers(pdlInit.headers).get('x-api-key')).toBe(key);
    expect(new Headers(lushaInit.headers).get('api_key')).toBe(key);
    expect(pdlUrl).not.toContain(key);
    expect(lushaUrl).not.toContain(key);
    expect(String(lushaInit.body)).not.toContain(key);
    expect(new Headers(pdlInit.headers).has('x-integra-clave')).toBe(false);
  });

  it('answers 401 when no key exists, 400 for a request outside the allowlist, and keeps the origin check', async () => {
    const h = handlerOf({ peopledatalabs: '', lusha: '' });
    const noKey = await call(h, { method: 'POST', url: PDL, body: { website: 'acme.com' } });
    expect(noKey.status).toBe(401);
    expect(JSON.parse(noKey.body)).toEqual({ error: 'not_configured' });
    const bad = await call(handlerOf({ peopledatalabs: 'server-pdl-key-1', lusha: 'server-lusha-key-1' }), { method: 'POST', url: LUSHA, body: { domain: 'acme.com', reveal: ['directParent'] } });
    expect(bad.status).toBe(400);
    expect(JSON.parse(bad.body)).toEqual({ error: 'unsupported_request' });
    const evil = await call(handlerOf({ peopledatalabs: 'server-pdl-key-1', lusha: '' }), { method: 'POST', url: PDL, body: { website: 'acme.com' }, headers: { host: 'evil.example.com' } });
    expect(evil.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
