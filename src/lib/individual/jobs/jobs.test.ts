import { describe, expect, it } from 'vitest';
import { runProvider, type ProviderRun } from '../lookup';
import { jobKey, locationBuckets, mergeJobs } from '../lookupResults';
import { NOW, companyInput, envOf, fakeTransport } from '../testTransport';
import { buildCrustdataJobsRequest, crustdataJobs } from './crustdata';
import { buildEnrichlayerJobsRequest, enrichlayerJobs, whenFor } from './enrichlayer';
import { JOBS_ADAPTERS, JOBS_UNSUPPORTED } from './index';
import { buildTheirstackJobsRequest, theirstackJobs, theirstackLimit } from './theirstack';
import { DEFAULT_JOBS_OPTIONS, JOB_DAYS, JOB_MAX, THEIRSTACK_MAX_LIMIT, dateOnly, sinceDate, type JobsFound, type JobsOptions } from './types';

const OPTS = DEFAULT_JOBS_OPTIONS;
const LINK = 'https://www.linkedin.com/company/acme';
const opts = (partial: Partial<JobsOptions>): JobsOptions => ({ ...OPTS, ...partial });

describe('the choices of the job screen', () => {
  it('offers the periods and quantities of the brief, never above the free plan', () => {
    expect(JOB_DAYS).toEqual([7, 15, 30, 60, 90]);
    expect(JOB_MAX).toEqual([5, 10, 25]);
    expect(Math.max(...JOB_MAX)).toBeLessThanOrEqual(THEIRSTACK_MAX_LIMIT);
    expect(JOBS_ADAPTERS.map((a) => a.id)).toEqual(['theirstack', 'crustdata', 'enrichlayer']);
    expect(JOBS_UNSUPPORTED.map((u) => u.id)).toEqual(['peopledatalabs', 'lusha']);
    expect(JOBS_UNSUPPORTED.every((u) => u.reason === 'No ofrece ofertas de empleo.')).toBe(true);
  });

  it('computes the start of the period', () => {
    expect(sinceDate(NOW, 30)).toBe('2026-11-14');
    expect(dateOnly('2026-12-01T09:00:00Z')).toBe('2026-12-01');
    expect(dateOnly('ayer')).toBeNull();
  });
});

describe('TheirStack, job offers', () => {
  it('builds the request from the company, the period, the limit and the country', () => {
    const req = buildTheirstackJobsRequest(companyInput({ name: 'Acme', domain: 'acme.com', linkedinUrl: LINK, country: 'PE' }), opts({ days: 15, max: 10 }));
    expect(req).toMatchObject({ method: 'POST', path: '/v1/jobs/search' });
    expect(req.body).toEqual({ limit: 10, order_by: [{ desc: true, field: 'date_posted' }], posted_at_max_age_days: 15, company_domain_or: ['acme.com'], job_country_code_or: ['PE'] });
    expect((buildTheirstackJobsRequest(companyInput({ name: 'Acme', linkedinUrl: LINK }), OPTS).body as Record<string, unknown>).company_linkedin_url_or).toEqual([LINK]);
    expect((buildTheirstackJobsRequest(companyInput({ name: 'Acme' }), OPTS).body as Record<string, unknown>).company_name_case_insensitive_or).toEqual(['Acme']);
    expect(buildTheirstackJobsRequest(companyInput({ name: 'Acme' }), OPTS).body).not.toHaveProperty('job_country_code_or');
  });

  it('never asks for more than 25 jobs, whatever is passed', () => {
    for (const max of [1, 5, 25, 26, 100, 5000, 0, -3, 7.9]) {
      const limit = (buildTheirstackJobsRequest(companyInput({ domain: 'acme.com' }), opts({ max })).body as { limit: number }).limit;
      expect(limit).toBeLessThanOrEqual(25);
      expect(limit).toBeGreaterThanOrEqual(1);
    }
    expect(theirstackLimit(100)).toBe(25);
    expect(theirstackJobs.estimate(companyInput({ domain: 'a.com' }), opts({ max: 100 }))).toMatchObject({ min: 0, max: 25 });
  });

  it('reads the offers and charges what the header says; the link is the posting', async () => {
    const data = [
      { job_title: 'Analista', date_posted: '2026-12-10', short_location: 'Lima', remote: true, final_url: 'https://acme.com/job/1' },
      { job_title: 'Gerente', date_posted: '2026-12-09T10:00:00', location: 'Cusco, Perú', hybrid: true, url: 'javascript:alert(1)', source_url: 'https://board.example/2' },
      { job_title: '', date_posted: '2026-12-08' },
    ];
    const { transport } = fakeTransport(() => ({ body: { metadata: { total_results: 14 }, data }, headers: { 'X-Credits-Charged': '2' } }));
    const run = await runProvider(theirstackJobs, companyInput({ domain: 'acme.com' }), OPTS, envOf(transport));
    expect(run.status).toBe('found');
    expect(run.data?.jobs).toEqual([
      { title: 'Analista', location: 'Lima', postedAt: '2026-12-10', modality: 'Remoto', url: 'https://acme.com/job/1' },
      { title: 'Gerente', location: 'Cusco, Perú', postedAt: '2026-12-09', modality: 'Híbrido', url: 'https://board.example/2' },
    ]);
    expect(run.data?.total).toBe(14);
    expect(run.credits).toBe(2);
    expect(run.save).toMatchObject({ tipo: 'jobs' });
  });

  it('is a miss without a charge when there are none', async () => {
    const run = await runProvider(theirstackJobs, companyInput({ domain: 'acme.com' }), OPTS, envOf(fakeTransport(() => ({ body: { data: [] } })).transport));
    expect(run.status).toBe('not_found');
    expect(run.credits).toBe(0);
    expect(run.save).toBeNull();
    expect(theirstackJobs.applicable(companyInput(), OPTS).ok).toBe(false);
  });
});

