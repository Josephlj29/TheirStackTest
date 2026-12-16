// EnrichLayer, company. Parameter names come from its OpenAPI (docs/api/v2/openapi.json):
//   GET /api/v2/company/resolve           company_domain, company_name, company_location (ISO2), enrich_profile   2 credits on any 200
//   GET /api/v2/company                   url (company LinkedIn page), use_cache                                   1 credit
//   GET /api/v2/company/employees/count   url, use_cache                                                           1 credit
// With the LinkedIn page the profile is one request; with only a name or a domain the page is resolved first (2 + 1 credits).
// `use_cache=if-present` keeps the profile at its base price (`if-recent` adds a credit).

import type { ProviderRequest } from '../../batch/types';
import { redactContact, redactParams } from '../../redact';
import { publicCompanyLink, type CompanyInput } from '../companyInput';
import { exact, failureFromStatus, domainOf, isOk, joinText, numeric, rec, text, type CallResult, type Estimate } from '../lookup';
import { clip, employeeRange, type CompanyAdapter, type CompanyFound, type CompanyOptions, type CompanyRecord } from './types';

export const ENRICHLAYER_RESOLVE_CREDITS = 2;
export const ENRICHLAYER_PROFILE_CREDITS = 1;
export const ENRICHLAYER_COUNT_CREDITS = 1;

export const buildResolveRequest = (input: CompanyInput): ProviderRequest => ({
  method: 'GET',
  path: '/api/v2/company/resolve',
  query: {
    ...(input.domain ? { company_domain: input.domain } : {}),
    ...(input.name ? { company_name: input.name } : {}),
    ...(input.country ? { company_location: input.country } : {}),
    enrich_profile: 'skip',
  },
});

export const buildProfileRequest = (url: string): ProviderRequest => ({ method: 'GET', path: '/api/v2/company', query: { url, use_cache: 'if-present' } });
export const buildCountRequest = (url: string): ProviderRequest => ({ method: 'GET', path: '/api/v2/company/employees/count', query: { url, use_cache: 'if-present' } });

export function parseEnrichlayerCompany(body: unknown, url: string): CompanyRecord | null {
  const p = rec(body);
  if (Object.keys(p).length === 0) return null;
  const size = Array.isArray(p.company_size) ? p.company_size : [];
  const hq = rec(p.hq);
  const members = numeric(p.company_size_on_linkedin);
  return {
    name: text(p.name),
    domain: domainOf(p.website),
    industry: text(p.industry),
    employees: employeeRange(numeric(size[0]), numeric(size[1])) ?? (members !== null ? String(members) : null),
    hq: joinText(text(hq.city), text(hq.country)),
    founded: numeric(p.founded_year),
    linkedin: publicCompanyLink(url) ?? url,
    description: clip(text(p.description) ?? text(p.tagline)),
  };
}

const charged = (price: number) => (res: CallResult) => exact(res.status === 200 ? price : 0);

export const enrichlayerCompany: CompanyAdapter = {
  id: 'enrichlayer',
  applicable: (input) => (input.linkedinUrl || input.domain || input.name ? { ok: true } : { ok: false, reason: 'Necesita la URL de LinkedIn, el dominio o el nombre.' }),
  estimate: (input, options): Estimate => {
    const extra = options.countEmployees ? ENRICHLAYER_COUNT_CREDITS : 0;
    if (input.linkedinUrl) return { min: 0, max: ENRICHLAYER_PROFILE_CREDITS + extra, requests: 1 + (extra ? 1 : 0), note: 'El perfil cuesta 1 crédito si existe; si no, 0.' };
    return {
      min: ENRICHLAYER_RESOLVE_CREDITS,
      max: ENRICHLAYER_RESOLVE_CREDITS + ENRICHLAYER_PROFILE_CREDITS + extra,
      requests: 2 + (extra ? 1 : 0),
      note: 'Sin la URL de LinkedIn primero se busca la página de la empresa (2 créditos, aunque no la encuentre) y luego su perfil (1 crédito).',
    };
  },
  run: async (input, ctx, options: CompanyOptions) => {
    let url = input.linkedinUrl;
    if (!url) {
      const resolved = await ctx.call('Buscar la página de la empresa', buildResolveRequest(input), charged(ENRICHLAYER_RESOLVE_CREDITS));
      if (resolved.status === 404) return { outcome: 'not_found', reason: 'EnrichLayer no encontró la página de la empresa.' };
      if (!isOk(resolved)) return { outcome: 'error', failure: failureFromStatus(resolved.status, 'enrichlayer', resolved.body) };
      url = publicCompanyLink(rec(resolved.body).url) ?? '';
      if (!url) return { outcome: 'not_found', reason: 'EnrichLayer no encontró la página de la empresa con esos datos.' };
    }

    const request = buildProfileRequest(url);
    const profile = await ctx.call('Perfil de la empresa', request, charged(ENRICHLAYER_PROFILE_CREDITS));
    if (profile.status === 404) return { outcome: 'not_found', reason: 'EnrichLayer no tiene el perfil de esa empresa.' };
    if (!isOk(profile)) return { outcome: 'error', failure: failureFromStatus(profile.status, 'enrichlayer', profile.body) };
    const record = parseEnrichlayerCompany(profile.body, url);
    if (!record) return { outcome: 'not_found', reason: 'EnrichLayer respondió sin datos de la empresa.' };

    const notes: string[] = [];
    if (options.countEmployees) {
      const counted = await ctx.call('Contar empleados', buildCountRequest(url), charged(ENRICHLAYER_COUNT_CREDITS));
      const verified = isOk(counted) ? numeric(rec(counted.body).verified_employee_count) : null;
      if (verified !== null) {
        const range = record.employees;
        record.employees = String(verified);
        notes.push(`Empleados: conteo verificado por EnrichLayer${range ? `; el perfil indica ${range}` : ''}.`);
      } else {
        notes.push('No se pudo contar los empleados: se muestra lo que trae el perfil.');
      }
    }
    const found: CompanyFound = { record, notes };
    const params = request.query ?? {};
    return { outcome: 'found', data: found, save: { tipo: 'enrichlayer.empresa', cuerpo: { ...redactParams(params), _operacion: request.path }, respuesta: redactContact(profile.body) } };
  },
};
