import { describe, expect, it } from 'vitest';
import { defaultConfig } from './config';
import { runBatch } from './engine';
import { decide } from './match';
import { isLinkedinPersonUrl, linkedinSlug, normalizeLinkedinUrl } from './normalize';
import { resolveCall } from '../../../server/people';
import { BATCH_ADAPTERS, adapterOf } from './providers';
import { BatchRecorder, type BatchApi } from './recorder';
import { buildCsv, exportRows } from './report';
import { TEMPLATE_HEADERS, buildSample, demoSampleText, templateCsv } from './sample';
import { savedParams } from './saveHook';
import { makeLead } from './testLead';
import type { AttemptRecord, Candidate, LeadOutcome, MethodDefinition, ProviderAdapter, ProviderCode } from './types';
import { buildRegistrarPayload, configuracionOf, dbMethodCode, sanitizeIntento, sanitizeResultado } from './wire';

const LINK = 'https://www.linkedin.com/in/juan-perez-demo';
const lead = makeLead({ linkedinUrl: LINK });
const opts = { fetchProfile: true, maxCandidates: 3 };

function method(adapter: ProviderAdapter, code: MethodDefinition['code']): MethodDefinition {
  const m = adapter.methods.find((x) => x.code === code);
  if (!m) throw new Error(`missing method ${code}`);
  return m;
}

describe('normalizeLinkedinUrl', () => {
  it.each([
    ['https://www.linkedin.com/in/Juan-Perez/', LINK.replace('juan-perez-demo', 'juan-perez')],
    ['linkedin.com/in/juan-perez', 'https://www.linkedin.com/in/juan-perez'],
    ['www.linkedin.com/in/juan-perez?utm_source=share&utm_medium=member', 'https://www.linkedin.com/in/juan-perez'],
    ['HTTP://PE.LinkedIn.com/in/Juan-Perez/#experience', 'https://www.linkedin.com/in/juan-perez'],
    ['  <https://linkedin.com/in/juan-perez>  ', 'https://www.linkedin.com/in/juan-perez'],
    ['https://www.linkedin.com/in/jos%C3%A9-p%C3%A9rez', 'https://www.linkedin.com/in/jos%c3%a9-p%c3%a9rez'],
  ])('accepts %s', (raw, expected) => {
    expect(normalizeLinkedinUrl(raw)).toEqual({ value: expected, reason: null });
  });

  it('treats an empty value as missing, not as an error', () => {
    expect(normalizeLinkedinUrl('')).toEqual({ value: null, reason: null });
    expect(normalizeLinkedinUrl(null)).toEqual({ value: null, reason: null });
  });

  it.each([
    'https://www.linkedin.com/company/acme',
    'https://www.linkedin.com/school/universidad',
    'https://www.linkedin.com/in/',
    'https://www.linkedin.com/in/juan/details/experience',
    'https://example.com/in/juan-perez',
    'https://linkedin.com.evil.example/in/juan-perez',
    'https://evil.example/?u=linkedin.com/in/juan',
    'https://user:pass@www.linkedin.com/in/juan-perez',
    'ftp://www.linkedin.com/in/juan-perez',
    'juan perez',
  ])('rejects %s with a reason', (raw) => {
    const r = normalizeLinkedinUrl(raw);
    expect(r.value).toBeNull();
    expect(r.reason).toBeTruthy();
  });

  it('reads the username of any copy of a link and checks the strict server form', () => {
    expect(linkedinSlug('https://example.com/in/Jcp-2')).toBe('jcp-2');
    expect(linkedinSlug('https://x/other')).toBeNull();
    expect(isLinkedinPersonUrl('linkedin.com/in/jcp')).toBe(true);
    expect(isLinkedinPersonUrl('https://pe.linkedin.com/in/jcp')).toBe(true);
    expect(isLinkedinPersonUrl('https://www.linkedin.com/in/jcp?x=1')).toBe(false);
    expect(isLinkedinPersonUrl(`https://www.linkedin.com/in/${'a'.repeat(200)}`)).toBe(false);
    expect(isLinkedinPersonUrl(12)).toBe(false);
  });
});

