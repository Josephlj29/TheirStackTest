// Lusha, company: POST /__people/lusha/v3/companies/search-and-enrich (the local route forwards one `companies` item with a
// `domain` or a `name` and never a `reveal`, so no premium field is ever requested). The LinkedIn page is not an accepted
// company input. Charged per successful result; the price depends on the plan, so the real charge is read from
// `billing.creditsCharged`.

import type { ProviderRequest } from '../../batch/types';
import { publicCompanyLink, type CompanyInput } from '../companyInput';
import { ACCOUNT_PRICED_CAP } from '../planner';
import { estimated, exact, failureFromStatus, domainOf, isOk, joinText, numeric, rec, text, type CallResult, type Estimate } from '../lookup';
import { clip, employeeRange, type CompanyAdapter, type CompanyFound, type CompanyRecord } from './types';

const PATH = '/v3/companies/search-and-enrich';

export function buildLushaCompanyRequest(input: CompanyInput): ProviderRequest {
  return { method: 'POST', path: PATH, body: input.domain ? { domain: input.domain } : { name: input.name } };
}

export function parseLushaCompany(body: unknown): CompanyRecord | null {
  const results = rec(body).results;
  const row = rec(Array.isArray(results) ? results[0] : null);
  if (Object.keys(row).length === 0 || row.error) return null;
  const count = rec(row.employeeCount);
  const where = rec(row.location);
  const exactCount = numeric(count.exact);
  return {
    name: text(row.name),
    domain: domainOf(row.domain),
    industry: text(row.industry),
    employees: exactCount !== null ? String(exactCount) : employeeRange(numeric(count.min), numeric(count.max)),
    hq: joinText(text(where.city), text(where.country)),
    founded: numeric(row.yearFounded),
    linkedin: publicCompanyLink(rec(row.socialLinks).linkedin),
    description: clip(text(row.description)),
  };
}

/** The real charge when the answer reports it; the fixed cap of the run otherwise. */
export const lushaCharge = (res: CallResult) => {
  if (!isOk(res)) return exact(0);
  const charged = numeric(rec(rec(res.body).billing).creditsCharged);
  return charged !== null ? exact(charged) : estimated(ACCOUNT_PRICED_CAP);
};

export const lushaCompany: CompanyAdapter = {
  id: 'lusha',
  applicable: (input) => (input.domain || input.name ? { ok: true } : { ok: false, reason: 'Necesita el dominio o el nombre; Lusha no acepta la URL de LinkedIn de una empresa.' }),
  estimate: (): Estimate => ({ min: 0, max: ACCOUNT_PRICED_CAP, unknown: true, accountPriced: true, requests: 1, note: 'Según tu plan: se cobra solo si encuentra la empresa y se muestra lo que cobró. Tope de la prueba: ' + ACCOUNT_PRICED_CAP + ' créditos.' }),
  run: async (input, ctx) => {
    const res = await ctx.call('Buscar y enriquecer la empresa', buildLushaCompanyRequest(input), lushaCharge);
    if (res.status === 404) return { outcome: 'not_found', reason: 'Lusha no encontró la empresa.' };
    if (!isOk(res)) return { outcome: 'error', failure: failureFromStatus(res.status, 'lusha', res.body) };
    const record = parseLushaCompany(res.body);
    if (!record) return { outcome: 'not_found', reason: 'Lusha no encontró la empresa con esos datos.' };
    const charged = numeric(rec(rec(res.body).billing).creditsCharged);
    const notes = charged !== null && charged > ACCOUNT_PRICED_CAP ? [`Lusha cobró ${charged} créditos, más que el tope previsto de ${ACCOUNT_PRICED_CAP}. Revisa la tarifa de tu plan.`] : [];
    const found: CompanyFound = { record, notes };
    // The test database has no type for this provider's companies: nothing to save.
    return { outcome: 'found', data: found };
  },
};
