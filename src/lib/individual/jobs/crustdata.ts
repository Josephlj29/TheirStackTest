// Crustdata, job offers of one company: POST /job/search. The body follows the spec (JobSearchRequest): `filters` (an `and`
// group of conditions), `fields`, `sorts` and `limit`. The company is filtered by `company.basic_info.primary_domain` or by
// `company.basic_info.name` (the spec has no LinkedIn URL filter), the date by `metadata.date_added`. The price is not
// published: the exact credits come back in the `X-Credits-Used` header.

import type { ProviderRequest } from '../../batch/types';
import { COUNTRY_ENGLISH, type CompanyInput } from '../companyInput';
import { exact, failureFromStatus, headerNumber, isOk, joinText, numeric, rec, safeHttpUrl, text, type CallResult, type Estimate } from '../lookup';
import { dateOnly, sinceDate, type JobPosting, type JobsAdapter, type JobsFound, type JobsOptions } from './types';

const PATH = '/job/search';
export const CRUSTDATA_JOB_FIELDS = ['job_details.title', 'job_details.url', 'job_details.workplace_type', 'metadata.date_added', 'location.raw', 'location.city', 'location.country', 'company.basic_info.name'];

export function buildCrustdataJobsRequest(input: CompanyInput, options: JobsOptions, now: number): ProviderRequest {
  const conditions: Record<string, unknown>[] = [
    input.domain ? { field: 'company.basic_info.primary_domain', type: '=', value: input.domain } : { field: 'company.basic_info.name', type: '[.]', value: input.name },
    { field: 'metadata.date_added', type: '=>', value: sinceDate(now, options.days) },
  ];
  if (input.country && COUNTRY_ENGLISH[input.country]) conditions.push({ field: 'location.country', type: '=', value: COUNTRY_ENGLISH[input.country] });
  return {
    method: 'POST',
    path: PATH,
    body: {
      filters: { op: 'and', conditions },
      fields: CRUSTDATA_JOB_FIELDS,
      sorts: [{ field: 'metadata.date_added', order: 'desc' }],
      limit: Math.max(1, Math.floor(options.max)),
    },
  };
}

const MODALITY: Record<string, string> = { remote: 'Remoto', hybrid: 'Híbrido', 'on-site': 'Presencial', onsite: 'Presencial', 'on site': 'Presencial' };

export function parseCrustdataJobs(body: unknown): JobsFound {
  const b = rec(body);
  const rows = Array.isArray(b.job_listings) ? b.job_listings.map(rec) : [];
  const jobs = rows
    .map((row): JobPosting | null => {
      const details = rec(row.job_details);
      const title = text(details.title);
      if (!title) return null;
      const where = rec(row.location);
      const workplace = text(details.workplace_type);
      return {
        title,
        location: text(where.raw) ?? joinText(text(where.city), text(where.country)),
        postedAt: dateOnly(rec(row.metadata).date_added),
        modality: workplace ? (MODALITY[workplace.toLowerCase()] ?? workplace) : null,
        url: safeHttpUrl(details.url),
      };
    })
    .filter((j): j is JobPosting => j !== null);
  return { jobs, total: numeric(b.total_count), notes: [] };
}

const credits = (res: CallResult) => (isOk(res) ? { credits: headerNumber(res, 'X-Credits-Used') ?? 0, estimated: headerNumber(res, 'X-Credits-Used') === null } : exact(0));

export const crustdataJobs: JobsAdapter = {
  id: 'crustdata',
  applicable: (input) =>
    input.domain || input.name ? { ok: true } : input.linkedinUrl ? { ok: false, reason: 'Crustdata filtra las ofertas por dominio o nombre; la URL de LinkedIn sola no sirve.' } : { ok: false, reason: 'Necesita el dominio o el nombre de la empresa.' },
  estimate: (): Estimate => ({ min: 0, max: 0, unknown: true, requests: 1, note: 'Crustdata no publica el precio de esta consulta: se informa al terminar.' }),
  run: async (input, ctx, options) => {
    const res = await ctx.call('Buscar ofertas', buildCrustdataJobsRequest(input, options, ctx.now()), credits);
    if (res.status === 404) return { outcome: 'not_found', reason: 'Crustdata no tiene ofertas de esa empresa en ese período.' };
    if (!isOk(res)) return { outcome: 'error', failure: failureFromStatus(res.status, 'crustdata', res.body) };
    const found = parseCrustdataJobs(res.body);
    if (found.jobs.length === 0) return { outcome: 'not_found', reason: 'Crustdata no tiene ofertas de esa empresa en ese período.' };
    // The test database has no type for this provider's job offers: nothing to save.
    return { outcome: 'found', data: found };
  },
};