describe('the LinkedIn method of every adapter', () => {
  it('comes first in each cascade and needs a valid link on the lead', () => {
    for (const a of BATCH_ADAPTERS) {
      expect(a.methods[0].code).toBe('linkedin');
      expect(a.methods[0].applicable(lead)).toBe(true);
      expect(a.methods[0].applicable(makeLead())).toBe(false);
    }
    expect(defaultConfig().providers.lusha.methods[0]).toBe('linkedin');
  });

  describe('EnrichLayer', () => {
    const a = adapterOf('enrichlayer');
    const m = method(a, 'linkedin');

    it('asks for the profile of the link: the profile request is the lookup', () => {
      const req = m.buildRequest([lead], opts);
      expect(req).toEqual({ method: 'GET', path: '/api/v2/profile', query: { profile_url: LINK, skills: 'include' } });
      expect(req).toEqual(a.buildProfileRequest([{ profileUrl: LINK, personId: null, name: null, country: null, companies: [], headline: null, providerScores: null, profile: null }]));
      expect(m.cost).toMatchObject({ hit: 1, miss: 0, profileBundled: 0 });
    });

    it('parses a hit of the same username, a renamed one and a miss', () => {
      const profile = { public_identifier: 'juan-perez-demo', full_name: 'Juan Pérez', country: 'PE', experiences: [{ company: 'Telefónica', ends_at: null }] };
      const [hit] = m.parseCandidates(profile, [lead]);
      expect(hit.candidates[0]).toMatchObject({ name: 'Juan Pérez', urlMatched: true, profileUrl: LINK });
      expect(hit.candidates[0].profile).toBe(profile);
      expect(m.parseCandidates({ ...profile, public_identifier: 'otro' }, [lead])[0].candidates[0].urlMatched).toBe(false);
      expect(m.parseCandidates({ full_name: 'Sin usuario' }, [lead])[0].candidates[0].urlMatched).toBe(false);
      expect(m.parseCandidates(null, [lead])[0].candidates).toEqual([]);
      expect(m.parseCandidates({}, [lead])[0].candidates).toEqual([]);
    });
  });

  describe('Crustdata', () => {
    const a = adapterOf('crustdata');
    const m = method(a, 'linkedin');
    const row = (url: string | null) => ({
      matched_on: LINK,
      match_status: 'matched',
      matches: [{ person_data: { crustdata_person_id: 9, basic_profile: { name: 'Juan Pérez', location: { country: 'Peru' } }, social_handles: { professional_network_identifier: { profile_url: url } } } }],
    });

    it('enriches by the profile link, with the same fields as the profile fetch', () => {
      const req = m.buildRequest([lead], opts);
      expect(req.method).toBe('POST');
      expect(req.path).toBe('/person/enrich');
      expect(req.body).toEqual({ professional_network_profile_urls: [LINK], fields: ['basic_profile', 'experience', 'education', 'social_handles'] });
      expect((a.buildProfileRequest([{ profileUrl: null, personId: 4, name: null, country: null, companies: [], headline: null, providerScores: null, profile: null }]).body as { fields: string[] }).fields).toEqual((req.body as { fields: string[] }).fields);
    });

    it('parses a hit (without echoing the link it was given), a different link and a miss', () => {
      const [hit] = m.parseCandidates([row('https://www.linkedin.com/in/juan-perez-demo')], [lead]);
      expect(hit.candidates[0]).toMatchObject({ personId: 9, name: 'Juan Pérez', urlMatched: true });
      expect(JSON.stringify(hit.candidates[0].profile)).not.toContain('matched_on');
      expect(m.parseCandidates([row('https://example.com/in/otro')], [lead])[0].candidates[0].urlMatched).toBe(false);
      expect(m.parseCandidates([row(null)], [lead])[0].candidates[0].urlMatched).toBe(false);
      expect(m.parseCandidates([{ matched_on: LINK, match_status: 'not_found', matches: [] }], [lead])[0].candidates).toEqual([]);
      expect(m.parseCandidates(null, [lead])[0].candidates).toEqual([]);
    });
  });

  describe('People Data Labs', () => {
    const m = method(adapterOf('peopledatalabs'), 'linkedin');

    it('sends the link as the profile of a person enrichment, in the documented form', () => {
      const req = m.buildRequest([lead], { ...opts, enabledMethods: ['linkedin', 'email'] });
      expect(req).toMatchObject({ method: 'POST', path: '/v5/person/enrich', body: { profile: 'linkedin.com/in/juan-perez-demo', email: lead.email, min_likelihood: 8 } });
      expect(m.buildRequest([lead], { ...opts, enabledMethods: ['email'] }).body).not.toHaveProperty('profile');
      expect(m.buildRequest([makeLead()], { ...opts, enabledMethods: ['linkedin'] }).body).not.toHaveProperty('profile');
    });

    it('trusts a 200 with a likelihood of 8 or more, whatever the name says', () => {
      const body = (likelihood: number) => ({ status: 200, likelihood, matched: ['profile'], data: { full_name: 'Otro Nombre', job_title: 'Analista', linkedin_url: 'https://www.linkedin.com/in/otro-slug' } });
      expect(m.parseCandidates(body(9), [lead])[0].candidates[0]).toMatchObject({ urlMatched: true, reviewReason: undefined });
      expect(m.parseCandidates(body(7), [lead])[0].candidates[0].urlMatched).toBe(false);
      expect(m.parseCandidates({ status: 404 }, [lead])[0].candidates).toEqual([]);
    });
  });

  describe('Lusha', () => {
    const m = method(adapterOf('lusha'), 'linkedin');

    it('searches the link alone and never asks for contact data', () => {
      const req = m.buildRequest([lead], opts);
      expect(req).toEqual({ method: 'POST', path: '/v3/contacts/search', body: { contacts: [{ linkedinUrl: LINK }] } });
      expect(JSON.stringify(req.body)).not.toMatch(/email|phone|reveal/i);
    });

    it('is confident only when the card carries the same link', () => {
      const card = (link: string | null) => ({ results: [{ firstName: 'Juan', lastName: 'Pérez', jobTitle: { title: 'Analista' }, company: { name: 'Ejemplo' }, socialLinks: { linkedin: link } }], billing: { creditsCharged: 1 } });
      expect(m.parseCandidates(card(LINK), [lead])[0].candidates[0].urlMatched).toBe(true);
      expect(m.parseCandidates(card('https://www.linkedin.com/in/otro'), [lead])[0].candidates[0].urlMatched).toBe(false);
      expect(m.parseCandidates(card(null), [lead])[0].candidates[0].urlMatched).toBe(false);
      expect(m.parseCandidates({ results: [{ error: { code: 'NOT_FOUND' } }] }, [lead])[0].candidates).toEqual([]);
    });
  });
});

