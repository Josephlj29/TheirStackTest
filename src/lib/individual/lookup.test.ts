import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMPANY_ADAPTERS } from './company';
import { DEFAULT_COMPANY_OPTIONS } from './company/types';
import { JOBS_ADAPTERS } from './jobs';
import { DEFAULT_JOBS_OPTIONS } from './jobs/types';
import { chooseCallTransport, failureFromStatus, runAll, runProvider, type CallTransport } from './lookup';
import { createSimulatedCallTransport } from './simulation';
import { NOW, companyInput, envOf, fakeTransport } from './testTransport';
import { ROUTE_PREFIX, liveCallTransport, routeUrl } from './transport';

afterEach(() => vi.unstubAllGlobals());

describe('what a failure says and what to do about it', () => {
  it('sends a rejected key to Configuración and says when there is no key at all', () => {
    for (const status of [401, 403]) expect(failureFromStatus(status, 'crustdata')).toMatchObject({ kind: 'key', settings: true, message: 'Crustdata rechazó la clave.' });
    expect(failureFromStatus(401, 'lusha', { error: 'not_configured' })).toMatchObject({ kind: 'key', message: 'Falta la clave de Lusha.', settings: true });
  });

  it('names no credits, wait, bad input and unavailable service', () => {
    expect(failureFromStatus(402, 'enrichlayer')).toMatchObject({ kind: 'credits', settings: false });
    expect(failureFromStatus(402, 'enrichlayer').message).toContain('No quedan créditos');
    expect(failureFromStatus(429, 'theirstack')).toMatchObject({ kind: 'rate' });
    expect(failureFromStatus(429, 'theirstack').fix).toContain('Espera un minuto');
    expect(failureFromStatus(422, 'theirstack')).toMatchObject({ kind: 'input' });
    expect(failureFromStatus(503, 'peopledatalabs')).toMatchObject({ kind: 'unavailable', status: 503 });
    expect(failureFromStatus(null, 'peopledatalabs')).toMatchObject({ kind: 'unavailable', status: null });
    expect(failureFromStatus(418, 'lusha')).toMatchObject({ kind: 'other' });
  });
});

describe('running the providers', () => {
  it('runs each provider on its own: one failure never stops the others', async () => {
    const { transport, calls } = fakeTransport((id) => {
      if (id === 'enrichlayer') return new Error('socket hang up');
      if (id === 'crustdata') return { status: 401, body: {} };
      return { body: { data: [] } };
    });
    const runs = await runAll(COMPANY_ADAPTERS, companyInput({ name: 'Acme', domain: 'acme.com' }), DEFAULT_COMPANY_OPTIONS, envOf(transport));
    expect(runs.map((r) => [r.providerId, r.status])).toEqual([
      ['enrichlayer', 'error'],
      ['crustdata', 'error'],
      ['theirstack', 'not_found'],
      ['peopledatalabs', 'not_found'],
      ['lusha', 'not_found'],
    ]);
    expect(runs[0].failure).toMatchObject({ kind: 'unavailable', status: null });
    expect(runs[0].calls[0]).toMatchObject({ status: null, credits: null });
    expect(runs[1].failure).toMatchObject({ kind: 'key' });
    expect(calls.map((c) => c.providerId)).toEqual(['enrichlayer', 'crustdata', 'theirstack', 'peopledatalabs', 'lusha']);
  });

  it('skips a provider that cannot run with the data, with the reason, without a request', async () => {
    const { transport, calls } = fakeTransport(() => ({ body: {} }));
    const run = await runProvider(COMPANY_ADAPTERS.find((a) => a.id === 'lusha')!, companyInput({ linkedinUrl: 'https://www.linkedin.com/company/acme' }), DEFAULT_COMPANY_OPTIONS, envOf(transport));
    expect(run.status).toBe('skipped');
    expect(run.reason).toContain('Lusha no acepta');
    expect(calls).toHaveLength(0);
    expect(run.calls).toEqual([]);
  });

  it('stops between providers and inside one when the signal aborts', async () => {
    const controller = new AbortController();
    const { transport, calls } = fakeTransport(() => {
      controller.abort();
      return { body: { data: [] } };
    });
    const runs = await runAll(JOBS_ADAPTERS, companyInput({ name: 'Acme', domain: 'acme.com', linkedinUrl: 'https://www.linkedin.com/company/acme' }), DEFAULT_JOBS_OPTIONS, envOf(transport, controller.signal));
    expect(calls).toHaveLength(1);
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe('not_found');

    const before = new AbortController();
    before.abort();
    const none = await runAll(JOBS_ADAPTERS, companyInput({ domain: 'acme.com' }), DEFAULT_JOBS_OPTIONS, envOf(transport, before.signal));
    expect(none).toEqual([]);
  });

  it('turns a stop in the middle of a provider into a stopped run with what it already did', async () => {
    const controller = new AbortController();
    const { transport } = fakeTransport((_id, req) => {
      if (req.path === '/api/v2/company/resolve') {
        controller.abort();
        return { body: { url: 'https://www.linkedin.com/company/acme' } };
      }
      return { body: {} };
    });
    const run = await runProvider(COMPANY_ADAPTERS.find((a) => a.id === 'enrichlayer')!, companyInput({ name: 'Acme' }), DEFAULT_COMPANY_OPTIONS, envOf(transport, controller.signal));
    expect(run.status).toBe('stopped');
    expect(run.calls).toHaveLength(1);
    expect(run.credits).toBe(2);
  });

  it('adds up the credits and the time of every request of a provider', async () => {
    const { transport } = fakeTransport((_id, req) => (req.path.endsWith('/resolve') ? { body: { url: 'https://www.linkedin.com/company/acme' } } : { body: { name: 'Acme', search_id: 's1' } }));
    const run = await runProvider(COMPANY_ADAPTERS.find((a) => a.id === 'enrichlayer')!, companyInput({ name: 'Acme' }), DEFAULT_COMPANY_OPTIONS, envOf(transport));
    expect(run.calls.map((c) => c.seq)).toEqual([1, 2]);
    expect(run.credits).toBe(3);
    expect(run.ms).toBe(24);
  });
});

