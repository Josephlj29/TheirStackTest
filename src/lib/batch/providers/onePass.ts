import { nonnegative, obj, professionalData, publicLink, singleSummary, str, type SingleProvider } from '../profileOnePass';
import { countryFromInput, linkedinSlug } from '../normalize';
import type { Candidate, ErrorAction, Lead, LookupMethod, MethodDefinition, ProviderAdapter } from '../types';

const paths = { peopledatalabs: '/v5/person/enrich', lusha: '/v3/contacts/search' } as const;
const country = { PE: 'peru', CO: 'colombia', MX: 'mexico' } as const;
const fullLast = (l: Lead) => [l.lastName, l.secondLastName].filter(Boolean).join(' ');
const hasNameCompany = (l: Lead) => !!(l.firstName && l.lastName && l.company);
/** People Data Labs documents the profile as `linkedin.com/in/<slug>`; the link is already normalized, so only the scheme goes. */
const pdlProfile = (url: string) => url.replace(/^https:\/\/www\./, '');
const dataFor = (id: SingleProvider, l: Lead, code: LookupMethod, enabled: LookupMethod[]) => {
  // Lusha reads one identifier per search: the link alone when the link is what is looked up.
  if (id === 'lusha')
    return {
      contacts: [
        code === 'linkedin'
          ? { linkedinUrl: l.linkedinUrl }
          : code === 'email'
            ? { email: l.email }
            : { firstName: l.firstName, lastName: fullLast(l), companyName: l.company },
      ],
    };
  return Object.fromEntries(
    Object.entries({
      profile: enabled.includes('linkedin') && l.linkedinUrl ? pdlProfile(l.linkedinUrl) : null,
      email: enabled.includes('email') ? l.email : null,
      phone: enabled.includes('celular') ? l.phone : null,
      name: [l.firstName, fullLast(l)].filter(Boolean).join(' '),
      company: l.company,
      country: l.country && country[l.country],
      min_likelihood: 8,
    }).filter(([, v]) => v != null && v !== ''),
  );
};

