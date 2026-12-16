// EnrichLayer adapter. Shapes and prices come from its OpenAPI (GET /api/v2/...); see the README for the table.
//
// No-charge-on-miss options: phone lookups are free when nothing is found; the email lookup is always sent with
// `lookup_depth=superficial` (the default `deep` charges even without a match); the name + company lookup is sent
// with `similarity_checks=skip` (as the spec says, to avoid charges on null results), so the similarity is
// computed here instead.

import { linkedinSlug } from '../normalize';
import { profileIdentity } from '../profile';
import type { Candidate, ErrorAction, Lead, MethodDefinition, ParsedLookup, ProviderAdapter, ProviderRequest } from '../types';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function candidate(url: string | null, profile: unknown, scores: Candidate['providerScores'] = null): Candidate {
  const id = profile ? profileIdentity('enrichlayer', profile) : { name: null, country: null, companies: [], headline: null };
  return {
    profileUrl: url,
    personId: null,
    name: id.name,
    country: id.country,
    companies: id.companies,
    headline: id.headline,
    providerScores: scores,
    profile: isRec(profile) ? profile : null,
  };
}

const firstToken = (text: string) => text.trim().split(/\s+/)[0] ?? '';
const fullSurname = (l: Lead) => [l.lastName, l.secondLastName].filter(Boolean).join(' ');

/** The full-profile request: also the LinkedIn lookup itself, because its answer already is the profile. */
const profileRequest = (url: string): ProviderRequest => ({ method: 'GET', path: '/api/v2/profile', query: { profile_url: url, skills: 'include' } });

// A profile link needs no resolving: the profile endpoint answers with the whole profile (404 when the link has none).
const linkedin: MethodDefinition = {
  code: 'linkedin',
  label: 'URL de LinkedIn',
  batchSize: 1,
  cost: { hit: 1, miss: 0, profileBundled: 0 },
  applicable: (l) => !!l.linkedinUrl,
  buildRequest: ([lead]) => profileRequest(lead.linkedinUrl ?? ''),
  parseCandidates: (body, leads): ParsedLookup[] =>
    leads.map((lead) => {
      if (!isRec(body) || Object.keys(body).length === 0) return { candidates: [] };
      const c = candidate(lead.linkedinUrl ?? null, body);
      const answered = str(body.public_identifier)?.toLowerCase() ?? null;
      c.urlMatched = answered !== null && answered === linkedinSlug(lead.linkedinUrl);
      return { candidates: [c] };
    }),
};

const celular: MethodDefinition = {
  code: 'celular',
  label: 'Celular',
  batchSize: 1,
  cost: { hit: 3, miss: 0, profileBundled: null },
  applicable: (l) => !!l.phone,
  buildRequest: ([lead]) => ({ method: 'GET', path: '/api/v2/resolve/phone', query: { phone_number: lead.phone ?? '' } }),
  parseCandidates: (body, leads): ParsedLookup[] => {
    const url = isRec(body) ? str(body.linkedin_profile_url) : null;
    return leads.map(() => ({ candidates: url ? [candidate(url, null)] : [] }));
  },
};

const email: MethodDefinition = {
  code: 'email',
  label: 'Email',
  batchSize: 1,
  cost: { hit: 3, miss: 0, profileBundled: 1 },
  applicable: (l) => !!l.email,
  buildRequest: ([lead], opts) => ({
    method: 'GET',
    path: '/api/v2/profile/resolve/email',
    query: { email: lead.email ?? '', lookup_depth: 'superficial', ...(opts.fetchProfile ? { enrich_profile: 'enrich' } : {}) },
  }),
  parseCandidates: (body, leads): ParsedLookup[] => {
    const url = isRec(body) ? (str(body.linkedin_profile_url) ?? str(body.url)) : null;
    const profile = isRec(body) ? body.profile : null;
    return leads.map(() => ({ candidates: url || profile ? [candidate(url, profile)] : [] }));
  },
};

