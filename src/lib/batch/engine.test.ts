import { describe, expect, it } from 'vitest';
import { defaultConfig } from './config';
import { runBatch, type EngineEvent, type RunHandle } from './engine';
import { crustdataAdapter } from './providers/crustdata';
import { enrichlayerAdapter } from './providers/enrichlayer';
import { makeLead, makeLeads } from './testLead';
import type { BatchConfig, Lead, ProviderCode, ProviderRequest, Transport, TransportResponse } from './types';

// ---------- Test doubles: a fake clock and a fake network. Nothing here touches the real one. ----------

interface Env {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  sleeps: number[];
  calls: { t: number; providerId: ProviderCode; req: ProviderRequest }[];
  balanceReads: number;
}

function makeEnv(): Env {
  let t = 1_000_000;
  const env: Env = {
    now: () => t,
    sleep: async (ms) => {
      env.sleeps.push(ms);
      t += ms;
    },
    sleeps: [],
    calls: [],
    balanceReads: 0,
  };
  return env;
}

interface Answer {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  /** Credits the fake provider takes from the balance for this call. */
  charge?: number;
}
type Handler = (req: ProviderRequest, callNumber: number) => Answer;

function response(status: number, body: unknown, headers: Record<string, string> = {}): TransportResponse {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { status, body, header: (n) => lower[n.toLowerCase()] ?? null, ms: 10 };
}

function fakeTransport(env: Env, handlers: Partial<Record<ProviderCode, Handler>>, startBalance = 1000): Transport {
  let balance = startBalance;
  let n = 0;
  return async (providerId, req) => {
    if (providerId === 'enrichlayer' && req.path === '/api/v2/credit-balance') {
      env.balanceReads++;
      return response(200, { credit_balance: balance });
    }
    env.calls.push({ t: env.now(), providerId, req });
    n++;
    const h = handlers[providerId];
    if (!h) throw new Error(`no handler for ${providerId}`);
    const a = h(req, n);
    if (a.charge) balance -= a.charge;
    return response(a.status ?? 200, a.body ?? null, a.headers);
  };
}

const EL_PROFILE = {
  public_identifier: 'jcp',
  first_name: 'Juan',
  last_name: 'Pérez',
  full_name: 'Juan Pérez',
  headline: 'Gerente comercial',
  occupation: 'Gerente comercial en Telefónica',
  country: 'PE',
  city: 'Lima',
  experiences: [{ company: 'Telefónica del Perú', title: 'Gerente comercial', ends_at: null }],
  education: [{ school: 'Universidad de Lima', degree_name: 'Licenciatura' }],
  skills: ['Ventas'],
};

/** EnrichLayer that finds everyone by phone and charges the documented prices. */
const elPhoneHits: Handler = (req) => {
  if (req.path === '/api/v2/resolve/phone') return { body: { linkedin_profile_url: 'https://www.linkedin.com/in/jcp' }, charge: 3 };
  if (req.path === '/api/v2/profile') return { body: EL_PROFILE, charge: 1 };
  return { status: 404, body: { code: 404, description: 'not found' } };
};

const notFound: Handler = () => ({ status: 404, body: { code: 404, description: 'not found' } });

function realConfig(over: { el?: Partial<BatchConfig['providers']['enrichlayer']>; cd?: Partial<BatchConfig['providers']['crustdata']> } = {}): BatchConfig {
  const c = defaultConfig();
  c.mode = 'real';
  c.pilot = { kind: 'all' };
  c.providers.enrichlayer = { ...c.providers.enrichlayer, enabled: true, creditCap: 1000, requestsPerMinute: 1000, ...over.el };
  c.providers.crustdata = { ...c.providers.crustdata, enabled: false, creditCap: 1000, requestsPerMinute: 1000, ...over.cd };
  return c;
}

function start(leads: Lead[], cfg: BatchConfig, env: Env, handlers: Partial<Record<ProviderCode, Handler>>, extra: Partial<Parameters<typeof runBatch>[3]> = {}) {
  const events: EngineEvent[] = [];
  const handle = runBatch(leads, cfg, [enrichlayerAdapter, crustdataAdapter], {
    transport: fakeTransport(env, handlers),
    now: env.now,
    sleep: env.sleep,
    onEvent: (e) => events.push(e),
    ...extra,
  });
  return { handle, events };
}