/** `byLink`: the person was looked up by profile link, so the link (not the name or the country) says whether it is the right one. */
function candidate(id: SingleProvider, record: unknown, lead: Lead, reason?: string, byLink = false): Candidate {
  const profile = professionalData(id, record),
    s = singleSummary(id, profile);
  const loc = id === 'peopledatalabs' ? str(profile.location_country) : str(obj(profile.location).country);
  const mismatch = loc && lead.country && (countryFromInput(loc) ?? loc.toUpperCase()) !== lead.country;
  const profileUrl = publicLink(id === 'peopledatalabs' ? profile.linkedin_url : obj(profile.socialLinks).linkedin);
  return {
    name: s.name,
    profile,
    profileUrl,
    personId: null,
    companies: s.company ? [s.company] : [],
    headline: s.headline,
    country: loc,
    providerScores: null,
    reviewReason: byLink
      ? undefined
      : reason ??
      (!s.name || !lead.firstName || !lead.lastName
        ? 'No se pudo verificar el nombre completo.'
        : mismatch
          ? 'El país no coincide.'
          : !s.company && !s.currentJob && !profileUrl
            ? 'No se recibió un cargo, una empresa ni un perfil profesional verificable.'
            : undefined),
  };
}
export function lushaSearchReserve(body: unknown): number | null {
  const price = obj(obj(obj(body).pricing).api_search),
    credits = nonnegative(price.credits),
    quantity = price.perQuantity;
  return credits !== null && typeof quantity === 'number' && Number.isInteger(quantity) && quantity >= 1 ? credits : null;
}
function methods(id: SingleProvider): MethodDefinition[] {
  const codes: LookupMethod[] = id === 'lusha' ? ['linkedin', 'email', 'nombre_empresa'] : ['linkedin', 'email', 'celular', 'nombre_empresa'];
  return codes.map((code) => ({
    code,
    label: { linkedin: 'URL de LinkedIn', email: 'Email', celular: 'Celular', nombre_empresa: 'Nombre y empresa', nombre_pais: 'Nombre y país' }[code],
    batchSize: 1,
    cost: { hit: id === 'peopledatalabs' ? 1 : 0, miss: 0, profileBundled: 0 },
    applicable: (l) => (code === 'linkedin' ? !!l.linkedinUrl : code === 'email' ? !!l.email : code === 'celular' ? !!l.phone : hasNameCompany(l)),
    buildRequest: ([l], opts) => ({
      method: 'POST',
      path: paths[id],
      body: dataFor(id, l, code, opts.enabledMethods ?? codes),
    }),
    parseCandidates: (raw, [lead]) => {
      const r = obj(raw);
      const row = id === 'peopledatalabs' ? obj(r.data) : obj(Array.isArray(r.results) ? r.results[0] : null);
      if (row.error || Object.keys(row).length === 0) return [{ candidates: [] }];
      if (code === 'linkedin') {
        const c = candidate(id, row, lead, undefined, true);
        // PDL matched by the link when it answers 200 with a likelihood of 8 or more; Lusha has no score, so its card must carry the same link.
        c.urlMatched = id === 'peopledatalabs' ? r.status === 200 && typeof r.likelihood === 'number' && r.likelihood >= 8 : linkedinSlug(c.profileUrl) !== null && linkedinSlug(c.profileUrl) === linkedinSlug(lead.linkedinUrl);
        return [{ candidates: [c] }];
      }
      const confirmed =
        id !== 'peopledatalabs' ||
        (Array.isArray(r.matched) &&
          r.matched.includes(code === 'celular' ? 'phone' : code === 'email' ? 'email' : 'company'));
      return [
        {
          candidates: [candidate(id, row, lead, confirmed ? undefined : 'El proveedor no confirmó el identificador usado.')],
        },
      ];
    },
  }));
}
function validate(id: SingleProvider, raw: unknown): ErrorAction | null {
  const r = obj(raw);
  if (id === 'peopledatalabs')
    return r.status === 200 &&
      typeof r.likelihood === 'number' &&
      r.likelihood >= 8 &&
      r.likelihood <= 10 &&
      Object.keys(obj(r.data)).length > 0
      ? null
      : 'error';
  if (['OUT_OF_CREDITS', 'PARTIAL_OUT_OF_CREDITS'].includes(String(r.status))) return 'stop_credits';
  const rows = r.results;
  if (!Array.isArray(rows) || rows.length !== 1 || nonnegative(obj(r.billing).creditsCharged) === null) return 'error';
  const row = obj(rows[0]),
    err = obj(row.error);
  if (row.error) return err.code === 'NOT_FOUND' ? null : 'error';
  return str(row.firstName) || str(row.lastName) || str(row.fullName) ? null : 'error';
}
const adapter = (id: SingleProvider): ProviderAdapter => ({
  id,
  name: id === 'lusha' ? 'Lusha' : 'People Data Labs',
  proxyPrefix: '/__people/' + id,
  methods: methods(id),
  bundledOnly: true,
  profileBatchSize: 1,
  profileCost: 0,
  buildProfileRequest: () => ({ method: 'POST', path: paths[id], body: {} }),
  parseProfiles: () => [],
  costHeader: null,
  balanceRequest: null,
  readBalance: () => null,
  ...(id === 'lusha'
    ? {
        accountQuote: { request: { method: 'GET' as const, path: '/v3/account/usage' }, credits: lushaSearchReserve },
        billedCredits: (raw: unknown) => nonnegative(obj(obj(raw).billing).creditsCharged),
      }
    : {}),
  validateResponse: (r) => validate(id, r),
  classifyError: (status) =>
    status === 404 && id === 'peopledatalabs'
      ? 'miss'
      : status === 401 || status === 403
        ? 'stop_key'
        : status === 402
          ? 'stop_credits'
          : 'error',
  profileOperationPath: paths[id],
  profileSaveType: `${id}.persona`,
});
export const peopledatalabsAdapter = adapter('peopledatalabs');
export const lushaAdapter = adapter('lusha');