describe('Crustdata, job offers', () => {
  it('filters by the domain (or the name), the date and the country, newest first', () => {
    const req = buildCrustdataJobsRequest(companyInput({ name: 'Acme', domain: 'acme.com', country: 'PE' }), opts({ days: 30, max: 5 }), NOW);
    expect(req).toMatchObject({ method: 'POST', path: '/job/search' });
    expect(req.body).toMatchObject({
      filters: {
        op: 'and',
        conditions: [
          { field: 'company.basic_info.primary_domain', type: '=', value: 'acme.com' },
          { field: 'metadata.date_added', type: '=>', value: '2026-11-14' },
          { field: 'location.country', type: '=', value: 'Peru' },
        ],
      },
      sorts: [{ field: 'metadata.date_added', order: 'desc' }],
      limit: 5,
    });
    const byName = buildCrustdataJobsRequest(companyInput({ name: 'Acme' }), OPTS, NOW).body as { filters: { conditions: unknown[] } };
    expect(byName.filters.conditions[0]).toEqual({ field: 'company.basic_info.name', type: '[.]', value: 'Acme' });
    expect(byName.filters.conditions).toHaveLength(2);
  });

  it('cannot filter by the LinkedIn page alone and says so; its price is not known before running', () => {
    const can = crustdataJobs.applicable(companyInput({ linkedinUrl: LINK }), OPTS);
    expect(can.ok).toBe(false);
    expect(can.reason).toContain('dominio o nombre');
    expect(crustdataJobs.applicable(companyInput({ name: 'x' }), OPTS).ok).toBe(true);
    expect(crustdataJobs.estimate(companyInput({ name: 'x' }), OPTS)).toMatchObject({ unknown: true, note: expect.stringContaining('se informa al terminar') });
  });

  it('reads the offers and reports the credits of the header', async () => {
    const body = {
      job_listings: [
        { job_details: { title: 'Data Engineer', url: 'https://www.linkedin.com/jobs/view/1', workplace_type: 'Remote' }, location: { raw: 'Lima, Peru' }, metadata: { date_added: '2026-12-10T20:23:42' } },
        { job_details: { title: 'Contador', url: 'ftp://x/y', workplace_type: '' }, location: { city: 'Arequipa', country: 'Peru' }, metadata: { date_added: '2026-12-01T00:00:00' } },
      ],
      total_count: 40,
    };
    const run = await runProvider(crustdataJobs, companyInput({ domain: 'acme.com' }), OPTS, envOf(fakeTransport(() => ({ body, headers: { 'X-Credits-Used': '0.06' } })).transport));
    expect(run.status).toBe('found');
    expect(run.data?.jobs).toEqual([
      { title: 'Data Engineer', location: 'Lima, Peru', postedAt: '2026-12-10', modality: 'Remoto', url: 'https://www.linkedin.com/jobs/view/1' },
      { title: 'Contador', location: 'Arequipa, Peru', postedAt: '2026-12-01', modality: null, url: null },
    ]);
    expect(run.credits).toBe(0.06);
    expect(run.creditsEstimated).toBe(false);
    expect(run.save).toBeNull();
  });
});

