import { describe, expect, it, vi } from 'vitest';
import { PROVIDER_CODES, PROVIDER_METHODS } from '../batch/config';
import { liveTransport } from '../batch/liveTransport';
import { savedParams } from '../batch/saveHook';
import { createSimulatedTransport } from '../batch/simulate';
import type { Lead, LookupMethod, ProviderCode, Transport } from '../batch/types';
import { PERSON_LEAD_ID, buildPersonLead, EMPTY_PERSON_FORM, methodsUsing, missingFields, runnableMethods } from './person';
import { ACCOUNT_PRICED_CAP, defaultSelection, planRuns, type Selection } from './planner';
import { RateWindow, attemptsByCall, captureTransport, chooseTransport, dataCalls, executePlans, simulatedTransportFor, type CapturedCall } from './executor';
import { fieldsFound, profileFacts, summarizeProviders } from './results';
import { keyStateOf } from './keys';

const FULL = buildPersonLead({
  ...EMPTY_PERSON_FORM,
  firstName: 'juan carlos',
  lastName: 'pérez',
  secondLastName: 'gómez',
  phone: '900 000 001',
  email: 'Juan.Perez@Empresa.Example',
  company: 'Telefónica del Perú',
  jobTitle: 'Gerente comercial',
  country: 'PE',
  linkedin: 'linkedin.com/in/juan-perez-demo/',
});

const keysFor = (...ids: ProviderCode[]) => Object.fromEntries(PROVIDER_CODES.map((id) => [id, ids.includes(id)])) as Record<ProviderCode, boolean>;
const ALL_KEYS = keysFor(...PROVIDER_CODES);

describe('the person of the form', () => {
  it('normalizes what was typed into a lead and keeps the invalid values out, with their reasons', () => {
    expect(FULL.errors).toEqual({});
    expect(FULL.lead).toMatchObject({
      idOportunidad: PERSON_LEAD_ID,
      firstName: 'Juan Carlos',
      lastName: 'Pérez',
      secondLastName: 'Gómez',
      phone: '+51900000001',
      email: 'juan.perez@empresa.example',
      country: 'PE',
      linkedinUrl: 'https://www.linkedin.com/in/juan-perez-demo',
    });
    const bad = buildPersonLead({ ...EMPTY_PERSON_FORM, phone: '123', email: 'sin arroba', linkedin: 'https://www.linkedin.com/company/acme' });
    expect(Object.keys(bad.errors).sort()).toEqual(['email', 'linkedin', 'phone']);
    expect(bad.lead.phone).toBeNull();
    expect(bad.lead.email).toBeNull();
    expect(bad.lead.linkedinUrl).toBeUndefined();
  });

  it('says which methods each field takes part in and what a method still lacks', () => {
    expect(methodsUsing('company')).toEqual(['Nombre y empresa']);
    expect(methodsUsing('firstName')).toEqual(['Nombre y empresa', 'Nombre y país']);
    expect(runnableMethods(FULL.lead)).toEqual(['linkedin', 'celular', 'email', 'nombre_empresa', 'nombre_pais']);
    const onlyName = buildPersonLead({ ...EMPTY_PERSON_FORM, firstName: 'Ana', lastName: 'Rojas' }).lead;
    expect(missingFields('nombre_empresa', onlyName)).toEqual(['Empresa']);
    expect(missingFields('linkedin', onlyName)).toEqual(['URL de LinkedIn']);
    expect(runnableMethods(onlyName)).toEqual([]);
  });

  it('tells where a key comes from: the own key wins over the administrator', () => {
    expect(keyStateOf('lusha', { lusha: { value: 'mi-clave-123' } }, { lusha: true })).toBe('own');
    expect(keyStateOf('lusha', { lusha: null }, { lusha: true })).toBe('server');
    expect(keyStateOf('lusha', {}, {})).toBe('none');
  });
});

