import { describe, expect, it } from 'vitest';
import { runProvider } from '../lookup';
import { ACCOUNT_PRICED_CAP } from '../planner';
import { companyInput, envOf, fakeTransport } from '../testTransport';
import { crustdataCompany, buildCrustdataCompanyRequest } from './crustdata';
import { enrichlayerCompany } from './enrichlayer';
import { lushaCompany, buildLushaCompanyRequest } from './lusha';
import { buildPdlCompanyRequest, peopledatalabsCompany } from './peopledatalabs';
import { buildTheirstackCompanyRequest, theirstackCompany } from './theirstack';
import { DEFAULT_COMPANY_OPTIONS, countFields, type CompanyOptions } from './types';

const OPTS = DEFAULT_COMPANY_OPTIONS;
const WITH_COUNT: CompanyOptions = { countEmployees: true };
const LINK = 'https://www.linkedin.com/company/acme';

describe('TheirStack, company', () => {
  it('filters by the strongest identifier with limit 1', () => {
    expect(buildTheirstackCompanyRequest(companyInput({ name: 'Acme', domain: 'acme.com', linkedinUrl: LINK, country: 'PE' })).body).toEqual({ limit: 1, company_domain_or: ['acme.com'] });
    expect(buildTheirstackCompanyRequest(companyInput({ name: 'Acme', linkedinUrl: LINK })).body).toEqual({ limit: 1, company_linkedin_url_or: [LINK] });
    // The country only narrows a search by name.
    expect(buildTheirstackCompanyRequest(companyInput({ name: 'Acme', country: 'PE' })).body).toEqual({ limit: 1, company_name_case_insensitive_or: ['Acme'], company_country_code_or: ['PE'] });
    expect(buildTheirstackCompanyRequest(companyInput({ domain: 'acme.com' }))).toMatchObject({ method: 'POST', path: '/v1/companies/search' });
  });

  it('says why it cannot run and what a run costs', () => {
    expect(theirstackCompany.applicable(companyInput(), OPTS)).toEqual({ ok: false, reason: expect.stringContaining('dominio') });
    expect(theirstackCompany.applicable(companyInput({ name: 'x' }), OPTS).ok).toBe(true);
    expect(theirstackCompany.estimate(companyInput({ name: 'x' }), OPTS)).toMatchObject({ min: 0, max: 3, requests: 1 });
  });

  it('reads a hit with the credits of the header and drafts a save of type companies', async () => {
    const { transport } = fakeTransport(() => ({
      body: { metadata: {}, data: [{ name: 'Acme', domain: 'acme.com', industry: 'Software', country: 'Peru', city: 'Lima', employee_count: 120, founded_year: 2010, linkedin_url: LINK, long_description: 'Hace cosas.' }] },
      headers: { 'X-Credits-Charged': '3' },
    }));
    const run = await runProvider(theirstackCompany, companyInput({ domain: 'acme.com' }), OPTS, envOf(transport));
    expect(run.status).toBe('found');
    expect(run.data?.record).toEqual({ name: 'Acme', domain: 'acme.com', industry: 'Software', employees: '120', hq: 'Lima, Peru', founded: 2010, linkedin: LINK, description: 'Hace cosas.' });
    expect(run.credits).toBe(3);
    expect(run.creditsEstimated).toBe(false);
    expect(run.save).toMatchObject({ tipo: 'companies', cuerpo: { limit: 1 } });
    expect(run.calls).toHaveLength(1);
  });

  it('is a miss without a charge when nothing matches, and names the fix of a rejected key', async () => {
    const miss = await runProvider(theirstackCompany, companyInput({ name: 'Nadie' }), OPTS, envOf(fakeTransport(() => ({ body: { data: [] } })).transport));
    expect(miss.status).toBe('not_found');
    expect(miss.credits).toBe(0);
    expect(miss.save).toBeNull();

    const key = await runProvider(theirstackCompany, companyInput({ name: 'x' }), OPTS, envOf(fakeTransport(() => ({ status: 401, body: {} })).transport));
    expect(key.status).toBe('error');
    expect(key.failure).toMatchObject({ kind: 'key', settings: true });
    expect(key.failure?.message).toContain('rechazó la clave');
  });
});