describe('EnrichLayer, job offers', () => {
  const profile = { name: 'Acme', search_id: 'abc123' };
  const list = (dates: string[]) => ({ job: dates.map((d, i) => ({ company: 'Acme', job_title: `Cargo ${i}`, job_url: `https://www.linkedin.com/jobs/view/${i}`, list_date: d, location: 'Lima, Perú' })) });

  it('maps the period to the values the provider accepts', () => {
    expect(whenFor(7)).toBe('past-week');
    expect(whenFor(15)).toBe('past-month');
    expect(whenFor(30)).toBe('past-month');
    expect(whenFor(60)).toBe('anytime');
    expect(whenFor(90)).toBe('anytime');
    expect(buildEnrichlayerJobsRequest('abc', opts({ days: 7 }))).toEqual({ method: 'GET', path: '/api/v2/company/job', query: { search_id: 'abc', when: 'past-week' } });
  });

  it('needs the LinkedIn page, unless the tester asks to find the company first', () => {
    expect(enrichlayerJobs.applicable(companyInput({ linkedinUrl: LINK }), OPTS).ok).toBe(true);
    const blocked = enrichlayerJobs.applicable(companyInput({ name: 'Acme' }), OPTS);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toContain('Buscar primero la empresa');
    expect(enrichlayerJobs.applicable(companyInput({ name: 'Acme' }), opts({ resolveFirst: true })).ok).toBe(true);
    expect(enrichlayerJobs.applicable(companyInput(), opts({ resolveFirst: true })).ok).toBe(false);
    expect(enrichlayerJobs.estimate(companyInput({ linkedinUrl: LINK }), OPTS)).toMatchObject({ min: 0, max: 3 });
    expect(enrichlayerJobs.estimate(companyInput({ name: 'Acme' }), opts({ resolveFirst: true }))).toMatchObject({ min: 2, max: 5 });
  });

  it('gets the search id from the profile, then the offers: 1 + 2 credits', async () => {
    const { transport, calls } = fakeTransport((_id, req) => (req.path === '/api/v2/company' ? { body: profile } : { body: list(['2026-12-10', '2026-12-08']) }));
    const run = await runProvider(enrichlayerJobs, companyInput({ linkedinUrl: LINK }), opts({ days: 7 }), envOf(transport));
    expect(calls.map((c) => c.request.path)).toEqual(['/api/v2/company', '/api/v2/company/job']);
    expect(calls[1].request.query).toEqual({ search_id: 'abc123', when: 'past-week' });
    expect(run.status).toBe('found');
    expect(run.credits).toBe(3);
    expect(run.data?.jobs).toHaveLength(2);
    expect(run.data?.jobs[0]).toEqual({ title: 'Cargo 0', location: 'Lima, Perú', postedAt: '2026-12-10', modality: null, url: 'https://www.linkedin.com/jobs/view/0' });
    expect(run.save).toBeNull();
  });

  it('resolves the company first when asked: 2 + 1 + 2 credits', async () => {
    const { transport, calls } = fakeTransport((_id, req) => (req.path.endsWith('/resolve') ? { body: { url: LINK } } : req.path === '/api/v2/company' ? { body: profile } : { body: list(['2026-12-10']) }));
    const run = await runProvider(enrichlayerJobs, companyInput({ domain: 'acme.com' }), opts({ resolveFirst: true }), envOf(transport));
    expect(calls.map((c) => c.request.path)).toEqual(['/api/v2/company/resolve', '/api/v2/company', '/api/v2/company/job']);
    expect(run.credits).toBe(5);
  });

  it('cuts what is older than the period and what is over the maximum', async () => {
    const dates = Array.from({ length: 30 }, (_, i) => `2026-12-${String(1 + (i % 13)).padStart(2, '0')}`).concat(['2026-01-01']);
    const { transport } = fakeTransport((_id, req) => (req.path === '/api/v2/company' ? { body: profile } : { body: list(dates) }));
    const run = await runProvider(enrichlayerJobs, companyInput({ linkedinUrl: LINK }), opts({ days: 30, max: 5 }), envOf(transport));
    expect(run.data?.jobs).toHaveLength(5);
    expect(run.data?.jobs.every((j) => (j.postedAt ?? '') >= '2026-11-14')).toBe(true);
    expect(run.data?.notes.join(' ')).toContain('Devolvió 30 ofertas; se muestran 5');
  });

  it('is a miss when the company has no profile or no search id, and keeps the 1 credit when the list is empty', async () => {
    const none = await runProvider(enrichlayerJobs, companyInput({ linkedinUrl: LINK }), OPTS, envOf(fakeTransport(() => ({ status: 404, body: {} })).transport));
    expect(none.status).toBe('not_found');
    expect(none.credits).toBe(0);

    const noId = await runProvider(enrichlayerJobs, companyInput({ linkedinUrl: LINK }), OPTS, envOf(fakeTransport(() => ({ body: { name: 'Acme' } })).transport));
    expect(noId.status).toBe('not_found');
    expect(noId.calls).toHaveLength(1);

    const empty = await runProvider(enrichlayerJobs, companyInput({ linkedinUrl: LINK }), OPTS, envOf(fakeTransport((_id, req) => (req.path === '/api/v2/company' ? { body: profile } : { body: { job: [] } })).transport));
    expect(empty.status).toBe('not_found');
    expect(empty.credits).toBe(3);
  });
});