describe('deciding a LinkedIn lookup', () => {
  const candidate = (urlMatched: boolean): Candidate => ({ profileUrl: LINK, personId: null, name: 'Nombre Distinto', country: 'PE', companies: [], headline: null, providerScores: null, profile: {}, urlMatched });

  it('accepts a profile of the same link and sends any other to review', () => {
    expect(decide(lead, 'linkedin', [candidate(true)]).result).toBe('encontrado');
    const doubtful = decide(lead, 'linkedin', [candidate(false)]);
    expect(doubtful.result).toBe('requiere_revision');
    expect(doubtful.reason).toMatch(/enlace de LinkedIn/);
    expect(decide(lead, 'linkedin', []).result).toBe('no_encontrado');
  });
});

describe('the engine with a LinkedIn link', () => {
  const body = { public_identifier: 'juan-perez-demo', full_name: 'Juan Pérez', country: 'PE', headline: 'Gerente', experiences: [{ company: 'Telefónica', title: 'Gerente', ends_at: null }] };

  function run(leads: ReturnType<typeof makeLead>[]) {
    const cfg = defaultConfig();
    cfg.mode = 'real';
    cfg.providers.enrichlayer.creditCap = 20;
    cfg.providers.crustdata.enabled = false;
    const calls: string[] = [];
    const promise = runBatch(leads, cfg, [adapterOf('enrichlayer')], {
      now: () => 0,
      sleep: async () => {},
      transport: async (_id, req) => {
        calls.push(req.path);
        if (req.path.endsWith('credit-balance')) return { status: 200, body: { credit_balance: 100 }, header: () => null, ms: 1 };
        return { status: 200, body, header: () => null, ms: 5 };
      },
    }).promise;
    return { promise, calls };
  }

  it('finds the person with one request: the profile that answers the link is the full profile', async () => {
    const { promise, calls } = run([lead]);
    const summary = await promise;
    expect(calls.filter((p) => p === '/api/v2/profile')).toHaveLength(1);
    expect(summary.outcomes[0]).toMatchObject({ result: 'encontrado', method: 'linkedin', credits: 1 });
    expect(summary.attempts.map((a) => a.method)).toEqual(['linkedin']);
  });

  it('leaves no skipped LinkedIn attempt behind for a lead without a link', async () => {
    const { promise } = run([makeLead({ phone: null, email: null, company: '', country: null })]);
    const summary = await promise;
    expect(summary.attempts.some((a) => a.method === 'linkedin')).toBe(false);
  });
});