describe('EnrichLayer, company', () => {
  const profile = { name: 'Acme', website: 'https://www.acme.com/', industry: 'Software', company_size: [51, 200], company_size_on_linkedin: 90, hq: { city: 'Lima', country: 'PE' }, founded_year: 2010, description: 'Hace cosas.', search_id: '123' };

  it('with the LinkedIn page asks for the profile only: 1 credit at most', async () => {
    const { transport, calls } = fakeTransport(() => ({ body: profile }));
    const run = await runProvider(enrichlayerCompany, companyInput({ linkedinUrl: LINK, name: 'Acme' }), OPTS, envOf(transport));
    expect(calls).toHaveLength(1);
    expect(calls[0].request).toEqual({ method: 'GET', path: '/api/v2/company', query: { url: LINK, use_cache: 'if-present' } });
    expect(run.status).toBe('found');
    expect(run.credits).toBe(1);
    expect(run.data?.record).toMatchObject({ name: 'Acme', domain: 'acme.com', industry: 'Software', employees: '51 a 200', hq: 'Lima, PE', founded: 2010, linkedin: LINK });
    expect(enrichlayerCompany.estimate(companyInput({ linkedinUrl: LINK }), OPTS)).toMatchObject({ min: 0, max: 1 });
    expect(run.save).toMatchObject({ tipo: 'enrichlayer.empresa', cuerpo: { url: LINK, _operacion: '/api/v2/company' } });
  });

  it('without it resolves the page by name or domain first: 2 + 1 credits', async () => {
    const { transport, calls } = fakeTransport((_id, req) => (req.path.endsWith('/resolve') ? { body: { url: LINK, profile: null } } : { body: profile }));
    const run = await runProvider(enrichlayerCompany, companyInput({ name: 'Acme', domain: 'acme.com', country: 'PE' }), OPTS, envOf(transport));
    expect(calls.map((c) => c.request.path)).toEqual(['/api/v2/company/resolve', '/api/v2/company']);
    expect(calls[0].request.query).toEqual({ company_domain: 'acme.com', company_name: 'Acme', company_location: 'PE', enrich_profile: 'skip' });
    expect(calls[1].request.query?.url).toBe(LINK);
    expect(run.credits).toBe(3);
    expect(run.calls.map((c) => c.step)).toEqual(['Buscar la página de la empresa', 'Perfil de la empresa']);
    expect(enrichlayerCompany.estimate(companyInput({ name: 'Acme' }), OPTS)).toMatchObject({ min: 2, max: 3, requests: 2 });
    expect(enrichlayerCompany.estimate(companyInput({ name: 'Acme' }), WITH_COUNT)).toMatchObject({ min: 2, max: 4, requests: 3 });
  });

  it('charges the resolve even when it finds no page, and stops there', async () => {
    const { transport, calls } = fakeTransport(() => ({ body: { url: null, profile: null } }));
    const run = await runProvider(enrichlayerCompany, companyInput({ name: 'Nadie' }), OPTS, envOf(transport));
    expect(run.status).toBe('not_found');
    expect(run.credits).toBe(2);
    expect(calls).toHaveLength(1);
  });

  it('counts the employees only when asked, for one more credit', async () => {
    const { transport, calls } = fakeTransport((_id, req) => (req.path.endsWith('/employees/count') ? { body: { verified_employee_count: 842 } } : { body: profile }));
    const run = await runProvider(enrichlayerCompany, companyInput({ linkedinUrl: LINK }), WITH_COUNT, envOf(transport));
    expect(calls.map((c) => c.request.path)).toEqual(['/api/v2/company', '/api/v2/company/employees/count']);
    expect(run.credits).toBe(2);
    expect(run.data?.record.employees).toBe('842');
    expect(run.data?.notes[0]).toContain('conteo verificado');
  });

  it('is a miss without a charge on a 404 and keeps the profile when only the count fails', async () => {
    const miss = await runProvider(enrichlayerCompany, companyInput({ linkedinUrl: LINK }), OPTS, envOf(fakeTransport(() => ({ status: 404, body: {} })).transport));
    expect(miss.status).toBe('not_found');
    expect(miss.credits).toBe(0);

    const half = await runProvider(enrichlayerCompany, companyInput({ linkedinUrl: LINK }), WITH_COUNT, envOf(fakeTransport((_id, req) => (req.path.endsWith('/count') ? { status: 500, body: {} } : { body: profile })).transport));
    expect(half.status).toBe('found');
    expect(half.credits).toBe(1);
    expect(half.data?.notes[0]).toContain('No se pudo contar');
  });

  it('needs at least one identifier', () => {
    expect(enrichlayerCompany.applicable(companyInput(), OPTS).ok).toBe(false);
  });
});

