// People Data Labs, company: POST /__people/peopledatalabs/v5/company/enrich (the local route turns it into the documented
// GET /v5/company/enrich with `min_likelihood` fixed at 6). Inputs: `name`, `website` (bare domain), `profile`
// (`linkedin.com/company/<slug>`) and `location`. 200 is a match (1 credit, charged per match); 404 is no match, not charged.

import type { ProviderRequest } from '../../batch/types';
import { COUNTRY_ENGLISH, pdlCompanyProfile, publicCompanyLink, type CompanyInput } from '../companyInput';
import { exact, failureFromStatus, domainOf, isOk, joinText, numeric, rec, text, type CallResult, type Estimate } from '../lookup';
import { clip, type CompanyAdapter, type CompanyFound, type CompanyRecord } from './types';

export const PDL_CREDITS_PER_MATCH = 1;
/** Minimum likelihood the local route asks for; below it the provider answers 404. A name alone scores 2 to 5, so it rarely reaches it. */
export const PDL_MIN_LIKELIHOOD = 6;
const PATH = '/v5/company/enrich';

export function buildPdlCompanyRequest(input: CompanyInput): ProviderRequest {
  const body: Record<string, string> = {};
  if (input.name) body.name = input.name;
  if (input.domain) body.website = input.domain;
  if (input.linkedinUrl) body.profile = pdlCompanyProfile(input.linkedinUrl);
  if (input.country && COUNTRY_ENGLISH[input.country]) body.location = COUNTRY_ENGLISH[input.country];
  return { method: 'POST', path: PATH, body };
}

export function parsePdlCompany(body: unknown): { record: CompanyRecord; likelihood: number | null } | null {
  const r = rec(body);
  const d = rec(r.data);
  if (r.status !== 200 || Object.keys(d).length === 0) return null;
  const where = rec(d.location);
  const count = numeric(d.employee_count);
  return {
    record: {
      name: text(d.name),
      domain: domainOf(d.website),
      industry: text(d.industry),
      employees: count !== null ? String(count) : text(d.size),
      hq: text(where.name) ?? joinText(text(where.locality), text(where.country)),
      founded: numeric(d.founded),
      linkedin: publicCompanyLink(d.linkedin_url),
      description: clip(text(d.summary)),
    },
    likelihood: numeric(r.likelihood),
  };
}

const credits = (res: CallResult) => exact(res.status === 200 ? PDL_CREDITS_PER_MATCH : 0);

export const peopledatalabsCompany: CompanyAdapter = {
  id: 'peopledatalabs',
  applicable: (input) => (input.name || input.domain || input.linkedinUrl ? { ok: true } : { ok: false, reason: 'Necesita el nombre, el dominio o la URL de LinkedIn.' }),
  estimate: (input): Estimate => ({
    min: 0,
    max: PDL_CREDITS_PER_MATCH,
    requests: 1,
    note: `1 crédito por coincidencia; si no hay, 0.${input.domain || input.linkedinUrl ? '' : ' Con solo el nombre casi nunca alcanza la confianza mínima (6 de 10): agrega el dominio.'}`,
  }),
  run: async (input, ctx) => {
    const res = await ctx.call('Enriquecer la empresa', buildPdlCompanyRequest(input), credits);
    if (res.status === 404) return { outcome: 'not_found', reason: 'People Data Labs no encontró una coincidencia con la confianza mínima (6 de 10).' };
    if (!isOk(res)) return { outcome: 'error', failure: failureFromStatus(res.status, 'peopledatalabs', res.body) };
    const parsed = parsePdlCompany(res.body);
    if (!parsed) return { outcome: 'not_found', reason: 'People Data Labs respondió sin datos de la empresa.' };
    const found: CompanyFound = { record: parsed.record, notes: parsed.likelihood !== null ? [`Confianza de la coincidencia: ${parsed.likelihood} de 10.`] : [] };
    // The test database has no type for this provider's companies: nothing to save.
    return { outcome: 'found', data: found };
  },
};
