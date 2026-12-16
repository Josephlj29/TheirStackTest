import { describe, expect, it } from 'vitest';
import { makeLead } from '../testLead';
import type { MethodDefinition, ProviderAdapter } from '../types';
import { crustdataAdapter } from './crustdata';
import { enrichlayerAdapter } from './enrichlayer';

const lead = makeLead();
const opts = { fetchProfile: true, maxCandidates: 3 };

function method(adapter: ProviderAdapter, code: MethodDefinition['code']): MethodDefinition {
  const m = adapter.methods.find((x) => x.code === code);
  if (!m) throw new Error(`missing method ${code}`);
  return m;
}

describe('EnrichLayer adapter', () => {
  const a = enrichlayerAdapter;

  it('offers the LinkedIn link first and then the four methods in cascade order', () => {
    expect(a.methods.map((m) => m.code)).toEqual(['linkedin', 'celular', 'email', 'nombre_empresa', 'nombre_pais']);
  });

  it('applicability follows the data of the lead', () => {
    const bare = makeLead({ phone: null, email: null, company: '', country: null });
    expect(a.methods.filter((m) => m.applicable(bare))).toHaveLength(0);
    expect(method(a, 'celular').applicable(makeLead())).toBe(true);
    expect(method(a, 'nombre_empresa').applicable(makeLead({ company: '' }))).toBe(false);
    expect(method(a, 'nombre_pais').applicable(makeLead({ country: null }))).toBe(false);
  });

  it('phone lookup sends the E.164 number', () => {
    expect(method(a, 'celular').buildRequest([lead], opts)).toEqual({ method: 'GET', path: '/api/v2/resolve/phone', query: { phone_number: '+51900000001' } });
  });

  it('email lookup is superficial so a miss is not charged, and enriches only when asked', () => {
    const on = method(a, 'email').buildRequest([lead], opts);
    expect(on.path).toBe('/api/v2/profile/resolve/email');
    expect(on.query).toMatchObject({ email: 'juan.perez@empresa.example', lookup_depth: 'superficial', enrich_profile: 'enrich' });
    const off = method(a, 'email').buildRequest([lead], { ...opts, fetchProfile: false });
    expect(off.query).toMatchObject({ lookup_depth: 'superficial' });
    expect(off.query?.enrich_profile).toBeUndefined();
  });

  it('name + company skips similarity checks (no charge on null) and sends the first name only', () => {
    const r = method(a, 'nombre_empresa').buildRequest([lead], opts);
    expect(r.path).toBe('/api/v2/profile/resolve');
    expect(r.query).toMatchObject({ first_name: 'Juan', last_name: 'Pérez Gómez', company_domain: 'Telefónica del Perú', similarity_checks: 'skip', enrich_profile: 'enrich' });
  });

  it('name + country keeps the page small and asks for the profile data to score candidates', () => {
    const r = method(a, 'nombre_pais').buildRequest([lead], opts);
    expect(r.path).toBe('/api/v2/search/person');
    expect(r.query).toMatchObject({ first_name: 'Juan', last_name: 'Pérez', country: 'PE', page_size: '3', enrich_profiles: 'enrich' });
  });

  it('parses a phone hit and a phone miss', () => {
    const m = method(a, 'celular');
    const hit = m.parseCandidates({ linkedin_profile_url: 'https://www.linkedin.com/in/jcp', twitter_profile_url: null, facebook_profile_url: null }, [lead]);
    expect(hit[0].candidates).toHaveLength(1);
    expect(hit[0].candidates[0].profileUrl).toBe('https://www.linkedin.com/in/jcp');
    expect(m.parseCandidates({ linkedin_profile_url: null }, [lead])[0].candidates).toEqual([]);
    expect(m.parseCandidates(null, [lead])[0].candidates).toEqual([]);
  });

  it('parses an email hit with its profile', () => {
    const profile = { full_name: 'Juan Pérez', country: 'PE', headline: 'Gerente', experiences: [{ company: 'Telefónica', title: 'Gerente', ends_at: null }] };
    const [r] = method(a, 'email').parseCandidates({ linkedin_profile_url: 'https://www.linkedin.com/in/jcp', similarity_score: 0.9, profile }, [lead]);
    expect(r.candidates[0]).toMatchObject({ profileUrl: 'https://www.linkedin.com/in/jcp', name: 'Juan Pérez', country: 'PE', companies: ['Telefónica'], headline: 'Gerente' });
    expect(r.candidates[0].profile).toBe(profile);
  });

  it('parses a name + company answer with the provider scores', () => {
    const [r] = method(a, 'nombre_empresa').parseCandidates({ url: 'https://www.linkedin.com/in/jcp', name_similarity_score: 0.9, company_similarity_score: 0.8, profile: null }, [lead]);
    expect(r.candidates[0].profileUrl).toBe('https://www.linkedin.com/in/jcp');
    expect(r.candidates[0].providerScores).toMatchObject({ name: 0.9, company: 0.8 });
  });

  it('parses the candidates of a person search', () => {
    const body = {
      results: [
        { linkedin_profile_url: 'https://www.linkedin.com/in/a', profile: { full_name: 'Juan Pérez', country: 'PE' } },
        { linkedin_profile_url: 'https://www.linkedin.com/in/b', profile: { full_name: 'Juan Pérez Soto', country: 'PE' } },
      ],
      next_page: null,
    };
    const [r] = method(a, 'nombre_pais').parseCandidates(body, [lead]);
    expect(r.candidates.map((c) => c.name)).toEqual(['Juan Pérez', 'Juan Pérez Soto']);
  });

  it('fetches the full profile one at a time, including skills when available', () => {
    expect(a.profileBatchSize).toBe(1);
    const r = a.buildProfileRequest([{ profileUrl: 'https://www.linkedin.com/in/jcp', personId: null, name: null, country: null, companies: [], headline: null, providerScores: null, profile: null }]);
    expect(r).toEqual({ method: 'GET', path: '/api/v2/profile', query: { profile_url: 'https://www.linkedin.com/in/jcp', skills: 'include' } });
  });

  it('classifies errors for the engine', () => {
    expect(a.classifyError(404, null)).toBe('miss');
    expect(a.classifyError(429, null)).toBe('throttle');
    expect(a.classifyError(503, null)).toBe('retry');
    expect(a.classifyError(403, null)).toBe('stop_credits');
    expect(a.classifyError(401, null)).toBe('stop_key');
    expect(a.classifyError(400, null)).toBe('error');
  });

  it('reads the balance', () => {
    expect(a.balanceRequest).toEqual({ method: 'GET', path: '/api/v2/credit-balance' });
    expect(a.readBalance({ credit_balance: 123 })).toBe(123);
    expect(a.readBalance({})).toBeNull();
  });
});