describe('/__people accepts a LinkedIn link only when it is one', () => {
  const PDL = '/peopledatalabs/v5/person/enrich';
  const LUSHA = '/lusha/v3/contacts/search';

  it('People Data Labs: the profile field', () => {
    const ok = resolveCall(PDL, 'POST', { profile: 'linkedin.com/in/juan-perez', min_likelihood: 8 });
    expect(ok?.id).toBe('peopledatalabs');
    expect(new URL(ok!.url).searchParams.get('profile')).toBe('linkedin.com/in/juan-perez');
    expect(resolveCall(PDL, 'POST', { profile: 'https://pe.linkedin.com/in/juan-perez', min_likelihood: 8 })).not.toBeNull();
    for (const profile of ['https://www.linkedin.com/company/acme', 'https://evil.example/in/juan', 'https://linkedin.com.evil.example/in/juan', 'linkedin.com/in/juan?x=1', 'x'.repeat(201), 42]) {
      expect(resolveCall(PDL, 'POST', { profile, min_likelihood: 8 })).toBeNull();
    }
  });

  it('Lusha: the linkedinUrl field', () => {
    const ok = resolveCall(LUSHA, 'POST', { contacts: [{ linkedinUrl: LINK }] });
    expect(ok?.url).toBe('https://api.lusha.com/v3/contacts/search');
    expect(JSON.parse(String(ok?.init.body))).toEqual({ contacts: [{ linkedinUrl: LINK }] });
    for (const linkedinUrl of ['https://www.linkedin.com/company/acme', 'https://example.com/in/juan', 'javascript:alert(1)', '', 7]) {
      expect(resolveCall(LUSHA, 'POST', { contacts: [{ linkedinUrl }] })).toBeNull();
    }
  });

  it('keeps every other check', () => {
    expect(resolveCall(PDL, 'POST', { profile: 'linkedin.com/in/juan', min_likelihood: 1 })).toBeNull();
    expect(resolveCall(PDL, 'POST', { profile: 'linkedin.com/in/juan', reveal: 'phones', min_likelihood: 8 })).toBeNull();
    expect(resolveCall(LUSHA, 'POST', { contacts: [{ linkedinUrl: LINK, phones: 'reveal' }] })).toBeNull();
    expect(resolveCall(LUSHA, 'POST', { contacts: [{ linkedinUrl: LINK }], reveal: ['phones'] })).toBeNull();
    expect(resolveCall(LUSHA, 'GET', null)).toBeNull();
  });
});