describe('planRuns', () => {
  it('makes one single-provider configuration per selected provider, so a hit never skips the others', () => {
    const plan = planRuns({ lead: FULL.lead, selection: defaultSelection(), strategy: 'first_hit', mode: 'simulacion', keys: ALL_KEYS });
    expect(plan.runs.map((r) => r.providerId)).toEqual(PROVIDER_CODES);
    for (const run of plan.runs) {
      const enabled = PROVIDER_CODES.filter((id) => run.cfg.providers[id].enabled);
      expect(enabled).toEqual([run.providerId]);
      expect(run.method).toBeNull();
      expect(run.cfg.providers[run.providerId].methods).toEqual(PROVIDER_METHODS[run.providerId]);
      expect(run.cfg.pilot).toEqual({ kind: 'all' });
      expect(run.cfg.saveSimulation).toBe(false);
    }
  });

  it('makes one configuration per provider and method when each method is tried on its own', () => {
    const plan = planRuns({ lead: FULL.lead, selection: defaultSelection(), strategy: 'each_method', mode: 'simulacion', keys: ALL_KEYS });
    expect(plan.runs).toHaveLength(5 + 3 + 4 + 3);
    for (const run of plan.runs) {
      expect(run.cfg.providers[run.providerId].methods).toEqual([run.method]);
      expect(PROVIDER_CODES.filter((id) => run.cfg.providers[id].enabled)).toEqual([run.providerId]);
    }
    expect(plan.runs.filter((r) => r.providerId === 'enrichlayer').map((r) => r.method)).toEqual(['linkedin', 'celular', 'email', 'nombre_empresa', 'nombre_pais']);
    expect(plan.rows.find((r) => r.providerId === 'enrichlayer')?.runs).toBe(5);
  });

  it('uses only the methods the data allows and the ones left checked', () => {
    const selection: Selection = defaultSelection();
    selection.enrichlayer.methods = ['email', 'nombre_pais'];
    const lead = buildPersonLead({ ...EMPTY_PERSON_FORM, email: 'a@x.example' }).lead;
    const plan = planRuns({ lead, selection, strategy: 'first_hit', mode: 'simulacion', keys: ALL_KEYS });
    expect(plan.runs.find((r) => r.providerId === 'enrichlayer')?.methods).toEqual(['email']);
    expect(plan.runs.find((r) => r.providerId === 'lusha')?.methods).toEqual(['email']);
    const nothing = planRuns({ lead: buildPersonLead(EMPTY_PERSON_FORM).lead, selection: defaultSelection(), strategy: 'first_hit', mode: 'simulacion', keys: ALL_KEYS });
    expect(nothing.runs).toEqual([]);
    expect(nothing.excluded.every((e) => e.reason === 'sin_datos')).toBe(true);
  });

  it('caps every real run at its estimated maximum, rounded up', () => {
    const lead = buildPersonLead({ ...EMPTY_PERSON_FORM, firstName: 'Ana', lastName: 'Rojas', country: 'PE', email: 'a@x.example' }).lead;
    const plan = planRuns({ lead, selection: defaultSelection(), strategy: 'each_method', mode: 'real', keys: ALL_KEYS });
    for (const run of plan.runs) {
      const cap = run.cfg.providers[run.providerId].creditCap;
      expect(cap).not.toBeNull();
      if (run.providerId === 'lusha') expect(cap).toBe(ACCOUNT_PRICED_CAP);
      else expect(cap).toBe(Math.max(1, Math.ceil(run.estimate.creditsMax - 1e-9)));
      expect(cap!).toBeGreaterThanOrEqual(run.estimate.creditsMax);
      expect(run.cfg.mode).toBe('real');
    }
    // Crustdata name + country: 3 candidates at 0.03 plus the profile fetch of 1 credit is 1.09, so the cap is 2.
    const crust = plan.runs.find((r) => r.providerId === 'crustdata' && r.method === 'nombre_pais')!;
    expect(crust.estimate.creditsMax).toBeCloseTo(1.09);
    expect(crust.cfg.providers.crustdata.creditCap).toBe(2);
  });

  it('leaves out of a real run the providers without a key, and ignores keys in a simulation', () => {
    const real = planRuns({ lead: FULL.lead, selection: defaultSelection(), strategy: 'first_hit', mode: 'real', keys: keysFor('enrichlayer', 'lusha') });
    expect(real.runs.map((r) => r.providerId)).toEqual(['enrichlayer', 'lusha']);
    expect(real.excluded).toEqual([
      { providerId: 'crustdata', reason: 'sin_clave' },
      { providerId: 'peopledatalabs', reason: 'sin_clave' },
    ]);
    const simulated = planRuns({ lead: FULL.lead, selection: defaultSelection(), strategy: 'first_hit', mode: 'simulacion', keys: keysFor() });
    expect(simulated.runs).toHaveLength(4);
    expect(simulated.runs.every((r) => r.cfg.providers[r.providerId].creditCap === null && r.cfg.mode === 'simulacion')).toBe(true);
  });

  it('starts with only the provider chosen in the Explorar selector', () => {
    const plan = planRuns({ lead: FULL.lead, selection: defaultSelection('lusha'), strategy: 'first_hit', mode: 'simulacion', keys: ALL_KEYS });
    expect(plan.runs.map((r) => r.providerId)).toEqual(['lusha']);
  });

  it('adds the estimates up per provider and in total', () => {
    const lead = buildPersonLead({ ...EMPTY_PERSON_FORM, email: 'a@x.example' }).lead;
    const plan = planRuns({ lead, selection: defaultSelection(), strategy: 'first_hit', mode: 'simulacion', keys: ALL_KEYS });
    const el = plan.rows.find((r) => r.providerId === 'enrichlayer')!;
    expect(el.creditsMax).toBe(4);
    expect(plan.totalMax).toBe(plan.rows.reduce((s, r) => s + r.creditsMax, 0));
    expect(plan.rows.find((r) => r.providerId === 'lusha')?.accountPriced).toBe(true);
    expect(plan.usdMin).toBeNull();
  });
});