describe('Crustdata, company', () => {
  const answer = (matches: unknown[]) => [{ matched_on: 'acme.com', match_type: 'domain', matches }];
  const hit = { confidence_score: 1, company_data: { basic_info: { name: 'Acme', primary_domain: 'acme.com', professional_network_url: LINK, year_founded: 2010, employee_count_range: '51-200', description: 'Hace cosas.' }, headcount: { total: 130 }, locations: { country: 'Peru', city: 'Lima' }, taxonomy: { professional_network_industry: 'Software' } } };

  it('sends one identifier type per request, strongest first', () => {
    const body = (partial: Parameters<typeof companyInput>[0]) => buildCrustdataCompanyRequest(companyInput(partial)).body as Record<string, unknown>;
    expect(body({ name: 'Acme', domain: 'acme.com', linkedinUrl: LINK })).toMatchObject({ professional_network_profile_urls: [LINK] });
    expect(body({ name: 'Acme', domain: 'acme.com', linkedinUrl: LINK })).not.toHaveProperty('domains');
    expect(body({ name: 'Acme', domain: 'acme.com' })).toMatchObject({ domains: ['acme.com'], exact_match: true });
    expect(body({ name: 'Acme' })).toMatchObject({ names: ['Acme'], exact_match: true });
    expect(body({ name: 'Acme' })).not.toHaveProperty('domains');
    expect(buildCrustdataCompanyRequest(companyInput({ name: 'Acme' }))).toMatchObject({ method: 'POST', path: '/company/enrich' });
  });

  it('reads the best match and the exact credits of the header', async () => {
    const { transport } = fakeTransport(() => ({ body: answer([hit]), headers: { 'X-Credits-Used': '2' } }));
    const run = await runProvider(crustdataCompany, companyInput({ domain: 'acme.com' }), OPTS, envOf(transport));
    expect(run.status).toBe('found');
    expect(run.data?.record).toEqual({ name: 'Acme', domain: 'acme.com', industry: 'Software', employees: '130', hq: 'Lima, Peru', founded: 2010, linkedin: LINK, description: 'Hace cosas.' });
    expect(run.credits).toBe(2);
    expect(run.save).toMatchObject({ tipo: 'crustdata.empresa', cuerpo: { _operacion: '/company/enrich' } });
  });

  it('says when more than one company came back and estimates the charge when the header is absent', async () => {
    const { transport } = fakeTransport(() => ({ body: answer([hit, hit]) }));
    const run = await runProvider(crustdataCompany, companyInput({ name: 'Acme' }), OPTS, envOf(transport));
    expect(run.data?.notes[0]).toContain('1 empresa más');
    expect(run.credits).toBe(4);
    expect(run.creditsEstimated).toBe(true);
  });

  it('is a miss without a charge when there are no matches', async () => {
    const run = await runProvider(crustdataCompany, companyInput({ domain: 'nadie.com' }), OPTS, envOf(fakeTransport(() => ({ body: answer([]), headers: { 'X-Credits-Used': '0' } })).transport));
    expect(run.status).toBe('not_found');
    expect(run.credits).toBe(0);
    expect(crustdataCompany.estimate(companyInput({ domain: 'a.com' }), OPTS)).toMatchObject({ min: 0, max: 2 });
  });

  it('maps 402 to no credits and 429 to wait', async () => {
    const no = await runProvider(crustdataCompany, companyInput({ name: 'a' }), OPTS, envOf(fakeTransport(() => ({ status: 402, body: {} })).transport));
    expect(no.failure).toMatchObject({ kind: 'credits' });
    const wait = await runProvider(crustdataCompany, companyInput({ name: 'a' }), OPTS, envOf(fakeTransport(() => ({ status: 429, body: {} })).transport));
    expect(wait.failure).toMatchObject({ kind: 'rate' });
    expect(wait.failure?.message).toContain('demasiadas solicitudes');
  });
});