describe('the LinkedIn column of a sample', () => {
  const HEADER = 'IdOportunidad,Nombres,ApellidoPaterno,Email,Pais';

  it.each(['LinkedIn', 'url_linkedin', 'Perfil LinkedIn', 'LinkedIn URL', 'linkedinurl', 'LINKEDIN_URL', 'Enlace LinkedIn'])('recognizes the header %s', (title) => {
    const r = buildSample(`${HEADER},${title}\n1,Ana,Rojas,a@x.example,PE,linkedin.com/in/Ana-Rojas/`);
    expect(r.leads[0].linkedinUrl).toBe('https://www.linkedin.com/in/ana-rojas');
  });

  it('counts the coverage, warns about a bad link and keeps the lead when it has another identifier', () => {
    const r = buildSample([`${HEADER},LinkedIn`, '1,Ana,Rojas,a@x.example,PE,https://www.linkedin.com/in/ana', '2,Luis,Soto,l@x.example,CO,https://www.linkedin.com/company/acme', '3,Eva,Paz,e@x.example,MX,'].join('\n'));
    expect(r.coverage.linkedin).toBeCloseTo(1 / 3);
    expect(r.leads).toHaveLength(3);
    expect(r.leads[1].linkedinUrl).toBeUndefined();
    expect(r.warnings).toEqual([expect.objectContaining({ idOportunidad: 2, field: 'linkedin' })]);
  });

  it('is enough to look a person up, even without a name, phone or email', () => {
    const r = buildSample(['IdOportunidad,LinkedIn', '1,https://www.linkedin.com/in/ana', '2,'].join('\n'));
    expect(r.leads.map((l) => l.idOportunidad)).toEqual([1]);
    expect(r.rejected).toEqual([expect.objectContaining({ line: 3 })]);
  });

  it('adds the column to the template and to the demo sample', () => {
    expect(TEMPLATE_HEADERS[TEMPLATE_HEADERS.length - 1]).toBe('LinkedIn');
    expect(buildSample(templateCsv()).leads[0].linkedinUrl).toMatch(/^https:\/\/www\.linkedin\.com\/in\/.+ejemplo$/);
    const demo = buildSample(demoSampleText());
    expect(demo.leads.some((l) => l.linkedinUrl)).toBe(true);
    expect(demo.leads.some((l) => !l.linkedinUrl)).toBe(true);
    expect(demo.coverage.linkedin).toBeGreaterThan(0);
    expect(demo.rejected).toEqual([]);
  });
});