describe('executing a plan', () => {
  const leadWithLink: Lead = FULL.lead;
  const now = () => 0;
  const sleep = async () => {};

  async function simulate(strategy: 'first_hit' | 'each_method', providers: ProviderCode[] = PROVIDER_CODES, seed = 7) {
    const selection = defaultSelection();
    for (const id of PROVIDER_CODES) selection[id].enabled = providers.includes(id);
    const plan = planRuns({ lead: leadWithLink, selection, strategy, mode: 'simulacion', keys: ALL_KEYS, seed });
    const controller = new AbortController();
    const transport = createSimulatedTransport([leadWithLink], seed, { delayMs: [0, 0] });
    const records = await executePlans({ lead: leadWithLink, plans: plan.runs, transport, simulated: true, signal: controller.signal, now, sleep });
    return { plan, records };
  }

  it('runs each provider on its own: every provider answers for the person', async () => {
    const { plan, records } = await simulate('first_hit');
    expect(records.map((r) => r.plan.providerId)).toEqual(PROVIDER_CODES);
    for (const record of records) {
      expect(record.summary.outcomes).toHaveLength(1);
      expect(record.summary.outcomes[0].providerId).toBe(record.plan.providerId);
      // Nobody is skipped because another provider found the person.
      expect(record.summary.outcomes[0].result).not.toBe('omitido');
      expect(record.summary.outcomes[0].credits).toBe(0);
    }
    expect(plan.runs).toHaveLength(4);
    const results = summarizeProviders(records, PROVIDER_CODES);
    expect(results.map((r) => r.providerId)).toEqual(PROVIDER_CODES);
  });

  it('keeps the request and the raw answer of every call, in memory, without any credential', async () => {
    const { records } = await simulate('first_hit', ['enrichlayer']);
    const calls = records[0].calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0].request).toMatchObject({ method: 'GET' });
    expect(calls[0].status).not.toBeNull();
    expect(JSON.stringify(calls).toLowerCase()).not.toMatch(/api[-_ ]?key|authorization|x-integra-clave/);
    expect(dataCalls(calls)).toHaveLength(calls.length);
    expect(attemptsByCall(calls, records[0].summary.attempts).every((a) => a !== undefined)).toBe(true);
  });

  it('runs one engine run per provider and method, each with its own outcome', async () => {
    const { plan, records } = await simulate('each_method', ['enrichlayer', 'crustdata']);
    expect(records).toHaveLength(plan.runs.length);
    expect(records.map((r) => r.plan.method)).toEqual(['linkedin', 'celular', 'email', 'nombre_empresa', 'nombre_pais', 'linkedin', 'email', 'nombre_pais']);
    for (const record of records) {
      const methodsTried = new Set(record.summary.attempts.filter((a) => a.method !== 'perfil').map((a) => a.method));
      expect([...methodsTried].every((m) => m === record.plan.method)).toBe(true);
    }
  });

  it('never uses the live transport in a simulation', async () => {
    const live = vi.fn();
    const sources = { simulated: () => simulatedTransportFor(leadWithLink, 7, { delayMs: [0, 0] }), live: live as unknown as Transport };
    expect(chooseTransport('simulacion', sources)).not.toBe(sources.live);
    expect(chooseTransport('real', sources)).toBe(sources.live);

    const fetchSpy = vi.fn(() => {
      throw new Error('network used');
    });
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const plan = planRuns({ lead: leadWithLink, selection: defaultSelection(), strategy: 'each_method', mode: 'simulacion', keys: keysFor() });
      const saveProfile = vi.fn();
      await executePlans({ lead: leadWithLink, plans: plan.runs, transport: chooseTransport('simulacion', sources), simulated: true, signal: new AbortController().signal, now, sleep, saveProfile });
      expect(live).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(saveProfile).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(typeof liveTransport).toBe('function');
  });

  it('stops between runs and inside the current one when the tester presses Detener', async () => {
    const selection = defaultSelection();
    const plan = planRuns({ lead: leadWithLink, selection, strategy: 'first_hit', mode: 'simulacion', keys: ALL_KEYS });
    const controller = new AbortController();
    const base = createSimulatedTransport([leadWithLink], 7, { delayMs: [0, 0] });
    const records = await executePlans({
      lead: leadWithLink,
      plans: plan.runs,
      transport: base,
      simulated: true,
      signal: controller.signal,
      now,
      sleep,
      onRecord: (record) => {
        if (record.plan.providerId === 'crustdata') controller.abort();
      },
    });
    expect(records.map((r) => r.plan.providerId)).toEqual(['enrichlayer', 'crustdata']);
    const before = await executePlans({ lead: leadWithLink, plans: plan.runs, transport: base, simulated: true, signal: controller.signal, now, sleep });
    expect(before).toEqual([]);
  });

  it('stores only the first found profile of a provider in a real run, and nothing about the person', async () => {
    const body = { public_identifier: 'juan-perez-demo', full_name: 'Juan Pérez', country: 'PE', experiences: [{ company: 'Telefónica', ends_at: null }] };
    const transport: Transport = async (_id, req) => ({ status: 200, body: req.path.endsWith('credit-balance') ? { credit_balance: 50 } : body, header: () => null, ms: 3 });
    const plan = planRuns({ lead: leadWithLink, selection: defaultSelection('enrichlayer'), strategy: 'each_method', mode: 'real', keys: ALL_KEYS });
    const saved: unknown[] = [];
    const saveProfile = vi.fn(async (args: unknown) => {
      saved.push(args);
      return 41;
    });
    const events: string[] = [];
    // A fake clock that moves when the run waits for its requests-per-minute window.
    let clock = 1_000_000;
    await executePlans({ lead: leadWithLink, plans: plan.runs, transport, simulated: false, signal: new AbortController().signal, now: () => clock, sleep: async (ms) => { clock += ms; }, saveProfile, onSave: (e) => events.push(e.status) });
    expect(saveProfile).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['saving', 'saved']);
    // What the tester typed (phone, email) is not in it, and the link of a LinkedIn lookup is dropped before it is stored.
    expect(JSON.stringify(saved)).not.toMatch(/juan\.perez@|900000001/i);
    expect(JSON.stringify(savedParams(saved[0] as Parameters<typeof savedParams>[0]))).not.toMatch(/linkedin|juan-perez-demo/i);
  });

  it('shares the requests-per-minute window of a provider across its runs', async () => {
    let clock = 0;
    const slept: number[] = [];
    const window = new RateWindow(() => 2, () => clock, async (ms) => {
      slept.push(ms);
      clock += ms;
    });
    await window.acquire('enrichlayer');
    await window.acquire('enrichlayer');
    await window.acquire('lusha');
    expect(slept).toEqual([]);
    await window.acquire('enrichlayer');
    expect(slept).toEqual([60_000]);
  });

  it('wraps a transport without changing what it answers', async () => {
    const log: CapturedCall[] = [];
    const inner: Transport = async () => ({ status: 404, body: { code: 404 }, header: () => null, ms: 9 });
    const wrapped = captureTransport(inner, log, () => 0);
    const answer = await wrapped('crustdata', { method: 'POST', path: '/person/search', body: { limit: 1 } });
    expect(answer.status).toBe(404);
    expect(log).toEqual([{ seq: 1, providerId: 'crustdata', request: { method: 'POST', path: '/person/search', body: { limit: 1 } }, status: 404, body: { code: 404 }, ms: 9, at: '1970-01-01T00:00:00.000Z' }]);
    const failing = captureTransport(async () => { throw new Error('boom'); }, log);
    await expect(failing('crustdata', { method: 'GET', path: '/x' })).rejects.toThrow('boom');
    expect(log[1]).toMatchObject({ seq: 2, status: null });
  });
});