const paths = (env: Env) => env.calls.map((c) => c.req.path);

describe('cascade order', () => {
  it('EnrichLayer tries the phone first, fetches the profile and stops at the first confident match', async () => {
    const env = makeEnv();
    const { handle } = start([makeLead()], realConfig(), env, { enrichlayer: elPhoneHits });
    const run = await handle.promise;
    expect(paths(env)).toEqual(['/api/v2/resolve/phone', '/api/v2/profile']);
    expect(run.outcomes).toHaveLength(1);
    expect(run.outcomes[0]).toMatchObject({ providerId: 'enrichlayer', result: 'encontrado', method: 'celular', profileUrl: 'https://www.linkedin.com/in/jcp' });
    expect(run.outcomes[0].credits).toBe(4);
    expect(run.providers.enrichlayer.credits).toBe(4);
    expect(run.providers.enrichlayer.creditsMeasured).toBe(true);
    expect(run.attempts.map((a) => [a.method, a.position, a.result])).toEqual([
      ['celular', 1, 'encontrado'],
      ['perfil', 2, 'encontrado'],
    ]);
  });

  it('falls through to the email with lookup_depth=superficial and the bundled profile', async () => {
    const env = makeEnv();
    const handler: Handler = (req) => {
      if (req.path === '/api/v2/resolve/phone') return { status: 404, body: { code: 404 } };
      if (req.path === '/api/v2/profile/resolve/email') {
        return { body: { linkedin_profile_url: 'https://www.linkedin.com/in/jcp', similarity_score: 0.9, profile: EL_PROFILE }, charge: 4 };
      }
      return { status: 404 };
    };
    const { handle } = start([makeLead()], realConfig(), env, { enrichlayer: handler });
    const run = await handle.promise;
    expect(paths(env)).toEqual(['/api/v2/resolve/phone', '/api/v2/profile/resolve/email']);
    expect(env.calls[1].req.query).toMatchObject({ lookup_depth: 'superficial', enrich_profile: 'enrich' });
    expect(run.outcomes[0]).toMatchObject({ result: 'encontrado', method: 'email' });
    expect(run.outcomes[0].credits).toBe(4);
  });

  it('name + company carries similarity_checks=skip', async () => {
    const env = makeEnv();
    const lead = makeLead({ phone: null, email: null });
    const handler: Handler = (req) =>
      req.path === '/api/v2/profile/resolve'
        ? { body: { url: 'https://www.linkedin.com/in/jcp', profile: EL_PROFILE, name_similarity_score: 0.9, company_similarity_score: 0.9 }, charge: 3 }
        : { status: 404 };
    const { handle } = start([lead], realConfig(), env, { enrichlayer: handler });
    const run = await handle.promise;
    expect(env.calls[0].req.path).toBe('/api/v2/profile/resolve');
    expect(env.calls[0].req.query).toMatchObject({ similarity_checks: 'skip' });
    expect(run.outcomes[0]).toMatchObject({ result: 'encontrado', method: 'nombre_empresa' });
  });

  it('records omitted methods the lead cannot use', async () => {
    const env = makeEnv();
    const lead = makeLead({ phone: null, email: 'a@b.example', company: '', country: null });
    const { handle } = start([lead], realConfig(), env, { enrichlayer: notFound });
    const run = await handle.promise;
    expect(run.attempts.map((a) => [a.method, a.result])).toEqual([
      ['celular', 'omitido'],
      ['email', 'no_encontrado'],
      ['nombre_empresa', 'omitido'],
      ['nombre_pais', 'omitido'],
    ]);
    expect(run.outcomes[0].result).toBe('no_encontrado');
  });

  it('a hit whose profile name does not match needs review and stops the cascade', async () => {
    const env = makeEnv();
    const handler: Handler = (req) => {
      if (req.path === '/api/v2/resolve/phone') return { status: 404 };
      if (req.path === '/api/v2/profile/resolve/email') return { body: { linkedin_profile_url: 'https://x/in/otra', profile: { full_name: 'María López', country: 'PE' } }, charge: 4 };
      return { status: 404 };
    };
    const { handle } = start([makeLead()], realConfig(), env, { enrichlayer: handler });
    const run = await handle.promise;
    expect(run.outcomes[0]).toMatchObject({ result: 'requiere_revision', method: 'email' });
    expect(run.outcomes[0].candidates).toHaveLength(1);
    expect(paths(env)).toEqual(['/api/v2/resolve/phone', '/api/v2/profile/resolve/email']);
  });
});

