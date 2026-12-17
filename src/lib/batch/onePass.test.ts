import { expect, it } from 'vitest';
import { resolveCall } from '../../../server/people';
import { adapterOf } from './providers';
import { defaultConfig } from './config';
import { runBatch } from './engine';
import { makeLead } from './testLead';
const lead = makeLead();
const pdl = {
  status: 200,
  likelihood: 9,
  matched: ['email'],
  data: { full_name: 'Juan Pérez', location_country: 'peru', job_title: 'Analista' },
};
const lusha = {
  results: [
    {
      id: '123',
      firstName: 'Juan',
      lastName: 'Pérez',
      company: { name: 'Ejemplo' },
      jobTitle: { title: 'Analista' },
      location: { country: 'Peru' },
    },
  ],
  billing: { creditsCharged: 2 },
};
it('offers opt-in identifiers without revealing new contact details', () => {
  for (const id of ['peopledatalabs', 'lusha'] as const) {
    const a = adapterOf(id);
    expect(a.id).toBe(id);
    expect(defaultConfig().providers[id].enabled).toBe(false);
    expect(a.methods.some((m) => m.applicable({ ...lead, email: null, phone: null, company: '' }))).toBe(false);
    const m = a.methods.find((x) => x.code === 'email')!;
    const req = m.buildRequest([lead], { fetchProfile: true, maxCandidates: 3 });
    if (id === 'peopledatalabs')
      expect(req).toMatchObject({
        path: '/v5/person/enrich',
        body: { email: lead.email, phone: lead.phone, min_likelihood: 8 },
      });
    else {
      expect(req).toMatchObject({ path: '/v3/contacts/search', body: { contacts: [{ email: lead.email }] } });
      expect(JSON.stringify(req.body)).not.toMatch(/phone|reveal/i);
      expect(m.parseCandidates(lusha, [lead])[0].candidates[0].name).toBe('Juan Pérez');
    }
  }
});
it('stops at a confirmed hit across providers and retains its bundled profile', async () => {
  const cfg = defaultConfig();
  cfg.mode = 'real';
  for (const id of ['peopledatalabs', 'lusha'] as const) Object.assign(cfg.providers[id], { enabled: true, creditCap: 5 });
  const calls: string[] = [];
  const summary = await runBatch([lead], cfg, [adapterOf('peopledatalabs'), adapterOf('lusha')], {
    now: () => 0,
    sleep: async () => {},
    transport: async (id) => {
      calls.push(id);
      return { status: 200, body: id === 'lusha' ? lusha : pdl, ms: 1, header: () => null };
    },
  }).promise;
  expect(calls).toEqual(['peopledatalabs']);
  expect(summary.outcomes.map((o) => o.result)).toEqual(['encontrado', 'omitido']);
  expect(summary.outcomes[0]).toMatchObject({ profile: pdl.data, credits: 1 });
});
it('reserves the account price before a search; missing pricing never calls the paid route', async () => {
  for (const price of [null, { credits: 3, perQuantity: 2 }]) {
    const cfg = defaultConfig();
    cfg.mode = 'real';
    Object.assign(cfg.providers.lusha, { enabled: true, creditCap: 2 });
    const calls: string[] = [];
    const s = await runBatch([lead], cfg, [adapterOf('lusha')], {
      now: () => 0,
      sleep: async () => {},
      transport: async (_, r) => {
        calls.push(r.path);
        return { status: 200, body: { pricing: { api_search: price } }, header: () => null, ms: 0 };
      },
    }).promise;
    expect(calls).toEqual(['/v3/account/usage']);
    expect(s.providers.lusha.stopReason).toBe(price ? 'tope' : 'tarifa');
  }
});
it('charges the reported cost even on an explicit Lusha miss, and uses only enabled identifiers', async () => {
  const cfg = defaultConfig();
  cfg.mode = 'real';
  Object.assign(cfg.providers.lusha, { enabled: true, creditCap: 8, methods: ['nombre_empresa'] });
  const requests: unknown[] = [];
  const s = await runBatch([lead], cfg, [adapterOf('lusha')], {
    now: () => 0,
    sleep: async () => {},
    transport: async (_, r) => {
      if (r.path.endsWith('usage'))
        return { status: 200, body: { pricing: { api_search: { credits: 3, perQuantity: 1 } } }, ms: 0, header: () => null };
      requests.push(r.body);
      return {
        status: 200,
        body: { results: [{ error: { code: 'NOT_FOUND' } }], billing: { creditsCharged: 2 } },
        ms: 0,
        header: () => null,
      };
    },
  }).promise;
  expect(requests).toHaveLength(1);
  expect(JSON.stringify(requests)).not.toContain(lead.email);
  expect(s.outcomes[0]).toMatchObject({ result: 'no_encontrado', credits: 2 });
});
it('does not retry uncertain costs or interpret an invalid payload as a miss', async () => {
  const cfg = defaultConfig();
  cfg.mode = 'real';
  Object.assign(cfg.providers.peopledatalabs, { enabled: true, creditCap: 4 });
  let calls = 0;
  const s = await runBatch([lead], cfg, [adapterOf('peopledatalabs')], {
    now: () => 0,
    sleep: async () => {},
    transport: async () => {
      calls++;
      throw Error();
    },
  }).promise;
  expect(calls).toBe(1);
  expect(s.providers.peopledatalabs.stopReason).toBe('cargo_incierto');
  expect(s.outcomes[0].result).toBe('error');
  expect(
    adapterOf('lusha').validateResponse?.({ results: [{ error: { code: 'INVALID' } }], billing: { creditsCharged: 0 } }),
  ).toBe('error');
});
it('allows only fixed proxy operations and forbids additional billed fields', () => {
  const ok = { contacts: [{ email: 'fiction@example.com' }] };
  expect(resolveCall('/lusha/v3/contacts/search', 'POST', ok)?.url).toBe('https://api.lusha.com/v3/contacts/search');
  expect(resolveCall('/lusha/v3/contacts/search-and-enrich', 'POST', ok)).toBeNull();
  expect(resolveCall('/lusha/v3/contacts/search', 'POST', { ...ok, reveal: ['phones'] })).toBeNull();
  expect(resolveCall('/peopledatalabs/v5/person/enrich', 'POST', { email: 'a@example.com', min_likelihood: 1 })).toBeNull();
  expect(resolveCall('https://example.com', 'POST', ok)).toBeNull();
});

it('does not accept name-only cards as an enriched professional match', () => {
  const m = adapterOf('lusha').methods.find((x) => x.code === 'email')!;
  const c = m.parseCandidates({ results: [{ firstName: 'Juan', lastName: 'Pérez' }], billing: { creditsCharged: 1 } }, [
    lead,
  ])[0].candidates[0];
  expect(c.reviewReason).toBeTruthy();
  const actual = resolveCall('/peopledatalabs/v5/person/enrich', 'POST', { email: 'test@example.com', min_likelihood: 8 });
  expect(new URL(actual!.url).searchParams.get('required')).toContain('job_title');
});