describe('simulation', () => {
  const never = (): CallTransport => {
    throw new Error('the simulated run asked for the live transport');
  };

  it('is chosen over the live transport, which is never even asked for', () => {
    const live = vi.fn();
    const simulated = createSimulatedCallTransport(1, { delayMs: [0, 0] });
    expect(chooseCallTransport('simulacion', { simulated: () => simulated, live: live as unknown as CallTransport })).toBe(simulated);
    expect(live).not.toHaveBeenCalled();
    expect(chooseCallTransport('real', { simulated: never, live: live as unknown as CallTransport })).toBe(live);
  });

  it('never reaches a provider, a route of the local server or the network, for the company and for the offers', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);
    const env = envOf(createSimulatedCallTransport(7, { delayMs: [0, 0], now: () => NOW }));
    const input = companyInput({ name: 'Acme Perú', domain: 'acme.com', linkedinUrl: 'https://www.linkedin.com/company/acme', country: 'PE' });
    const company = await runAll(COMPANY_ADAPTERS, input, DEFAULT_COMPANY_OPTIONS, env);
    const jobs = await runAll(JOBS_ADAPTERS, input, { ...DEFAULT_JOBS_OPTIONS, max: 25 }, env);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(company.map((r) => r.status)).toEqual(['found', 'found', 'found', 'found', 'found']);
    expect(jobs.map((r) => r.status)).toEqual(['found', 'found', 'found']);
    for (const run of company) expect(run.data?.record.name).toBeTruthy();
    for (const run of jobs) expect(run.data?.jobs.length).toBeGreaterThan(0);
    expect(jobs.find((r) => r.providerId === 'theirstack')!.data!.jobs.length).toBeLessThanOrEqual(25);
  });

  it('gives the same answer for the same input and seed, and another for another seed', async () => {
    const input = companyInput({ domain: 'acme.com' });
    const answer = async (seed: number) => (await runAll(COMPANY_ADAPTERS, input, DEFAULT_COMPANY_OPTIONS, envOf(createSimulatedCallTransport(seed, { delayMs: [0, 0], now: () => NOW })))).map((r) => r.data?.record);
    expect(await answer(3)).toEqual(await answer(3));
    expect(JSON.stringify(await answer(3))).not.toBe(JSON.stringify(await answer(4)));
  });

  it('answers with the shape of each provider, so the same adapters read it', async () => {
    const t = createSimulatedCallTransport(5, { delayMs: [0, 0], now: () => NOW });
    const ask = (id: Parameters<CallTransport>[0], request: Parameters<CallTransport>[1]) => t(id, request);
    const pdl = await ask('peopledatalabs', { method: 'POST', path: '/v5/company/enrich', body: { name: 'Acme' } });
    expect(pdl.status).toBe(404);
    const lusha = await ask('lusha', { method: 'POST', path: '/v3/companies/search-and-enrich', body: { domain: 'acme.com' } });
    expect(JSON.stringify(lusha.body)).not.toMatch(/reveal|"emails"|"phones"/);
    expect((await ask('lusha', { method: 'POST', path: '/v1/unknown' })).status).toBe(404);
  });

  it('makes the progress visible and stops waiting when the run is stopped', async () => {
    const controller = new AbortController();
    const t = createSimulatedCallTransport(1, { delayMs: [5_000, 5_000] });
    const pending = t('theirstack', { method: 'POST', path: '/v1/companies/search', body: { company_domain_or: ['a.com'] } }, controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow('aborted');
  });
});

describe('the real transport', () => {
  it('goes to the route of each provider on the local server, never to a provider address', () => {
    expect(ROUTE_PREFIX).toEqual({ theirstack: '/api-theirstack', enrichlayer: '/api-enrichlayer', crustdata: '/api-crustdata', peopledatalabs: '/__people/peopledatalabs', lusha: '/__people/lusha' });
    expect(routeUrl('enrichlayer', { method: 'GET', path: '/api/v2/company', query: { url: 'https://www.linkedin.com/company/acme', use_cache: 'if-present', empty: '' } })).toBe(
      '/api-enrichlayer/api/v2/company?url=https%3A%2F%2Fwww.linkedin.com%2Fcompany%2Facme&use_cache=if-present',
    );
    expect(routeUrl('lusha', { method: 'POST', path: '/v3/companies/search-and-enrich' })).toBe('/__people/lusha/v3/companies/search-and-enrich');
  });

  it('sends the body as JSON and returns the status, the parsed body and the headers', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: 1 }), { status: 201, headers: { 'X-Credits-Used': '2' } }));
    vi.stubGlobal('fetch', fetchSpy);
    const res = await liveCallTransport('crustdata', { method: 'POST', path: '/company/enrich', body: { domains: ['acme.com'] } });
    expect(fetchSpy.mock.calls[0][0]).toBe('/api-crustdata/company/enrich');
    const init = fetchSpy.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"domains":["acme.com"]}');
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: 1 });
    expect(res.header('x-credits-used')).toBe('2');
  });
});