describe('Crustdata', () => {
  const emptyIdentify: Handler = (req) => {
    const emails = (req.body as { emails: string[] }).emails;
    return { body: emails.map((e) => ({ matched_on: e, match_type: 'email', match_status: 'not_found', matches: [] })), headers: { 'X-Credits-Used': '0' } };
  };

  it('batches the email step in groups of at most 25', async () => {
    const env = makeEnv();
    const cfg = realConfig({ cd: { enabled: true, methods: ['email'] }, el: { enabled: false } });
    const { handle } = start(makeLeads(30), cfg, env, { crustdata: emptyIdentify });
    const run = await handle.promise;
    expect(env.calls.map((c) => (c.req.body as { emails: string[] }).emails.length)).toEqual([25, 5]);
    expect(run.outcomes).toHaveLength(30);
    expect(run.outcomes.every((o) => o.result === 'no_encontrado')).toBe(true);
  });

  it('takes the real cost from the cost header', async () => {
    const env = makeEnv();
    const cfg = realConfig({ cd: { enabled: true, methods: ['nombre_pais'] }, el: { enabled: false } });
    const handler: Handler = () => ({
      body: {
        profiles: [
          { crustdata_person_id: 1, basic_profile: { name: 'Juan Pérez', location: { country: 'Peru' } } },
          { crustdata_person_id: 2, basic_profile: { name: 'Juan Pérez', location: { country: 'Peru' } } },
        ],
      },
      headers: { 'X-Credits-Used': '0.06' },
    });
    const { handle } = start([makeLead()], cfg, env, { crustdata: handler });
    const run = await handle.promise;
    expect(run.attempts[0]).toMatchObject({ method: 'nombre_pais', credits: 0.06, creditsEstimated: false, candidateCount: 2 });
    expect(run.outcomes[0]).toMatchObject({ result: 'requiere_revision', credits: 0.06 });
    expect(run.outcomes[0].candidates).toHaveLength(2);
  });

  it('a plan without email identify disables the method for the rest of the run', async () => {
    const env = makeEnv();
    const cfg = realConfig({ cd: { enabled: true, methods: ['email', 'nombre_pais'], fetchProfile: false }, el: { enabled: false } });
    const handler: Handler = (req) =>
      req.path === '/person/identify' ? { status: 403, body: { error: { type: 'permission_error', message: 'not in plan' } } } : { body: { profiles: [] }, headers: { 'X-Credits-Used': '0' } };
    const { handle } = start(makeLeads(3), cfg, env, { crustdata: handler });
    const run = await handle.promise;
    expect(env.calls.filter((c) => c.req.path === '/person/identify')).toHaveLength(1);
    expect(env.calls.filter((c) => c.req.path === '/person/search')).toHaveLength(3);
    const emailAttempts = run.attempts.filter((a) => a.method === 'email');
    expect(emailAttempts).toHaveLength(3);
    expect(emailAttempts.every((a) => a.result === 'omitido' && a.httpCode === 403)).toBe(true);
    expect(run.outcomes.every((o) => o.result === 'no_encontrado')).toBe(true);
  });
});