describe('the LinkedIn link is a personal identifier: it never leaves the browser tab toward the database', () => {
  function fakeApi() {
    const sent: unknown[] = [];
    const api: BatchApi = {
      registrarLote: async (p) => {
        sent.push(p);
        return { ok: true, idLote: 9, registros: p.registros.map((r) => ({ idRegistro: 100 + r.posicion, idOportunidad: r.idOportunidad, posicion: r.posicion })) };
      },
      registrarIntento: async (p) => {
        sent.push(p);
        return { ok: true };
      },
      registrarResultado: async (p) => {
        sent.push(p);
        return { ok: true };
      },
      actualizarEstado: async (idLote, estado) => {
        sent.push({ idLote, estado });
        return { ok: true };
      },
    };
    return { api, sent };
  }

  const attempt = (extra: Partial<AttemptRecord> = {}): AttemptRecord => ({
    providerId: 'enrichlayer',
    idOportunidad: 1,
    method: 'linkedin',
    result: 'encontrado',
    position: 1,
    candidateCount: 1,
    confidence: 0.98,
    credits: 1,
    creditsEstimated: true,
    durationMs: 100,
    httpCode: null,
    errorText: null,
    idConsulta: null,
    profileUrl: LINK,
    at: '2026-01-01T00:00:00.000Z',
    ...extra,
  });

  const outcome: LeadOutcome = { providerId: 'enrichlayer', idOportunidad: 1, result: 'encontrado', method: 'linkedin', confidence: 0.98, credits: 1, idConsulta: 5, profileUrl: LINK, profile: null, candidates: [], reason: null, manuallyReviewed: false };

  it('stores a LinkedIn lookup as `perfil`, without the link', async () => {
    const { api, sent } = fakeApi();
    const created = await BatchRecorder.create('Piloto', defaultConfig(), [lead], api);
    if (created.status !== 'ok') throw new Error('not ok');
    created.recorder.recordAttempt(attempt());
    created.recorder.recordOutcome(outcome);
    await created.recorder.flush();
    const [, , intento, resultado] = sent;
    expect(intento).toMatchObject({ metodo: 'perfil', urlPerfil: null });
    expect(resultado).toMatchObject({ metodo: 'perfil', urlPerfil: null });
    expect(JSON.stringify(sent)).not.toMatch(/linkedin|juan-perez-demo/i);
  });

  it('keeps the link of other methods untouched (it is the link of the person that was found)', async () => {
    const { api, sent } = fakeApi();
    const created = await BatchRecorder.create('Piloto', defaultConfig(), [lead], api);
    if (created.status !== 'ok') throw new Error('not ok');
    created.recorder.recordAttempt(attempt({ method: 'email', profileUrl: 'https://example.com/in/x' }));
    await created.recorder.flush();
    expect(sent[2]).toMatchObject({ metodo: 'email', urlPerfil: 'https://example.com/in/x' });
  });

  it('maps the method for the catalog of the database and refuses the new code on the wire', () => {
    expect(dbMethodCode('linkedin')).toBe('perfil');
    expect(dbMethodCode('email')).toBe('email');
    const base = { idRegistro: 1, proveedor: 'enrichlayer', resultado: 'encontrado', posicion: 1 };
    expect(sanitizeIntento({ ...base, metodo: 'linkedin' })).toBeNull();
    expect(sanitizeResultado({ ...base, metodo: 'linkedin' })).toBeNull();
    expect(sanitizeIntento({ ...base, metodo: 'perfil' })).not.toBeNull();
  });

  it('adds no flag and no value for the link to the lote, and keeps the code out of its configuration', () => {
    const cfg = defaultConfig();
    const json = JSON.stringify(buildRegistrarPayload('Piloto', cfg, [lead]));
    expect(json).not.toMatch(/linkedin|juan-perez-demo/i);
    expect(Object.keys(buildRegistrarPayload('Piloto', cfg, [lead]).registros[0]).sort()).toEqual(['idAlumno', 'idOportunidad', 'pais', 'posicion', 'segmento', 'tieneCelular', 'tieneEmail', 'tieneEmpresa', 'tieneNombre']);
    const stored = configuracionOf(cfg) as { proveedores: Record<ProviderCode, { metodos: string[] }> };
    expect(stored.proveedores.enrichlayer.metodos).not.toContain('linkedin');
    expect(stored.proveedores.enrichlayer.metodos[0]).toBe('perfil');
  });

  it('keeps the link out of the CSV export', () => {
    const rows = exportRows([{ idOportunidad: 1, country: 'PE', segment: null }], [outcome]);
    expect(rows[0].profileUrl).toBeNull();
    expect(buildCsv(rows)).not.toMatch(/linkedin\.com|juan-perez-demo/i);
  });

  it('does not store the link with a saved profile either', () => {
    const args = { method: 'linkedin' as const, params: { profile_url: LINK, skills: 'include' } };
    expect(savedParams(args)).toEqual({ skills: 'include' });
    expect(savedParams({ method: 'email', params: { profile_url: 'https://example.com/in/x' } })).toEqual({ profile_url: 'https://example.com/in/x' });
  });
});