const nombreEmpresa: MethodDefinition = {
  code: 'nombre_empresa',
  label: 'Nombre y empresa',
  batchSize: 1,
  cost: { hit: 2, miss: 0, profileBundled: 1 },
  applicable: (l) => !!l.firstName && !!l.lastName && !!l.company,
  buildRequest: ([lead], opts) => ({
    method: 'GET',
    path: '/api/v2/profile/resolve',
    query: {
      first_name: firstToken(lead.firstName),
      last_name: fullSurname(lead),
      company_domain: lead.company,
      similarity_checks: 'skip',
      ...(opts.fetchProfile ? { enrich_profile: 'enrich' } : {}),
    },
  }),
  parseCandidates: (body, leads): ParsedLookup[] => {
    if (!isRec(body)) return leads.map(() => ({ candidates: [] }));
    const url = str(body.url);
    const profile = body.profile;
    const scores: NonNullable<Candidate['providerScores']> = {};
    const pairs: [keyof typeof scores, unknown][] = [
      ['name', body.name_similarity_score],
      ['company', body.company_similarity_score],
      ['title', body.title_similarity_score],
      ['location', body.location_similarity_score],
    ];
    for (const [k, v] of pairs) {
      const n = num(v);
      if (n !== null) scores[k] = n;
    }
    return leads.map(() => ({ candidates: url || profile ? [candidate(url, profile, Object.keys(scores).length > 0 ? scores : null)] : [] }));
  },
};

const nombrePais: MethodDefinition = {
  code: 'nombre_pais',
  label: 'Nombre y país',
  batchSize: 1,
  // 3 credits per returned profile URL, plus 1 for the profile data that lets us score each candidate.
  cost: { hit: 0, miss: 0, perResult: 4, profileBundled: 0 },
  applicable: (l) => !!l.firstName && !!l.lastName && !!l.country,
  buildRequest: ([lead], opts) => ({
    method: 'GET',
    path: '/api/v2/search/person',
    query: {
      first_name: firstToken(lead.firstName),
      // The paternal surname only: the second surname is often missing in profiles, and scoring checks the rest.
      last_name: lead.lastName,
      country: lead.country ?? '',
      page_size: String(Math.max(1, opts.maxCandidates)),
      enrich_profiles: 'enrich',
    },
  }),
  parseCandidates: (body, leads): ParsedLookup[] => {
    const results = isRec(body) && Array.isArray(body.results) ? body.results : [];
    const found = results.filter(isRec).map((r) => candidate(str(r.linkedin_profile_url), r.profile));
    return leads.map(() => ({ candidates: found }));
  },
};

function classifyError(status: number): ErrorAction {
  switch (status) {
    case 404:
      return 'miss';
    case 429:
      return 'throttle';
    case 401:
      return 'stop_key';
    case 402:
    case 403:
      return 'stop_credits';
    case 500:
    case 502:
    case 503:
    case 504:
      return 'retry';
    default:
      return 'error';
  }
}

export const enrichlayerAdapter: ProviderAdapter = {
  id: 'enrichlayer',
  name: 'EnrichLayer',
  proxyPrefix: '/api-enrichlayer',
  methods: [linkedin, celular, email, nombreEmpresa, nombrePais],
  profileBatchSize: 1,
  profileCost: 1,
  costHeader: null,
  buildProfileRequest: ([target]) => profileRequest(target.profileUrl ?? ''),
  parseProfiles: (body, targets) => targets.map((_, i) => (i === 0 && isRec(body) ? body : null)),
  balanceRequest: { method: 'GET', path: '/api/v2/credit-balance' },
  readBalance: (body) => (isRec(body) ? num(body.credit_balance) : null),
  classifyError: (status) => classifyError(status),
  profileOperationPath: '/api/v2/profile',
  profileSaveType: 'enrichlayer.persona',
};