describe('the offers of every provider together', () => {
  const run = (providerId: ProviderRun<JobsFound>['providerId'], jobs: JobsFound['jobs']): ProviderRun<JobsFound> => ({
    providerId,
    status: 'found',
    data: { jobs, total: null, notes: [] },
    reason: null,
    failure: null,
    calls: [],
    credits: 0,
    creditsEstimated: false,
    ms: 1,
    save: null,
  });
  const job = (title: string, location: string | null) => ({ title, location, postedAt: null, modality: null, url: null });

  it('treats the same title and place as one offer, ignoring case, accents and punctuation', () => {
    expect(jobKey(job('Analista de Datos', 'Lima, Perú'))).toBe(jobKey(job('analista de datos!', 'LIMA PERU')));
    expect(jobKey(job('Analista', 'Lima'))).not.toBe(jobKey(job('Analista', 'Cusco')));
  });

  it('marks an offer another provider also has, and keeps every row', () => {
    const rows = mergeJobs([run('theirstack', [job('Analista de datos', 'Lima, Perú'), job('Contador', 'Cusco')]), run('crustdata', [job('ANALISTA DE DATOS', 'lima, peru')]), run('enrichlayer', [job('Gerente', 'Lima, Perú')])]);
    expect(rows).toHaveLength(4);
    expect(rows[0].alsoIn).toEqual(['crustdata']);
    expect(rows[1].alsoIn).toEqual([]);
    expect(rows[2].alsoIn).toEqual(['theirstack']);
    expect(rows[3].alsoIn).toEqual([]);
  });

  it('ranks the five places with the most offers across providers', () => {
    const places = ['Lima', 'Lima', 'Lima', 'Cusco', 'Cusco', 'Arequipa', 'Piura', 'Tacna', 'Ica'];
    const rows = mergeJobs([run('theirstack', places.slice(0, 5).map((p, i) => job(`T${i}`, p))), run('crustdata', places.slice(5).map((p, i) => job(`C${i}`, p)))]);
    const buckets = locationBuckets(rows);
    expect(buckets).toHaveLength(5);
    expect(buckets.slice(0, 2).map((b) => [b.label, b.count])).toEqual([
      ['Lima', 3],
      ['Cusco', 2],
    ]);
    expect(locationBuckets(mergeJobs([run('theirstack', [job('A', null)])]))[0].label).toBe('Sin ubicación');
  });
});