describe('errors, limits and credits', () => {
  it('honors Retry-After on a 429 and retries the same request', async () => {
    const env = makeEnv();
    let first = true;
    const handler: Handler = (req) => {
      if (req.path === '/api/v2/resolve/phone' && first) {
        first = false;
        return { status: 429, body: { code: 429 }, headers: { 'Retry-After': '3' } };
      }
      return elPhoneHits(req, 0);
    };
    const { handle, events } = start([makeLead()], realConfig(), env, { enrichlayer: handler });
    const run = await handle.promise;
    expect(env.sleeps).toContain(3000);
    expect(events.some((e) => e.type === 'throttle' && e.seconds === 3)).toBe(true);
    expect(paths(env).filter((p) => p === '/api/v2/resolve/phone')).toHaveLength(2);
    expect(run.outcomes[0].result).toBe('encontrado');
  });

  it('retries a 503 twice and then gives up with an error', async () => {
    const env = makeEnv();
    const handler: Handler = () => ({ status: 503, body: { code: 503 } });
    const cfg = realConfig({ el: { methods: ['celular'] } });
    const { handle } = start([makeLead()], cfg, env, { enrichlayer: handler });
    const run = await handle.promise;
    expect(env.calls).toHaveLength(3);
    expect(run.outcomes[0].result).toBe('error');
    expect(run.attempts[0]).toMatchObject({ result: 'error', httpCode: 503 });
  });

  it('a 400 is an error of that method and the cascade moves on', async () => {
    const env = makeEnv();
    const handler: Handler = (req) => (req.path === '/api/v2/resolve/phone' ? { status: 400, body: { code: 400 } } : elPhoneHits(req, 0));
    const lead = makeLead();
    const { handle } = start([lead], realConfig({ el: { methods: ['celular', 'email'] } }), env, { enrichlayer: (r, n) => (r.path === '/api/v2/profile/resolve/email' ? { body: { linkedin_profile_url: 'https://x/in/jcp', profile: EL_PROFILE }, charge: 4 } : handler(r, n)) });
    const run = await handle.promise;
    expect(run.attempts[0]).toMatchObject({ method: 'celular', result: 'error', httpCode: 400 });
    expect(run.outcomes[0]).toMatchObject({ result: 'encontrado', method: 'email' });
  });

  it('stops the provider when the credit cap would be exceeded; the rest is omitted with a reason', async () => {
    const env = makeEnv();
    const cfg = realConfig({ el: { creditCap: 5, methods: ['celular'] } });
    const { handle, events } = start(makeLeads(3), cfg, env, { enrichlayer: elPhoneHits });
    const run = await handle.promise;
    expect(run.outcomes.map((o) => o.result)).toEqual(['encontrado', 'omitido', 'omitido']);
    expect(run.outcomes[1].reason).toMatch(/tope/i);
    expect(run.providers.enrichlayer.stopReason).toBe('tope');
    expect(run.providers.enrichlayer.credits).toBeLessThanOrEqual(5);
    expect(events.some((e) => e.type === 'stopped' && e.reason === 'tope')).toBe(true);
    expect(env.calls.length).toBe(2); // phone + profile of the first lead only
  });

  it('stops the provider on out-of-credits answers', async () => {
    const env = makeEnv();
    const handler: Handler = () => ({ status: 403, body: { code: 403, description: 'no credits' } });
    const { handle } = start(makeLeads(3), realConfig(), env, { enrichlayer: handler });
    const run = await handle.promise;
    expect(env.calls).toHaveLength(1);
    expect(run.outcomes.map((o) => o.result)).toEqual(['omitido', 'omitido', 'omitido']);
    expect(run.outcomes[0].reason).toMatch(/créditos/i);
    expect(run.providers.enrichlayer.stopReason).toBe('sin_creditos');
  });

  it('paces requests with a sliding window per provider', async () => {
    const env = makeEnv();
    const cfg = realConfig({ cd: { enabled: true, methods: ['nombre_pais'], requestsPerMinute: 2 }, el: { enabled: false } });
    const handler: Handler = () => ({ body: { profiles: [] }, headers: { 'X-Credits-Used': '0' } });
    const { handle } = start(makeLeads(3), cfg, env, { crustdata: handler });
    await handle.promise;
    expect(env.calls[1].t - env.calls[0].t).toBe(0);
    expect(env.calls[2].t - env.calls[0].t).toBeGreaterThanOrEqual(60_000);
    expect(env.calls[2].t - env.calls[0].t).toBeLessThan(61_000);
  });

  it('reconciles the estimated credits with the balance at the end', async () => {
    const env = makeEnv();
    const handler: Handler = (req) => (req.path === '/api/v2/profile' ? { body: EL_PROFILE, charge: 2 } : elPhoneHits(req, 0));
    const { handle } = start([makeLead()], realConfig(), env, { enrichlayer: handler });
    const run = await handle.promise;
    expect(run.outcomes[0].credits).toBe(4); // estimate per lead
    expect(run.providers.enrichlayer.credits).toBe(5); // what the balance says
    expect(run.providers.enrichlayer.creditsMeasured).toBe(true);
  });

  it('reads the balance at the start, every 10 requests and at the end', async () => {
    const env = makeEnv();
    const { handle } = start(makeLeads(12), realConfig({ el: { methods: ['celular'] } }), env, { enrichlayer: notFound });
    await handle.promise;
    expect(env.balanceReads).toBe(3);
  });
});

