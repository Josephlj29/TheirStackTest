// TheirStack, company: POST /v1/companies/search with `limit` 1 and one company filter. 3 credits per company returned.
// Filter names (`company_domain_or`, `company_linkedin_url_or`, `company_name_case_insensitive_or`, `company_country_code_or`)
// come from the OpenAPI document of TheirStack (/v1/companies/search).

import type { ProviderRequest } from '../../batch/types';
import type { CompanyInput } from '../companyInput';
import { exact, estimated, failureFromStatus, headerNumber, isOk, joinText, numeric, rec, text, type Estimate, type CallResult } from '../lookup';
import { clip, employeeRange, type CompanyAdapter, type CompanyFound, type CompanyRecord } from './types';

export const THEIRSTACK_CREDITS_PER_COMPANY = 3;
const PATH = '/v1/companies/search';

/** The identifier the search uses, strongest first: the domain, then the LinkedIn page, then the name (narrowed by the country). */
export function buildTheirstackCompanyRequest(input: CompanyInput): ProviderRequest {
  const body: Record<string, unknown> = { limit: 1 };
  if (input.domain) body.company_domain_or = [input.domain];
  else if (input.linkedinUrl) body.company_linkedin_url_or = [input.linkedinUrl];
  else {
    body.company_name_case_insensitive_or = [input.name];
    if (input.country) body.company_country_code_or = [input.country];
  }
  return { method: 'POST', path: PATH, body };
}

export function parseTheirstackCompany(body: unknown): CompanyRecord | null {
  const row = rec(Array.isArray(rec(body).data) ? (rec(body).data as unknown[])[0] : null);
  if (Object.keys(row).length === 0) return null;
  const range = text(row.employee_count_range);
  const count = numeric(row.employee_count);
  return {
    name: text(row.name),
    domain: text(row.domain),
    industry: text(row.industry),
    employees: count !== null ? String(count) : range ?? employeeRange(numeric(row.min_employee_count), numeric(row.max_employee_count)),
    hq: joinText(text(row.city), text(row.country) ?? text(row.country_code)),
    founded: numeric(row.founded_year),
    linkedin: text(row.linkedin_url),
    description: clip(text(row.long_description) ?? text(row.seo_description)),
  };
}

const credits = (res: CallResult) => {
  if (!isOk(res)) return exact(0);
  const header = headerNumber(res, 'X-Credits-Charged');
  if (header !== null) return exact(header);
  const rows = Array.isArray(rec(res.body).data) ? (rec(res.body).data as unknown[]).length : 0;
  return estimated(rows * THEIRSTACK_CREDITS_PER_COMPANY);
};

export const theirstackCompany: CompanyAdapter = {
  id: 'theirstack',
  applicable: (input) => (input.domain || input.linkedinUrl || input.name ? { ok: true } : { ok: false, reason: 'Necesita el dominio, la URL de LinkedIn o el nombre.' }),
  estimate: (): Estimate => ({ min: 0, max: THEIRSTACK_CREDITS_PER_COMPANY, requests: 1, note: '3 créditos si encuentra la empresa; si no, 0.' }),
  run: async (input, ctx) => {
    const request = buildTheirstackCompanyRequest(input);
    const res = await ctx.call('Buscar la empresa', request, credits);
    if (!isOk(res)) return { outcome: 'error', failure: failureFromStatus(res.status, 'theirstack', res.body) };
    const record = parseTheirstackCompany(res.body);
    if (!record) return { outcome: 'not_found', reason: 'TheirStack no tiene una empresa con esos datos.' };
    const found: CompanyFound = { record, notes: [] };
    return { outcome: 'found', data: found, save: { tipo: 'companies', cuerpo: request.body as Record<string, unknown>, respuesta: res.body } };
  },
};
