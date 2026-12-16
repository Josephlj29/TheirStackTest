// Crustdata adapter (POST JSON). There is no phone lookup. Emails are identified in batches of up to 25
// (1 credit per match, misses free); name + country uses person search (0.03 credits per result, basic fields only);
// full profiles come from /person/enrich in batches of 25. The exact cost of every call is in `X-Credits-Used`.

import { countryFromInput, linkedinSlug } from '../normalize';
import { crustdataPerson, profileIdentity } from '../profile';
import type { Candidate, ErrorAction, Lead, MethodDefinition, ParsedLookup, ProviderAdapter, ProviderRequest } from '../types';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

const COUNTRY_NAME: Record<string, string> = { PE: 'Peru', CO: 'Colombia', MX: 'Mexico' };

function personCandidate(person: Rec | null): Candidate | null {
  if (!person) return null;
  const id = profileIdentity('crustdata', person);
  const handles = isRec(person.social_handles) ? person.social_handles : {};
  const network = isRec(handles.professional_network_identifier) ? handles.professional_network_identifier : {};
  const personId = typeof person.crustdata_person_id === 'number' ? person.crustdata_person_id : null;
  const country = id.country ? (countryFromInput(id.country) ?? id.country) : null;
  return { profileUrl: str(network.profile_url), personId, name: id.name, country, companies: id.companies, headline: id.headline, providerScores: null, profile: null };
}

// No `skills`: it needs field-level permission and would fail the whole request without it.
const ENRICH_FIELDS = ['basic_profile', 'experience', 'education', 'social_handles'];
const enrichRequest = (selector: Record<string, unknown>): ProviderRequest => ({ method: 'POST', path: '/person/enrich', body: { ...selector, fields: ENRICH_FIELDS } });

// The enrich endpoint takes a profile link as its selector, so it is the lookup and the full profile in one call.
const linkedin: MethodDefinition = {
  code: 'linkedin',
  label: 'URL de LinkedIn',
  batchSize: 1,
  cost: { hit: 1, miss: 0, profileBundled: 0 },
  applicable: (l) => !!l.linkedinUrl,
  buildRequest: ([lead]) => enrichRequest({ professional_network_profile_urls: [lead.linkedinUrl ?? ''] }),
  parseCandidates: (body, leads): ParsedLookup[] =>
    leads.map((lead) => {
      const row = Array.isArray(body) ? body.find(isRec) : undefined;
      const person = row && row.match_status !== 'not_found' ? crustdataPerson(row) : null;
      const c = personCandidate(person);
      if (!row || !c) return { candidates: [] };
      const answered = linkedinSlug(c.profileUrl);
      // `matched_on` echoes the link that was sent: it is the lead's identifier, so it does not stay in the stored profile.
      const { matched_on: _echo, ...stored } = row;
      void _echo;
      return { candidates: [{ ...c, profile: [stored], urlMatched: answered !== null && answered === linkedinSlug(lead.linkedinUrl) }] };
    }),
};

const email: MethodDefinition = {
  code: 'email',
  label: 'Email',
  batchSize: 25,
  cost: { hit: 1, miss: 0, profileBundled: null },
  applicable: (l) => !!l.email,
  buildRequest: (leads) => ({ method: 'POST', path: '/person/identify', body: { emails: leads.map((l) => l.email ?? '') } }),
  parseCandidates: (body, leads): ParsedLookup[] => {
    const rows = Array.isArray(body) ? body.filter(isRec) : [];
    return leads.map((lead, i) => {
      const wanted = (lead.email ?? '').toLowerCase();
      const row = rows.find((r) => typeof r.matched_on === 'string' && r.matched_on.toLowerCase() === wanted) ?? rows[i];
      if (!row || row.match_status !== 'matched' || !Array.isArray(row.matches)) return { candidates: [] };
      const candidates = row.matches
        .map((m) => (isRec(m) ? personCandidate(isRec(m.person_data) ? m.person_data : null) : null))
        .filter((c): c is Candidate => c !== null);
      return { candidates };
    });
  },
};

const surnameAndFirst = (l: Lead) => `${l.firstName.trim().split(/\s+/)[0]} ${l.lastName}`.trim();

const nombrePais: MethodDefinition = {
  code: 'nombre_pais',
  label: 'Nombre y país',
  batchSize: 1,
  cost: { hit: 0, miss: 0, perResult: 0.03, profileBundled: null },
  applicable: (l) => !!l.firstName && !!l.lastName && !!l.country,
  buildRequest: ([lead], opts) => ({
    method: 'POST',
    path: '/person/search',
    body: {
      filters: {
        op: 'and',
        conditions: [
          // "(.)" matches every word, in any order, ignoring case.
          { field: 'basic_profile.name', type: '(.)', value: surnameAndFirst(lead) },
          { field: 'basic_profile.location.country', type: '=', value: COUNTRY_NAME[lead.country ?? ''] ?? '' },
        ],
      },
      // Basic fields only: each premium group (experience, education, skills...) is charged per result.
      fields: ['basic_profile'],
      limit: Math.max(1, opts.maxCandidates),
    },
  }),
  parseCandidates: (body, leads): ParsedLookup[] => {
    const profiles = isRec(body) && Array.isArray(body.profiles) ? body.profiles : [];
    const found = profiles
      .map((p) => (isRec(p) ? personCandidate(p) : null))
      .filter((c): c is Candidate => c !== null);
    return leads.map(() => ({ candidates: found }));
  },
};

function errorType(body: unknown): string | null {
  if (!isRec(body) || !isRec(body.error)) return null;
  return str(body.error.type);
}

function classifyError(status: number, body: unknown): ErrorAction {
  if (errorType(body) === 'insufficient_credits') return 'stop_credits';
  switch (status) {
    case 404:
      return 'miss';
    case 429:
      return 'throttle';
    case 401:
      return 'stop_key';
    case 402:
      return 'stop_credits';
    case 403:
      // The plan or the key does not include this query (self-serve accounts cannot identify by email).
      return 'disable_method';
    case 500:
    case 502:
    case 503:
    case 504:
      return 'retry';
    default:
      return 'error';
  }
}

function resultPersonId(entry: unknown): number | null {
  const person = crustdataPerson(entry);
  return person && typeof person.crustdata_person_id === 'number' ? person.crustdata_person_id : null;
}

export const crustdataAdapter: ProviderAdapter = {
  id: 'crustdata',
  name: 'Crustdata',
  proxyPrefix: '/api-crustdata',
  methods: [linkedin, email, nombrePais],
  profileBatchSize: 25,
  // "From 1 credit per record"; the real cost comes in the cost header.
  profileCost: 1,
  costHeader: 'X-Credits-Used',
  buildProfileRequest: (targets) => enrichRequest({ crustdata_person_ids: targets.map((t) => t.personId) }),
  parseProfiles: (body, targets) => {
    const rows = Array.isArray(body) ? body : [];
    return targets.map((t, i) => {
      const entry = rows.find((r) => resultPersonId(r) === t.personId) ?? rows[i];
      if (!isRec(entry) || entry.match_status === 'not_found') return null;
      return crustdataPerson(entry) ? [entry] : null;
    });
  },
  balanceRequest: { method: 'GET', path: '/account/credits' },
  readBalance: (body) => {
    const account = isRec(body) && isRec(body.account) ? body.account : null;
    return account && typeof account.credits === 'number' ? account.credits : null;
  },
  classifyError,
  profileOperationPath: '/person/enrich',
  profileSaveType: 'crustdata.persona',
};
