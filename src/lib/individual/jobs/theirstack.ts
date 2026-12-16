// TheirStack, job offers of one company: POST /v1/jobs/search. Filter names come from its OpenAPI (/v1/jobs/search):
// `company_domain_or`, `company_linkedin_url_or`, `company_name_case_insensitive_or`, `posted_at_max_age_days`,
// `job_country_code_or`, `limit`, `order_by`. 1 credit per job returned, so the most a run costs is its `limit`; the search
// needs one of the documented anchors, and `posted_at_max_age_days` is always sent.

import type { ProviderRequest } from '../../batch/types';
import type { CompanyInput } from '../companyInput';
import { estimated, exact, failureFromStatus, headerNumber, isOk, numeric, rec, safeHttpUrl, text, type CallResult, type Estimate } from '../lookup';
import { THEIRSTACK_MAX_LIMIT, dateOnly, type JobPosting, type JobsAdapter, type JobsFound, type JobsOptions } from './types';

const PATH = '/v1/jobs/search';

/** The `limit` of a request: what the tester chose, never above what the free plan allows. */
export const theirstackLimit = (max: number): number => Math.min(THEIRSTACK_MAX_LIMIT, Math.max(1, Math.floor(max)));

export function buildTheirstackJobsRequest(input: CompanyInput, options: JobsOptions): ProviderRequest {
  const body: Record<string, unknown> = {
    limit: theirstackLimit(options.max),
    order_by: [{ desc: true, field: 'date_posted' }],
    posted_at_max_age_days: options.days,
  };
  if (input.domain) body.company_domain_or = [input.domain];
  else if (input.linkedinUrl) body.company_linkedin_url_or = [input.linkedinUrl];
  else body.company_name_case_insensitive_or = [input.name];
  if (input.country) body.job_country_code_or = [input.country];
  return { method: 'POST', path: PATH, body };
}

export function parseTheirstackJobs(body: unknown): JobsFound {
  const b = rec(body);
  const rows = Array.isArray(b.data) ? b.data.map(rec) : [];
  const jobs: JobPosting[] = rows
    .map((row): JobPosting | null => {
      const title = text(row.job_title);
      if (!title) return null;
      return {
        title,
        location: text(row.short_location) ?? text(row.location) ?? text(row.long_location) ?? text(row.country),
        postedAt: dateOnly(row.date_posted),
        modality: row.remote === true ? 'Remoto' : row.hybrid === true ? 'Híbrido' : null,
        url: safeHttpUrl(row.final_url) ?? safeHttpUrl(row.url) ?? safeHttpUrl(row.source_url),
      };
    })
    .filter((j): j is JobPosting => j !== null);
  return { jobs, total: numeric(rec(b.metadata).total_results), notes: [] };
}

const credits = (res: CallResult) => {
  if (!isOk(res)) return exact(0);
  const header = headerNumber(res, 'X-Credits-Charged');
  if (header !== null) return exact(header);
  return estimated(Array.isArray(rec(res.body).data) ? (rec(res.body).data as unknown[]).length : 0);
};

export const theirstackJobs: JobsAdapter = {
  id: 'theirstack',
  applicable: (input) => (input.domain || input.linkedinUrl || input.name ? { ok: true } : { ok: false, reason: 'Necesita el dominio, la URL de LinkedIn o el nombre de la empresa.' }),
  estimate: (_input, options): Estimate => {
    const limit = theirstackLimit(options.max);
    return { min: 0, max: limit, requests: 1, note: `1 crédito por oferta que devuelve, hasta ${limit}.` };
  },
  run: async (input, ctx, options) => {
    const request = buildTheirstackJobsRequest(input, options);
    const res = await ctx.call('Buscar ofertas', request, credits);
    if (!isOk(res)) return { outcome: 'error', failure: failureFromStatus(res.status, 'theirstack', res.body) };
    const found = parseTheirstackJobs(res.body);
    if (found.jobs.length === 0) return { outcome: 'not_found', reason: 'TheirStack no tiene ofertas de esa empresa en ese período.' };
    return { outcome: 'found', data: found, save: { tipo: 'jobs', cuerpo: request.body as Record<string, unknown>, respuesta: res.body } };
  },
};
