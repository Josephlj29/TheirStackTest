// Crustdata, company: POST /company/enrich. The request takes exactly one identifier type (spec: CompanyEnrichRequest):
// `professional_network_profile_urls`, `domains` or `names`, plus `fields` and `exact_match`. 2 credits per returned match;
// the exact credits of the call come back in the `X-Credits-Used` header. Field groups come from the same spec.

import type { ProviderRequest } from '../../batch/types';
import { redactContact, redactParams } from '../../redact';
import { publicCompanyLink, type CompanyInput } from '../companyInput';
import { exact, failureFromStatus, domainOf, headerNumber, isOk, joinText, numeric, rec, text, type CallResult, type Estimate } from '../lookup';
import { clip, type CompanyAdapter, type CompanyFound, type CompanyRecord } from './types';

export const CRUSTDATA_CREDITS_PER_MATCH = 2;
const PATH = '/company/enrich';
export const CRUSTDATA_COMPANY_FIELDS = ['basic_info', 'headcount', 'locations', 'taxonomy'];

/** One identifier type per request, strongest first. Names and domains are matched exactly, so a request returns one company and charges once. */
export function buildCrustdataCompanyRequest(input: CompanyInput): ProviderRequest {
  const body: Record<string, unknown> = input.linkedinUrl
    ? { professional_network_profile_urls: [input.linkedinUrl] }
    : input.domain
      ? { domains: [input.domain], exact_match: true }
      : { names: [input.name], exact_match: true };
  return { method: 'POST', path: PATH, body: { ...body, fields: CRUSTDATA_COMPANY_FIELDS } };
}

/** The matches of the first identifier, best first. */
function matchesOf(body: unknown): Record<string, unknown>[] {
  const group = rec(Array.isArray(body) ? body[0] : null);
  return Array.isArray(group.matches) ? group.matches.map(rec).filter((m) => Object.keys(rec(m.company_data)).length > 0) : [];
}

export function parseCrustdataCompany(body: unknown): { record: CompanyRecord; others: number } | null {
  const matches = matchesOf(body);
  if (matches.length === 0) return null;
  const data = rec(matches[0].company_data);
  const basic = rec(data.basic_info);
  const where = rec(data.locations);
  const taxonomy = rec(data.taxonomy);
  const total = numeric(rec(data.headcount).total);
  const industries = Array.isArray(basic.industries) ? basic.industries : Array.isArray(taxonomy.professional_network_industries) ? taxonomy.professional_network_industries : [];
  return {
    record: {
      name: text(basic.name),
      domain: text(basic.primary_domain) ?? domainOf(basic.website),
      industry: text(taxonomy.professional_network_industry) ?? text(industries[0]),
      employees: total !== null ? String(total) : text(basic.employee_count_range),
      hq: joinText(text(where.city), text(where.country)) ?? text(where.headquarters),
      founded: numeric(basic.year_founded),
      linkedin: publicCompanyLink(basic.professional_network_url),
      description: clip(text(basic.description)),
    },
    others: matches.length - 1,
  };
}

const credits = (res: CallResult) => {
  if (!isOk(res)) return exact(0);
  const header = headerNumber(res, 'X-Credits-Used');
  return header !== null ? exact(header) : { credits: matchesOf(res.body).length * CRUSTDATA_CREDITS_PER_MATCH, estimated: true };
};

export const crustdataCompany: CompanyAdapter = {
  id: 'crustdata',
  applicable: (input) => (input.linkedinUrl || input.domain || input.name ? { ok: true } : { ok: false, reason: 'Necesita la URL de LinkedIn, el dominio o el nombre.' }),
  estimate: (input): Estimate => ({
    min: 0,
    max: CRUSTDATA_CREDITS_PER_MATCH,
    requests: 1,
    note: `2 créditos por cada empresa que devuelve; si no encuentra ninguna, 0.${input.linkedinUrl || input.domain ? '' : ' Busca el nombre exacto.'}`,
  }),
  run: async (input, ctx) => {
    const request = buildCrustdataCompanyRequest(input);
    const res = await ctx.call('Enriquecer la empresa', request, credits);
    if (res.status === 404) return { outcome: 'not_found', reason: 'Crustdata no tiene una empresa con esos datos.' };
    if (!isOk(res)) return { outcome: 'error', failure: failureFromStatus(res.status, 'crustdata', res.body) };
    const parsed = parseCrustdataCompany(res.body);
    if (!parsed) return { outcome: 'not_found', reason: 'Crustdata no tiene una empresa con esos datos.' };
    const found: CompanyFound = { record: parsed.record, notes: parsed.others > 0 ? [`Crustdata devolvió ${parsed.others} ${parsed.others === 1 ? 'empresa más' : 'empresas más'}; se muestra la de mejor coincidencia.`] : [] };
    return { outcome: 'found', data: found, save: { tipo: 'crustdata.empresa', cuerpo: { ...redactParams(request.body as Record<string, unknown>), _operacion: PATH }, respuesta: redactContact(res.body) } };
  },
};
