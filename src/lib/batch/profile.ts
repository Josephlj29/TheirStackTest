// Reading the raw full profiles of the providers: who the person is, and how complete the profile is.
// Pure; handles both provider shapes (EnrichLayer profile object, Crustdata enrich answer).

import { isSingleProvider, singleSummary, publicLink, obj } from './profileOnePass';
import { countryFromInput } from './normalize';
import type { ProviderCode } from './types';

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export interface ProfileSummary {
  name: string | null;
  headline: string | null;
  currentJob: string | null;
  company: string | null;
  location: string | null;
  education: string | null;
  experienceCount: number;
  /** Null when the profile does not carry skills at all (not asked for, or not offered). */
  skillsCount: number | null;
}

export interface ProfileIdentity {
  name: string | null;
  country: string | null;
  companies: string[];
  headline: string | null;
}

/** The person object of a Crustdata answer: an enrich result array, one result, or a person already. */
export function crustdataPerson(raw: unknown): Rec | null {
  let node: unknown = Array.isArray(raw) ? raw[0] : raw;
  if (!isRec(node)) return null;
  if (Array.isArray(node.matches)) node = node.matches[0];
  if (!isRec(node)) return null;
  if (isRec(node.person_data)) return node.person_data;
  return node;
}

function enrichlayerCurrent(p: Rec): Rec | null {
  const current = list(p.experiences).find((e) => isRec(e) && !e.ends_at);
  return isRec(current) ? current : null;
}

function enrichlayerLocation(p: Rec): string | null {
  const direct = str(p.location_str);
  if (direct) return direct;
  const parts = [str(p.city), str(p.state), str(p.country_full_name) ?? str(p.country)].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

function crustdataLocation(basic: Rec): string | null {
  const loc = isRec(basic.location) ? basic.location : null;
  if (!loc) return null;
  const raw = str(loc.raw);
  if (raw) return raw;
  const parts = [str(loc.city), str(loc.state), str(loc.country)].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

export function summarizeProfile(providerId: ProviderCode, raw: unknown): ProfileSummary {
  if (isSingleProvider(providerId)) return singleSummary(providerId, raw);
  const empty: ProfileSummary = { name: null, headline: null, currentJob: null, company: null, location: null, education: null, experienceCount: 0, skillsCount: null };

  if (providerId === 'enrichlayer') {
    if (!isRec(raw)) return empty;
    const current = enrichlayerCurrent(raw);
    const school = list(raw.education).find(isRec);
    return {
      name: str(raw.full_name) ?? ([str(raw.first_name), str(raw.last_name)].filter(Boolean).join(' ') || null),
      headline: str(raw.headline) ?? str(raw.occupation),
      currentJob: current ? str(current.title) : null,
      company: current ? str(current.company) : null,
      location: enrichlayerLocation(raw),
      education: school ? str(school.school) : null,
      experienceCount: list(raw.experiences).length,
      skillsCount: Array.isArray(raw.skills) ? raw.skills.length : null,
    };
  }

  const person = crustdataPerson(raw);
  if (!person) return empty;
  const basic = isRec(person.basic_profile) ? person.basic_profile : {};
  const details = isRec(person.experience) && isRec(person.experience.employment_details) ? person.experience.employment_details : {};
  const current = list(details.current).find(isRec);
  const school = isRec(person.education) ? list(person.education.schools).find(isRec) : undefined;
  const skills = isRec(person.skills) ? person.skills.professional_network_skills : undefined;
  return {
    name: str(basic.name),
    headline: str(basic.headline),
    currentJob: (isRec(current) ? str(current.title) : null) ?? str(basic.current_title),
    company: isRec(current) ? (str(current.name) ?? str(current.company_name)) : null,
    location: crustdataLocation(basic),
    education: isRec(school) ? str(school.school) : null,
    experienceCount: list(details.current).length + list(details.past).length,
    skillsCount: Array.isArray(skills) ? skills.length : null,
  };
}

/** Public profile link inside a raw profile, when the provider includes it (Crustdata `social_handles`). */
export function profileUrlFromProfile(providerId: ProviderCode, raw: unknown): string | null {
  if (isSingleProvider(providerId)) return publicLink(providerId==='lusha' ? obj(obj(raw).socialLinks).linkedin : obj(raw).linkedin_url);
  if (providerId === 'enrichlayer') return null;
  const person = crustdataPerson(raw);
  const handles = person && isRec(person.social_handles) ? person.social_handles : null;
  const network = handles && isRec(handles.professional_network_identifier) ? handles.professional_network_identifier : null;
  return network ? str(network.profile_url) : null;
}

/** Name, country and employers of a profile, used to compare it with the lead. */
export function profileIdentity(providerId: ProviderCode, raw: unknown): ProfileIdentity {
  const none: ProfileIdentity = { name: null, country: null, companies: [], headline: null };
  if (providerId === 'enrichlayer') {
    if (!isRec(raw)) return none;
    const s = summarizeProfile('enrichlayer', raw);
    const companies = list(raw.experiences)
      .map((e) => (isRec(e) ? str(e.company) : null))
      .filter((c): c is string => c !== null);
    return { name: s.name, country: str(raw.country)?.toUpperCase() ?? null, companies, headline: s.headline };
  }
  const person = crustdataPerson(raw);
  if (!person) return none;
  const basic = isRec(person.basic_profile) ? person.basic_profile : {};
  const loc = isRec(basic.location) ? basic.location : {};
  const country = str(loc.country);
  const details = isRec(person.experience) && isRec(person.experience.employment_details) ? person.experience.employment_details : {};
  const companies = [...list(details.current), ...list(details.past)]
    .map((e) => (isRec(e) ? (str(e.name) ?? str(e.company_name)) : null))
    .filter((c): c is string => c !== null);
  return { name: str(basic.name), country: country ? (countryFromInput(country) ?? country) : null, companies, headline: str(basic.headline) };
}
