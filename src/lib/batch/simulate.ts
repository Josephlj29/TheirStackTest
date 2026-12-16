// Simulated provider transport. It answers the same requests the real transport would, with provider-shaped
// responses, but nothing leaves the browser and nothing is charged: outcomes come from a seeded PRNG with plausible
// hit rates per method, and the profiles are invented (built with the synthetic generator when the provider's
// OpenAPI is available). Everything fictional: example.com links, no real people, no contact data.

import { generateSynthetic, hashString, mulberry32, type Rng } from '../mock/synthetic';
import { linkedinSlug, normalizeText } from './normalize';
import type { Lead, ProviderCode, ProviderRequest, Transport, TransportResponse } from './types';

type Schema = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Rec = Record<string, unknown>;

export interface SimulationOptions {
  /** Pause range of each call, in ms, so the progress is visible; the default is 40 to 160. */
  delayMs?: [number, number];
  /** OpenAPI documents of the providers; with them the profiles come from the synthetic generator. */
  specs?: Partial<Record<ProviderCode, Schema | null>>;
}

/** Share of lookups that find someone, per provider and method. */
const HIT_RATE: Record<ProviderCode, Record<string, number>> = {
  peopledatalabs: {}, lusha: {},
  enrichlayer: { linkedin: 0.7, celular: 0.25, email: 0.35, nombre_empresa: 0.45, nombre_pais: 0.3 },
  crustdata: { linkedin: 0.6, email: 0.4, nombre_pais: 0.3 },
};
/** A profile link that answers with a profile living under another username (the person renamed it): it needs review. */
const RENAMED_LINK = 0.1;
/** A phone or email hit that belongs to somebody else (shared numbers, old addresses). */
const WRONG_PERSON = 0.1;
/** Name + company returns the closest match: this share of its hits is a different person. */
const CLOSEST_IS_WRONG = 0.4;
/** A name search that also returns a namesake with the same name. */
const NAMESAKE = 0.15;

interface Identity {
  first: string;
  last: string;
  name: string;
  country: 'PE' | 'CO' | 'MX';
  company: string;
  title: string;
  city: string;
}

const CITY: Record<string, string> = { PE: 'Lima', CO: 'Bogotá', MX: 'Ciudad de México' };
const COUNTRY_NAME: Record<string, string> = { PE: 'Peru', CO: 'Colombia', MX: 'Mexico' };
const COUNTRY_FROM_NAME: Record<string, 'PE' | 'CO' | 'MX'> = { peru: 'PE', colombia: 'CO', mexico: 'MX' };
const OTHER_FIRST = ['Mateo', 'Renata', 'Joaquín', 'Mariana', 'Esteban', 'Natalia', 'Gonzalo', 'Ximena'];
const OTHER_LAST = ['Aguilar', 'Bustamante', 'Cabrera', 'Espinoza', 'Fuentes', 'Guerrero', 'Ibáñez', 'Lozano'];
const COMPANIES = ['Comercial Demo Andina', 'Servicios Ejemplo del Sur', 'Grupo Ficticio Pacífico', 'Industrias Modelo'];
const TITLES = ['Gerente de operaciones', 'Analista senior', 'Jefe de proyectos', 'Especialista comercial'];

const firstToken = (text: string) => text.trim().split(/\s+/)[0] ?? '';
const slug = (text: string) => normalizeText(text).replace(/ /g, '-');
const pick = <T,>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

function identityOf(lead: Lead): Identity {
  const country = lead.country ?? 'PE';
  return {
    first: firstToken(lead.firstName) || 'Persona',
    last: lead.lastName || 'Ejemplo',
    name: [firstToken(lead.firstName), lead.lastName, lead.secondLastName].filter(Boolean).join(' ') || 'Persona Ejemplo',
    country,
    company: lead.company || COMPANIES[hashString(String(lead.idOportunidad)) % COMPANIES.length],
    title: lead.jobTitle || TITLES[hashString(String(lead.idOportunidad)) % TITLES.length],
    city: CITY[country],
  };
}