describe('reading the results', () => {
  it('counts the comparison fields a profile fills, whatever the provider', () => {
    const el = profileFacts('enrichlayer', { full_name: 'Juan Pérez', headline: 'Gerente', city: 'Lima', country_full_name: 'Perú', experiences: [{ company: 'Telefónica', title: 'Gerente', ends_at: null }], education: [{ school: 'Universidad' }] }, 'https://www.linkedin.com/in/jp');
    expect(el).toMatchObject({ name: 'Juan Pérez', company: 'Telefónica', role: 'Gerente', experience: 1, education: 1, linkedin: 'https://www.linkedin.com/in/jp' });
    expect(fieldsFound(el)).toBe(8);
    const pdl = profileFacts('peopledatalabs', { full_name: 'Juan Pérez', job_title: 'Analista' });
    expect(pdl.experience).toBeNull();
    expect(pdl.education).toBeNull();
    expect(fieldsFound(pdl)).toBe(3);
    expect(fieldsFound(profileFacts('lusha', null))).toBe(0);
  });

  it('lets the best outcome of a provider speak for it and adds its credits', async () => {
    const plan = planRuns({ lead: FULL.lead, selection: defaultSelection('enrichlayer'), strategy: 'each_method', mode: 'simulacion', keys: ALL_KEYS });
    const records = await executePlans({
      lead: FULL.lead,
      plans: plan.runs,
      transport: createSimulatedTransport([FULL.lead], 7, { delayMs: [0, 0] }),
      simulated: true,
      signal: new AbortController().signal,
      now: () => 0,
      sleep: async () => {},
    });
    const [result] = summarizeProviders(records, ['enrichlayer']);
    const ranks = ['encontrado', 'requiere_revision', 'no_encontrado', 'error', 'omitido'];
    const best = Math.min(...records.map((r) => ranks.indexOf(r.summary.outcomes[0].result)));
    expect(ranks.indexOf(result.result)).toBe(best);
    expect(result.records).toHaveLength(plan.runs.length);
    expect(result.attempts.length).toBeGreaterThanOrEqual(plan.runs.length);
  });
});

describe('the methods of the lead stay typed', () => {
  it('knows five lookup methods', () => {
    const methods: LookupMethod[] = ['linkedin', 'celular', 'email', 'nombre_empresa', 'nombre_pais'];
    expect(runnableMethods(FULL.lead)).toEqual(methods);
  });
});