describe('control', () => {
  it('cancel stops the run and leaves the remaining leads without outcome', async () => {
    const env = makeEnv();
    let handle: RunHandle | null = null;
    const handler: Handler = (req, n) => {
      if (n === 2) handle?.cancel();
      return elPhoneHits(req, n);
    };
    const started = start(makeLeads(5), realConfig(), env, { enrichlayer: handler });
    handle = started.handle;
    const run = await handle.promise;
    expect(run.cancelled).toBe(true);
    expect(run.outcomes.length).toBeLessThan(5);
    expect(run.providers.enrichlayer.stopReason).toBe('cancelado');
  });

  it('pause holds the requests until resume', async () => {
    const env = makeEnv();
    const { handle } = start(makeLeads(2), realConfig(), env, { enrichlayer: elPhoneHits });
    handle.pause();
    await new Promise((r) => setTimeout(r, 20));
    expect(env.calls).toHaveLength(0);
    handle.resume();
    const run = await handle.promise;
    expect(run.outcomes).toHaveLength(2);
  });

  it('emits progress and a final done event', async () => {
    const env = makeEnv();
    const { handle, events } = start(makeLeads(2), realConfig(), env, { enrichlayer: elPhoneHits });
    await handle.promise;
    const progress = events.filter((e) => e.type === 'progress');
    expect(progress.length).toBeGreaterThan(0);
    expect(events[events.length - 1].type).toBe('done');
  });
});

describe('persistence and simulation', () => {
  it('saves the found profile through the hook and carries its idConsulta to the outcome and the profile attempt', async () => {
    const env = makeEnv();
    const saved: { providerId: string; operationPath: string; saveType: string; profile: unknown }[] = [];
    const { handle } = start([makeLead()], realConfig(), env, { enrichlayer: elPhoneHits }, {
      saveProfile: async (a) => {
        saved.push({ providerId: a.providerId, operationPath: a.operationPath, saveType: a.saveType, profile: a.profile });
        return 77;
      },
    });
    const run = await handle.promise;
    expect(saved).toEqual([{ providerId: 'enrichlayer', operationPath: '/api/v2/profile', saveType: 'enrichlayer.persona', profile: EL_PROFILE }]);
    expect(run.outcomes[0].idConsulta).toBe(77);
    expect(run.attempts.find((a) => a.method === 'perfil')?.idConsulta).toBe(77);
  });

  it('a simulated run spends nothing, is not paced and never saves profiles', async () => {
    const env = makeEnv();
    const cfg = realConfig({ el: { requestsPerMinute: 1 } });
    cfg.mode = 'simulacion';
    cfg.providers.enrichlayer.creditCap = null;
    let saves = 0;
    const { handle } = start(makeLeads(3), cfg, env, { enrichlayer: elPhoneHits }, {
      saveProfile: async () => {
        saves++;
        return 1;
      },
    });
    const run = await handle.promise;
    expect(run.outcomes).toHaveLength(3);
    expect(run.outcomes.every((o) => o.credits === 0)).toBe(true);
    expect(run.providers.enrichlayer.credits).toBe(0);
    expect(env.sleeps.filter((ms) => ms >= 1000)).toEqual([]);
    expect(env.balanceReads).toBe(0);
    expect(saves).toBe(0);
  });
});