/** Somebody else, in the same country: the wrong person a doubtful hit points to. */
function otherIdentity(base: Identity, rng: Rng): Identity {
  const first = pick(rng, OTHER_FIRST);
  const last = pick(rng, OTHER_LAST);
  return { ...base, first, last, name: `${first} ${last}`, company: pick(rng, COMPANIES), title: pick(rng, TITLES) };
}

/** Same name as the lead, a different person. */
function namesake(base: Identity, rng: Rng): Identity {
  return { ...base, company: pick(rng, COMPANIES), title: pick(rng, TITLES), city: base.city };
}

// ---------- Fictional profiles ----------

function fallbackEnrichlayer(id: Identity): Rec {
  return {
    public_identifier: slug(id.name),
    first_name: id.first,
    last_name: id.last,
    full_name: id.name,
    headline: `${id.title} en ${id.company}`,
    occupation: `${id.title} en ${id.company}`,
    country: id.country,
    country_full_name: COUNTRY_NAME[id.country],
    city: id.city,
    experiences: [{ company: id.company, title: id.title, starts_at: { year: 2021, month: 3, day: 1 }, ends_at: null }],
    education: [{ school: 'Universidad Ejemplo', degree_name: 'Licenciatura', field_of_study: 'Administración' }],
    skills: ['Gestión de equipos', 'Ventas'],
  };
}

function patchEnrichlayer(body: Rec, id: Identity): Rec {
  const experiences = Array.isArray(body.experiences) && body.experiences.length > 0 ? (body.experiences as Rec[]) : [{}];
  const current: Rec = { ...experiences[0], company: id.company, title: id.title, ends_at: null };
  return {
    ...body,
    public_identifier: slug(id.name),
    first_name: id.first,
    last_name: id.last,
    full_name: id.name,
    headline: `${id.title} en ${id.company}`,
    occupation: `${id.title} en ${id.company}`,
    country: id.country,
    country_full_name: COUNTRY_NAME[id.country],
    city: id.city,
    experiences: [current, ...experiences.slice(1)],
  };
}

function fallbackCrustdata(id: Identity, personId: number): Rec {
  return {
    crustdata_person_id: personId,
    basic_profile: {
      name: id.name,
      headline: `${id.title} en ${id.company}`,
      current_title: id.title,
      location: { city: id.city, country: COUNTRY_NAME[id.country], raw: `${id.city}, ${COUNTRY_NAME[id.country]}` },
    },
    experience: { employment_details: { current: [{ name: id.company, title: id.title }], past: [{ name: 'Empresa Anterior Demo', title: 'Analista' }] } },
    education: { schools: [{ school: 'Universidad Ejemplo', degree: 'Licenciatura' }] },
    social_handles: { professional_network_identifier: { profile_url: `https://example.com/in/${slug(id.name)}-${personId}` } },
  };
}

function patchCrustdata(person: Rec, id: Identity, personId: number): Rec {
  const basic = (person.basic_profile && typeof person.basic_profile === 'object' ? person.basic_profile : {}) as Rec;
  const details = ((person.experience as Rec | undefined)?.employment_details ?? {}) as Rec;
  const past = Array.isArray(details.past) ? details.past : [];
  return {
    ...person,
    crustdata_person_id: personId,
    basic_profile: {
      ...basic,
      name: id.name,
      headline: `${id.title} en ${id.company}`,
      current_title: id.title,
      location: { city: id.city, country: COUNTRY_NAME[id.country], raw: `${id.city}, ${COUNTRY_NAME[id.country]}` },
    },
    experience: { employment_details: { current: [{ name: id.company, title: id.title }], past } },
    social_handles: { professional_network_identifier: { profile_url: `https://example.com/in/${slug(id.name)}-${personId}` } },
  };
}

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Real profiles are rarely complete: some lose their education, skills or headline. */
function withGaps(profile: Rec, rng: Rng, kind: ProviderCode): Rec {
  const out = { ...profile };
  const drop = (cond: boolean, apply: () => void) => cond && apply();
  if (kind === 'enrichlayer') {
    drop(rng() < 0.25, () => (out.education = []));
    drop(rng() < 0.4, () => (out.skills = []));
    drop(rng() < 0.1, () => {
      out.headline = null;
      out.occupation = null;
    });
  } else {
    drop(rng() < 0.25, () => (out.education = { schools: [] }));
    drop(rng() < 0.1, () => {
      out.basic_profile = { ...(out.basic_profile as Rec), headline: null };
    });
  }
  return out;
}

