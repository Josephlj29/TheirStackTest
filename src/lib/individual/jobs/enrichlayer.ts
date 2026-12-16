// EnrichLayer, job offers of one company. Parameter names come from its OpenAPI (docs/api/v2/openapi.json):
//   GET /api/v2/company            url, use_cache  -> the profile carries `search_id`                  1 credit
//   GET /api/v2/company/job        search_id, when (yesterday | past-week | past-month | anytime)       2 credits
//   GET /api/v2/company/resolve    company_domain, company_name, company_location, enrich_profile      2 credits
// The job list is asked by the `search_id` of the company, which only the company profile gives; so a run is the profile
// plus the list, and with only a name or a domain the company page is resolved first.

import type { ProviderRequest } from '../../batch/types';
import { publicCompanyLink } from '../companyInput';
import { buildProfileRequest, buildResolveRequest, ENRICHLAYER_PROFILE_CREDITS, ENRICHLAYER_RESOLVE_CREDITS } from '../company/enrichlayer';
import { exact, failureFromStatus, isOk, rec, safeHttpUrl, text, type CallResult, type Estimate } from '../lookup';
import { dateOnly, sinceDate, type JobPosting, type JobsAdapter, type JobsFound, type JobsOptions } from './types';

export const ENRICHLAYER_JOBS_CREDITS = 2;

/** The `when` values of the provider cover 7 and 30 days; longer periods ask for all and are cut here by the date. */
export function whenFor(days: number): 'past-week' | 'past-month' | 'anytime' {
  return days <= 7 ? 'past-week' : days <= 30 ? 'past-month' : 'anytime';
}

export const buildEnrichlayerJobsRequest = (searchId: string, options: JobsOptions): ProviderRequest => ({
  method: 'GET',
  path: '/api/v2/company/job',
  query: { search_id: searchId, when: whenFor(options.days) },
});

export function parseEnrichlayerJobs(body: unknown, options: JobsOptions, now: number): JobsFound {
  const rows = Array.isArray(rec(body).job) ? (rec(body).job as unknown[]).map(rec) : [];
  const since = sinceDate(now, options.days);
  const all = rows
    .map((row): JobPosting | null => {
      const title = text(row.job_title);
      if (!title) return null;
      return { title, location: text(row.location), postedAt: dateOnly(row.list_date), modality: null, url: safeHttpUrl(row.job_url) };
    })
    .filter((j): j is JobPosting => j !== null)
    // A posting without a date stays; one dated before the period goes.
    .filter((j) => j.postedAt === null || j.postedAt >= since);
  const jobs = all.slice(0, options.max);
  const notes = ['EnrichLayer devuelve las ofertas de la página de la empresa en LinkedIn y no filtra por país ni por cantidad: se muestran las primeras.'];
  if (all.length > jobs.length) notes.push(`Devolvió ${all.length} ofertas; se muestran ${jobs.length}.`);
  return { jobs, total: null, notes };
}

const charged = (price: number) => (res: CallResult) => exact(res.status === 200 ? price : 0);

export const enrichlayerJobs: JobsAdapter = {
  id: 'enrichlayer',
  applicable: (input, options) => {
    if (input.linkedinUrl) return { ok: true };
    if (!input.domain && !input.name) return { ok: false, reason: 'Necesita la URL de LinkedIn de la empresa.' };
    return options.resolveFirst ? { ok: true } : { ok: false, reason: 'Necesita la URL de LinkedIn de la empresa. Marca «Buscar primero la empresa» para encontrarla por nombre o dominio.' };
  },
  estimate: (input): Estimate => {
    const base = ENRICHLAYER_PROFILE_CREDITS + ENRICHLAYER_JOBS_CREDITS;
    if (input.linkedinUrl) return { min: 0, max: base, requests: 2, note: 'El perfil de la empresa cuesta 1 crédito y la lista de ofertas 2; si la empresa no existe, 0.' };
    return { min: ENRICHLAYER_RESOLVE_CREDITS, max: ENRICHLAYER_RESOLVE_CREDITS + base, requests: 3, note: 'Buscar la empresa 2 créditos (aunque no la encuentre), su perfil 1 y la lista de ofertas 2.' };
  },
  run: async (input, ctx, options) => {
    let url = input.linkedinUrl;
    if (!url) {
      const resolved = await ctx.call('Buscar la página de la empresa', buildResolveRequest(input), charged(ENRICHLAYER_RESOLVE_CREDITS));
      if (resolved.status === 404) return { outcome: 'not_found', reason: 'EnrichLayer no encontró la página de la empresa.' };
      if (!isOk(resolved)) return { outcome: 'error', failure: failureFromStatus(resolved.status, 'enrichlayer', resolved.body) };
      url = publicCompanyLink(rec(resolved.body).url) ?? '';
      if (!url) return { outcome: 'not_found', reason: 'EnrichLayer no encontró la página de la empresa con esos datos.' };
    }
    const profile = await ctx.call('Perfil de la empresa', buildProfileRequest(url), charged(ENRICHLAYER_PROFILE_CREDITS));
    if (profile.status === 404) return { outcome: 'not_found', reason: 'EnrichLayer no tiene el perfil de esa empresa.' };
    if (!isOk(profile)) return { outcome: 'error', failure: failureFromStatus(profile.status, 'enrichlayer', profile.body) };
    const searchId = text(rec(profile.body).search_id);
    if (!searchId) return { outcome: 'not_found', reason: 'EnrichLayer no devolvió el identificador de búsqueda de la empresa.' };

    const list = await ctx.call('Ofertas de la empresa', buildEnrichlayerJobsRequest(searchId, options), charged(ENRICHLAYER_JOBS_CREDITS));
    if (list.status === 404) return { outcome: 'not_found', reason: 'EnrichLayer no tiene ofertas de esa empresa.' };
    if (!isOk(list)) return { outcome: 'error', failure: failureFromStatus(list.status, 'enrichlayer', list.body) };
    const found = parseEnrichlayerJobs(list.body, options, ctx.now());
    if (found.jobs.length === 0) return { outcome: 'not_found', reason: 'EnrichLayer no tiene ofertas de esa empresa en ese período.' };
    // The test database has no type for this provider's job offers: nothing to save.
    return { outcome: 'found', data: found };
  },
};