describe('People Data Labs, company', () => {
  it('builds the request from whatever was typed, with the LinkedIn page in its own form and the country by name', () => {
    expect(buildPdlCompanyRequest(companyInput({ name: 'Acme', domain: 'acme.com', linkedinUrl: LINK, country: 'PE' }))).toEqual({
      method: 'POST',
      path: '/v5/company/enrich',
      body: { name: 'Acme', website: 'acme.com', profile: 'linkedin.com/company/acme', location: 'Peru' },
    });
    expect(buildPdlCompanyRequest(companyInput({ domain: 'acme.com' })).body).toEqual({ website: 'acme.com' });
    expect(peopledatalabsCompany.applicable(companyInput(), OPTS).ok).toBe(false);
  });

  it('reads a match with its likelihood, charges 1 and saves nothing', async () => {
    const { transport } = fakeTransport(() => ({ body: { status: 200, likelihood: 8, data: { name: 'acme', website: 'acme.com', industry: 'software', size: '51-200', employee_count: 140, founded: 2010, location: { name: 'lima, peru', country: 'peru' }, linkedin_url: 'https://www.linkedin.com/company/acme', summary: 'Hace cosas.' } } }));
    const run = await runProvider(peopledatalabsCompany, companyInput({ domain: 'acme.com' }), OPTS, envOf(transport));
    expect(run.status).toBe('found');
    expect(run.data?.record).toMatchObject({ name: 'acme', domain: 'acme.com', employees: '140', hq: 'lima, peru', founded: 2010, linkedin: LINK });
    expect(run.data?.notes[0]).toContain('8 de 10');
    expect(run.credits).toBe(1);
    expect(run.save).toBeNull();
  });

  it('is a miss without a charge on 404, and warns that a name alone rarely matches', async () => {
    const run = await runProvider(peopledatalabsCompany, companyInput({ name: 'Acme' }), OPTS, envOf(fakeTransport(() => ({ status: 404, body: { error: 'provider_rejected' } })).transport));
    expect(run.status).toBe('not_found');
    expect(run.credits).toBe(0);
    expect(peopledatalabsCompany.estimate(companyInput({ name: 'Acme' }), OPTS)).toMatchObject({ min: 0, max: 1 });
    expect(peopledatalabsCompany.estimate(companyInput({ name: 'Acme' }), OPTS).note).toContain('solo el nombre');
    expect(peopledatalabsCompany.estimate(companyInput({ domain: 'acme.com' }), OPTS).note).not.toContain('solo el nombre');
  });
});

describe('Lusha, company', () => {
  it('sends the domain, or the name, and never a reveal', () => {
    expect(buildLushaCompanyRequest(companyInput({ name: 'Acme', domain: 'acme.com' }))).toEqual({ method: 'POST', path: '/v3/companies/search-and-enrich', body: { domain: 'acme.com' } });
    expect(buildLushaCompanyRequest(companyInput({ name: 'Acme' })).body).toEqual({ name: 'Acme' });
    expect(JSON.stringify(buildLushaCompanyRequest(companyInput({ name: 'Acme', linkedinUrl: LINK })))).not.toMatch(/reveal|linkedin/i);
  });

  it('does not accept the LinkedIn page alone and says why', () => {
    const can = lushaCompany.applicable(companyInput({ linkedinUrl: LINK }), OPTS);
    expect(can.ok).toBe(false);
    expect(can.reason).toContain('Lusha no acepta la URL de LinkedIn');
    expect(lushaCompany.applicable(companyInput({ domain: 'acme.com' }), OPTS).ok).toBe(true);
  });

  it('is priced by the plan, capped for the run, and reports the real charge', async () => {
    expect(lushaCompany.estimate(companyInput({ domain: 'acme.com' }), OPTS)).toMatchObject({ accountPriced: true, unknown: true, max: ACCOUNT_PRICED_CAP });
    const row = { name: 'Acme', domain: 'acme.com', industry: 'Software', description: 'Hace cosas.', yearFounded: 2010, employeeCount: { exact: null, min: 51, max: 200 }, location: { city: 'Lima', country: 'Peru' }, socialLinks: { linkedin: LINK } };
    const run = await runProvider(lushaCompany, companyInput({ domain: 'acme.com' }), OPTS, envOf(fakeTransport(() => ({ body: { results: [row], billing: { creditsCharged: 2 } } })).transport));
    expect(run.status).toBe('found');
    expect(run.credits).toBe(2);
    expect(run.creditsEstimated).toBe(false);
    expect(run.data?.record).toMatchObject({ employees: '51 a 200', hq: 'Lima, Peru', linkedin: LINK, founded: 2010 });
    expect(run.save).toBeNull();
  });

  it('warns when the charge goes over the cap, and a miss costs nothing', async () => {
    const over = await runProvider(lushaCompany, companyInput({ domain: 'acme.com' }), OPTS, envOf(fakeTransport(() => ({ body: { results: [{ name: 'Acme' }], billing: { creditsCharged: ACCOUNT_PRICED_CAP + 3 } } })).transport));
    expect(over.data?.notes[0]).toContain('más que el tope');
    const miss = await runProvider(lushaCompany, companyInput({ name: 'Nadie' }), OPTS, envOf(fakeTransport(() => ({ body: { results: [{ error: { code: 'NOT_FOUND' } }], billing: { creditsCharged: 0 } } })).transport));
    expect(miss.status).toBe('not_found');
    expect(miss.credits).toBe(0);
  });
});

describe('the record of a company', () => {
  it('counts the fields that carry data', () => {
    expect(countFields(null)).toBe(0);
    expect(countFields({ name: 'A', domain: null, industry: '', employees: '10', hq: null, founded: 2000, linkedin: null, description: null })).toBe(3);
  });
});