// ---------- The transport ----------

export function createSimulatedTransport(leads: Lead[], seed: number, options: SimulationOptions = {}): Transport {
  const [minDelay, maxDelay] = options.delayMs ?? [40, 160];
  const specs = options.specs ?? {};

  const byPhone = new Map<string, Lead>();
  const byEmail = new Map<string, Lead>();
  const byNameCompany = new Map<string, Lead>();
  const byNameCountry = new Map<string, Lead>();
  const byLinkedin = new Map<string, Lead>();
  for (const l of leads) {
    const link = linkedinSlug(l.linkedinUrl);
    if (link) byLinkedin.set(link, l);
    if (l.phone) byPhone.set(l.phone, l);
    if (l.email) byEmail.set(l.email.toLowerCase(), l);
    const sur = normalizeText(l.lastName);
    byNameCompany.set(`${normalizeText(firstToken(l.firstName))}|${sur}|${normalizeText(l.company)}`, l);
    byNameCountry.set(`${normalizeText(firstToken(l.firstName))}|${sur}|${l.country ?? ''}`, l);
  }

  // What each fictional link or person id points to, so a profile fetch answers consistently.
  const byUrl = new Map<string, Identity>();
  const byPersonId = new Map<number, Identity>();

  const rngFor = (provider: ProviderCode, key: string, lead: Lead) => mulberry32(hashString(`${seed}|${provider}|${key}|${lead.idOportunidad}`));

  const urlFor = (id: Identity, salt: number) => `https://example.com/in/${slug(id.name)}-${salt % 100000}`;
  const personIdFor = (id: Identity, salt: number) => 100000 + (hashString(`${id.name}|${salt}`) % 900000);

  function elProfile(id: Identity, url: string, rng: Rng): Rec {
    const spec = specs.enrichlayer;
    let base: Rec | null = null;
    if (spec) {
      try {
        const g = generateSynthetic({ providerId: 'enrichlayer', spec, target: { kind: 'catalog', path: '/api/v2/profile', method: 'get' }, request: { profile_url: url }, seed: hashString(url) });
        if (isRec(g.body)) base = g.body;
      } catch {
        base = null;
      }
    }
    return withGaps(base ? patchEnrichlayer(base, id) : fallbackEnrichlayer(id), rng, 'enrichlayer');
  }

  function cdPerson(id: Identity, personId: number, rng: Rng): Rec {
    const spec = specs.crustdata;
    let base: Rec | null = null;
    if (spec) {
      try {
        const g = generateSynthetic({ providerId: 'crustdata', spec, target: { kind: 'catalog', path: '/person/enrich', method: 'post' }, request: { crustdata_person_ids: [personId] }, seed: personId });
        const first = Array.isArray(g.body) ? g.body[0] : null;
        const match = isRec(first) && Array.isArray(first.matches) ? first.matches[0] : null;
        const person = isRec(match) && isRec(match.person_data) ? match.person_data : null;
        if (person) base = person;
      } catch {
        base = null;
      }
    }
    return withGaps(base ? patchCrustdata(base, id, personId) : fallbackCrustdata(id, personId), rng, 'crustdata');
  }

  const cdBasic = (id: Identity, personId: number): Rec => ({
    crustdata_person_id: personId,
    basic_profile: {
      name: id.name,
      headline: `${id.title} en ${id.company}`,
      location: { city: id.city, country: COUNTRY_NAME[id.country], raw: `${id.city}, ${COUNTRY_NAME[id.country]}` },
    },
    social_handles: { professional_network_identifier: { profile_url: urlFor(id, personId) } },
  });

  type Answer = { status: number; body: unknown; headers?: Record<string, string> };
  const miss = (): Answer => ({ status: 404, body: { code: 404, description: 'Not found' } });

  function enrichlayer(req: ProviderRequest): Answer {
    const q = req.query ?? {};
    switch (req.path) {
      case '/api/v2/resolve/phone': {
        const lead = byPhone.get(q.phone_number ?? '');
        if (!lead) return miss();
        const rng = rngFor('enrichlayer', 'celular', lead);
        if (rng() >= HIT_RATE.enrichlayer.celular) return miss();
        const id = rng() < WRONG_PERSON ? otherIdentity(identityOf(lead), rng) : identityOf(lead);
        const url = urlFor(id, lead.idOportunidad);
        byUrl.set(url, id);
        return { status: 200, body: { linkedin_profile_url: url, twitter_profile_url: null, facebook_profile_url: null } };
      }
      case '/api/v2/profile/resolve/email': {
        const lead = byEmail.get((q.email ?? '').toLowerCase());
        if (!lead) return miss();
        const rng = rngFor('enrichlayer', 'email', lead);
        if (rng() >= HIT_RATE.enrichlayer.email) return miss();
        const id = rng() < WRONG_PERSON ? otherIdentity(identityOf(lead), rng) : identityOf(lead);
        const url = urlFor(id, lead.idOportunidad);
        byUrl.set(url, id);
        return { status: 200, body: { linkedin_profile_url: url, similarity_score: 0.9, profile: q.enrich_profile === 'enrich' ? elProfile(id, url, rng) : null } };
      }
      case '/api/v2/profile/resolve': {
        const key = `${normalizeText(q.first_name ?? '')}|${normalizeText((q.last_name ?? '').split(' ')[0])}|${normalizeText(q.company_domain ?? '')}`;
        const lead = byNameCompany.get(key);
        if (!lead) return miss();
        const rng = rngFor('enrichlayer', 'nombre_empresa', lead);
        if (rng() >= HIT_RATE.enrichlayer.nombre_empresa) return miss();
        const wrong = rng() < CLOSEST_IS_WRONG;
        const id = wrong ? otherIdentity(identityOf(lead), rng) : identityOf(lead);
        const url = urlFor(id, lead.idOportunidad);
        byUrl.set(url, id);
        return {
          status: 200,
          body: {
            url,
            name_similarity_score: wrong ? 0.3 : 0.93,
            company_similarity_score: wrong ? 0.2 : 0.9,
            title_similarity_score: null,
            location_similarity_score: null,
            profile: q.enrich_profile === 'enrich' ? elProfile(id, url, rng) : null,
          },
        };
      }
      case '/api/v2/search/person': {
        const lead = byNameCountry.get(`${normalizeText(q.first_name ?? '')}|${normalizeText(q.last_name ?? '')}|${q.country ?? ''}`);
        const empty = { status: 200, body: { results: [], next_page: null, total_result_count: 0 } };
        if (!lead) return empty;
        const rng = rngFor('enrichlayer', 'nombre_pais', lead);
        if (rng() >= HIT_RATE.enrichlayer.nombre_pais) return empty;
        const size = Math.max(1, Number(q.page_size) || 3);
        const people = [identityOf(lead)];
        if (rng() < NAMESAKE) people.push(namesake(identityOf(lead), rng));
        while (people.length < Math.min(size, 1 + Math.floor(rng() * 3))) people.push(otherIdentity(identityOf(lead), rng));
        const results = people.slice(0, size).map((id, i) => {
          const url = urlFor(id, lead.idOportunidad * 10 + i);
          byUrl.set(url, id);
          return { linkedin_profile_url: url, profile: elProfile(id, url, rng), last_updated: null };
        });
        return { status: 200, body: { results, next_page: null, total_result_count: results.length } };
      }
      case '/api/v2/profile': {
        const id = byUrl.get(q.profile_url ?? '');
        if (id) return { status: 200, body: elProfile(id, q.profile_url ?? '', mulberry32(hashString(`${seed}|perfil|${q.profile_url}`))) };
        // A lookup by the link of the lead: the profile endpoint is the lookup.
        const asked = linkedinSlug(q.profile_url);
        const lead = asked ? byLinkedin.get(asked) : undefined;
        if (!lead || !asked) return miss();
        const rng = rngFor('enrichlayer', 'linkedin', lead);
        if (rng() >= HIT_RATE.enrichlayer.linkedin) return miss();
        const renamed = rng() < RENAMED_LINK;
        return { status: 200, body: { ...elProfile(identityOf(lead), q.profile_url ?? '', rng), public_identifier: renamed ? `${asked}-2` : asked } };
      }
      default:
        return miss();
    }
  }

  function crustdata(req: ProviderRequest): Answer {
    const cost = { 'X-Credits-Used': '0' };
    const body = (req.body ?? {}) as Rec;
    if (req.path === '/person/identify') {
      const emails = Array.isArray(body.emails) ? (body.emails as string[]) : [];
      const rows = emails.map((email) => {
        const lead = byEmail.get(email.toLowerCase());
        const none = { matched_on: email, match_type: 'email', match_status: 'not_found', matches: [] };
        if (!lead) return none;
        const rng = rngFor('crustdata', 'email', lead);
        if (rng() >= HIT_RATE.crustdata.email) return none;
        const id = rng() < WRONG_PERSON ? otherIdentity(identityOf(lead), rng) : identityOf(lead);
        const personId = personIdFor(id, lead.idOportunidad);
        byPersonId.set(personId, id);
        return { matched_on: email, match_type: 'email', match_status: 'matched', matches: [{ confidence_score: 1, person_data: cdBasic(id, personId) }] };
      });
      return { status: 200, body: rows, headers: cost };
    }
    if (req.path === '/person/search') {
      const conditions = (isRec(body.filters) && Array.isArray(body.filters.conditions) ? body.filters.conditions : []) as Rec[];
      const name = String(conditions.find((c) => c.field === 'basic_profile.name')?.value ?? '');
      const country = COUNTRY_FROM_NAME[normalizeText(String(conditions.find((c) => c.field === 'basic_profile.location.country')?.value ?? ''))] ?? '';
      const [first, ...rest] = normalizeText(name).split(' ');
      const lead = byNameCountry.get(`${first}|${rest.join(' ')}|${country}`);
      const none = { status: 200, body: { profiles: [], next_cursor: null, total_count: 0 }, headers: cost };
      if (!lead) return none;
      const rng = rngFor('crustdata', 'nombre_pais', lead);
      if (rng() >= HIT_RATE.crustdata.nombre_pais) return none;
      const limit = Math.max(1, Number(body.limit) || 3);
      const people = [identityOf(lead)];
      if (rng() < NAMESAKE) people.push(namesake(identityOf(lead), rng));
      while (people.length < Math.min(limit, 1 + Math.floor(rng() * 3))) people.push(otherIdentity(identityOf(lead), rng));
      const profiles = people.slice(0, limit).map((id, i) => {
        const personId = personIdFor(id, lead.idOportunidad * 10 + i);
        byPersonId.set(personId, id);
        const { social_handles: _s, ...basic } = cdBasic(id, personId);
        void _s;
        return basic;
      });
      return { status: 200, body: { profiles, next_cursor: null, total_count: profiles.length }, headers: cost };
    }
    if (req.path === '/person/enrich' && Array.isArray(body.professional_network_profile_urls)) {
      const rows = (body.professional_network_profile_urls as string[]).map((url) => {
        const none = { matched_on: url, match_type: 'professional_network_profile_url', match_status: 'not_found', matches: [] };
        const asked = linkedinSlug(url);
        const lead = asked ? byLinkedin.get(asked) : undefined;
        if (!lead || !asked) return none;
        const rng = rngFor('crustdata', 'linkedin', lead);
        if (rng() >= HIT_RATE.crustdata.linkedin) return none;
        const id = identityOf(lead);
        const personId = personIdFor(id, lead.idOportunidad);
        byPersonId.set(personId, id);
        const renamed = rng() < RENAMED_LINK;
        const person = cdPerson(id, personId, rng);
        // Fictional host, like every simulated link; only the username is compared.
        const social_handles = { professional_network_identifier: { profile_url: `https://example.com/in/${renamed ? `${asked}-2` : asked}` } };
        return { matched_on: url, match_type: 'professional_network_profile_url', match_status: 'matched', matches: [{ confidence_score: 1, person_data: { ...person, social_handles } }] };
      });
      return { status: 200, body: rows, headers: cost };
    }
    if (req.path === '/person/enrich') {
      const ids = Array.isArray(body.crustdata_person_ids) ? (body.crustdata_person_ids as number[]) : [];
      const rows = ids.map((personId) => {
        const id = byPersonId.get(personId);
        if (!id) return { matched_on: String(personId), match_type: 'crustdata_person_id', match_status: 'not_found', matches: [] };
        const person = cdPerson(id, personId, mulberry32(hashString(`${seed}|perfil|${personId}`)));
        return { matched_on: String(personId), match_type: 'crustdata_person_id', match_status: 'matched', matches: [{ confidence_score: 1, person_data: person }] };
      });
      return { status: 200, body: rows, headers: cost };
    }
    return miss();
  }

  return async (providerId, req) => {
    const rng = mulberry32(hashString(`${seed}|delay|${req.path}|${JSON.stringify(req.query ?? req.body ?? '')}`));
    const ms = Math.round(minDelay + rng() * Math.max(0, maxDelay - minDelay));
    if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
    function single(): Answer {
      const body=objOf(req.body), c=objOf(Array.isArray(body.contacts)?body.contacts[0]:body);
      const link=linkedinSlug(String(c.profile ?? c.linkedinUrl ?? ''));
      const byLink=link?byLinkedin.get(link):undefined;
      const lead=byLink ?? leads.find(l => (l.email && l.email===c.email) || (l.phone && l.phone===c.phone) ||
        (l.company && (l.company===c.companyName || l.company===c.company) && (c.firstName===l.firstName && c.lastName===[l.lastName,l.secondLastName].filter(Boolean).join(' ') || c.name===[l.firstName,l.lastName,l.secondLastName].filter(Boolean).join(' '))));
      const hit=lead && (byLink ? rngFor(providerId,'linkedin',lead)()<0.7 : rngFor(providerId,'profesional',lead)()<0.5);
      if(!hit) return providerId==='lusha'?{status:200,body:{results:[{error:{code:'NOT_FOUND'}}],billing:{creditsCharged:0}}}:miss();
      const i=identityOf(lead);
      const linkedinUrl=byLink?lead.linkedinUrl:undefined;
      return providerId==='lusha'?{status:200,body:{results:[{firstName:i.first,lastName:i.last,jobTitle:{title:i.title},company:{name:i.company},location:{country:COUNTRY_NAME[i.country]},...(linkedinUrl?{socialLinks:{linkedin:linkedinUrl}}:{})}],billing:{creditsCharged:0}}}:
        {status:200,body:{status:200,likelihood:9,matched:byLink?['profile']:['email','phone','company'],data:{full_name:i.name,job_title:i.title,job_company_name:i.company,location_country:COUNTRY_NAME[i.country],...(linkedinUrl?{linkedin_url:linkedinUrl}:{})}}};
    }
    const objOf=(v:unknown):Rec=>isRec(v)?v:{};
    const a = providerId==='enrichlayer'?enrichlayer(req):providerId==='crustdata'?crustdata(req):single();
    const headers = Object.fromEntries(Object.entries(a.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    const response: TransportResponse = { status: a.status, body: a.body, header: (n) => headers[n.toLowerCase()] ?? null, ms };
    return response;
  };
}