describe('Crustdata adapter', () => {
  const a = crustdataAdapter;

  it('has no phone lookup', () => {
    expect(a.methods.map((m) => m.code)).toEqual(['linkedin', 'email', 'nombre_pais']);
  });

  it('batches up to 25 emails per identify request', () => {
    const m = method(a, 'email');
    expect(m.batchSize).toBe(25);
    const r = m.buildRequest([lead, makeLead({ email: 'otra@empresa.example' })], opts);
    expect(r).toEqual({ method: 'POST', path: '/person/identify', body: { emails: ['juan.perez@empresa.example', 'otra@empresa.example'] } });
  });

  it('parses identify rows in request order, matched and not found', () => {
    const body = [
      {
        matched_on: 'juan.perez@empresa.example',
        match_type: 'email',
        match_status: 'matched',
        matches: [
          {
            confidence_score: 1,
            person_data: {
              crustdata_person_id: 99,
              basic_profile: { name: 'Juan Pérez', headline: 'Gerente', location: { country: 'Peru', raw: 'Lima, Peru' } },
              social_handles: { professional_network_identifier: { profile_url: 'https://www.linkedin.com/in/jcp' } },
            },
          },
        ],
      },
      { matched_on: 'otra@empresa.example', match_type: 'email', match_status: 'not_found', matches: [] },
    ];
    const rows = method(a, 'email').parseCandidates(body, [lead, makeLead({ email: 'otra@empresa.example' })]);
    expect(rows[0].candidates[0]).toMatchObject({ personId: 99, profileUrl: 'https://www.linkedin.com/in/jcp', name: 'Juan Pérez', country: 'PE', headline: 'Gerente' });
    expect(rows[1].candidates).toEqual([]);
  });

  it('name + country searches by name and country with a small limit and basic fields only', () => {
    const r = method(a, 'nombre_pais').buildRequest([lead], opts);
    expect(r.method).toBe('POST');
    expect(r.path).toBe('/person/search');
    expect(r.body).toEqual({
      filters: {
        op: 'and',
        conditions: [
          { field: 'basic_profile.name', type: '(.)', value: 'Juan Pérez' },
          { field: 'basic_profile.location.country', type: '=', value: 'Peru' },
        ],
      },
      fields: ['basic_profile'],
      limit: 3,
    });
  });

  it('parses the profiles of a person search', () => {
    const body = { profiles: [{ crustdata_person_id: 5, basic_profile: { name: 'Juan Pérez', location: { country: 'Peru' } } }], next_cursor: null, total_count: 1 };
    const [r] = method(a, 'nombre_pais').parseCandidates(body, [lead]);
    expect(r.candidates[0]).toMatchObject({ personId: 5, name: 'Juan Pérez', country: 'PE', profileUrl: null });
  });

  it('fetches full profiles in batches of 25 by person id and parses them back in order', () => {
    expect(a.profileBatchSize).toBe(25);
    const t = (id: number) => ({ profileUrl: null, personId: id, name: null, country: null, companies: [], headline: null, providerScores: null, profile: null });
    const r = a.buildProfileRequest([t(1), t(2)]);
    expect(r.method).toBe('POST');
    expect(r.path).toBe('/person/enrich');
    expect(r.body).toMatchObject({ crustdata_person_ids: [1, 2] });
    const resp = [
      { matched_on: '1', match_status: 'matched', matches: [{ person_data: { crustdata_person_id: 1 } }] },
      { matched_on: '2', match_status: 'matched', matches: [{ person_data: { crustdata_person_id: 2 } }] },
    ];
    const parsed = a.parseProfiles(resp, [t(1), t(2)]);
    expect(parsed[0]).toEqual([resp[0]]);
    expect(parsed[1]).toEqual([resp[1]]);
  });

  it('reads the real cost from the cost header', () => {
    expect(a.costHeader).toBe('X-Credits-Used');
  });

  it('classifies errors: credits stop the provider, a plan without the query disables the method', () => {
    expect(a.classifyError(402, { error: { type: 'insufficient_credits' } })).toBe('stop_credits');
    expect(a.classifyError(403, { error: { type: 'permission_error' } })).toBe('disable_method');
    expect(a.classifyError(429, null)).toBe('throttle');
    expect(a.classifyError(503, null)).toBe('retry');
    expect(a.classifyError(404, null)).toBe('miss');
  });
});
