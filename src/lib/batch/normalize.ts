// Normalization of the lead data: text, names, countries, phones (E.164), emails, and display masks.
// Pure functions, no dependencies, so they can be tested without a browser.

import type { CountryCode } from './types';

export function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Lowercase, accent-free text with punctuation collapsed to single spaces. */
export function normalizeText(text: string): string {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Particles that carry no identity in a Spanish name ("de la Cruz"). */
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'do', 'dos']);

export function isParticle(word: string): boolean {
  return PARTICLES.has(normalizeText(word));
}

/** Accent-insensitive lowercase tokens of a name, without particles. */
export function nameTokens(text: string): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t !== '' && !PARTICLES.has(t));
}

/** "juan CARLOS de la cruz" -> "Juan Carlos de la Cruz" (particles stay in lower case except at the start). */
export function titleCase(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words
    .map((w, i) => {
      const lower = w.toLocaleLowerCase('es');
      if (i > 0 && PARTICLES.has(stripAccents(lower))) return lower;
      return lower.replace(/(^|-)(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toLocaleUpperCase('es'));
    })
    .join(' ');
}

// ---------- Countries ----------

interface CountrySpec {
  code: CountryCode;
  name: string;
  dial: string;
  nationalLength: number;
  mobile: RegExp;
}

const COUNTRIES: Record<CountryCode, CountrySpec> = {
  PE: { code: 'PE', name: 'Perú', dial: '51', nationalLength: 9, mobile: /^9\d{8}$/ },
  CO: { code: 'CO', name: 'Colombia', dial: '57', nationalLength: 10, mobile: /^3\d{9}$/ },
  MX: { code: 'MX', name: 'México', dial: '52', nationalLength: 10, mobile: /^[1-9]\d{9}$/ },
};

export const COUNTRY_LABEL: Record<CountryCode, string> = { PE: 'Perú', CO: 'Colombia', MX: 'México' };

const COUNTRY_ALIASES: Record<string, CountryCode> = {
  pe: 'PE',
  peru: 'PE',
  '51': 'PE',
  co: 'CO',
  colombia: 'CO',
  '57': 'CO',
  mx: 'MX',
  mex: 'MX',
  mexico: 'MX',
  '52': 'MX',
};

/** ISO2, country name or dial code (51, +57, 0052...) to a supported country; null when unknown. */
export function countryFromInput(raw: string | number | null | undefined): CountryCode | null {
  if (raw === null || raw === undefined) return null;
  const text = normalizeText(String(raw)).replace(/^0+(?=\d)/, '');
  return COUNTRY_ALIASES[text] ?? null;
}

// ---------- Phones ----------

export interface Normalized {
  value: string | null;
  /** Why a present value was rejected; null when the value was simply missing. */
  reason: string | null;
}

/** National digits (after the dial code) to E.164 when they fit the country; handles the legacy 1 of Mexican mobiles. */
function internationalFor(spec: CountrySpec, digits: string): string | null {
  if (!digits.startsWith(spec.dial)) return null;
  let rest = digits.slice(spec.dial.length);
  if (spec.code === 'MX' && rest.length === 11 && rest.startsWith('1')) rest = rest.slice(1);
  return rest.length === spec.nationalLength && spec.mobile.test(rest) ? `+${spec.dial}${rest}` : null;
}

/** Tries every supported country, the preferred one first. */
function internationalKnown(digits: string, preferred: CountryCode | null): string | null {
  const order = (Object.keys(COUNTRIES) as CountryCode[]).sort((a, b) => (a === preferred ? -1 : b === preferred ? 1 : 0));
  for (const code of order) {
    const found = internationalFor(COUNTRIES[code], digits);
    if (found) return found;
  }
  return null;
}

function validateInternational(digits: string): Normalized {
  const known = Object.values(COUNTRIES).find((c) => digits.startsWith(c.dial));
  if (known) {
    const e164 = internationalFor(known, digits);
    return e164 ? { value: e164, reason: null } : { value: null, reason: `Celular no válido para ${known.name}` };
  }
  if (digits.length >= 8 && digits.length <= 15) return { value: `+${digits}`, reason: null };
  return { value: null, reason: 'Celular con formato inválido' };
}

/**
 * Mobile to E.164 using the lead's country: separators and leading zeros are removed, an existing "+" is kept.
 * Peruvian mobiles have 9 digits and start with 9, Colombian 10 digits starting with 3, Mexican 10 digits.
 */
export function normalizePhone(raw: string | null | undefined, country: CountryCode | null): Normalized {
  const text = (raw ?? '').trim();
  if (text === '') return { value: null, reason: null };
  let digits = text.replace(/\D/g, '');
  if (digits === '') return { value: null, reason: 'Celular sin dígitos' };

  let international = text.startsWith('+');
  if (!international && digits.startsWith('00')) {
    digits = digits.slice(2);
    international = true;
  }
  if (international) return validateInternational(digits);

  digits = digits.replace(/^0+/, '');
  if (digits === '') return { value: null, reason: 'Celular sin dígitos' };
  if (!country) {
    const viaDial = internationalKnown(digits, null);
    return viaDial ? { value: viaDial, reason: null } : { value: null, reason: 'No se pudo armar el número: falta el país' };
  }
  const spec = COUNTRIES[country];
  if (digits.length === spec.nationalLength && spec.mobile.test(digits)) return { value: `+${spec.dial}${digits}`, reason: null };
  const viaDial = internationalKnown(digits, country);
  if (viaDial) return { value: viaDial, reason: null };
  return { value: null, reason: `Celular no válido para ${spec.name}` };
}

// ---------- Emails ----------

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: string | null | undefined): Normalized {
  let text = (raw ?? '').trim();
  if (text === '') return { value: null, reason: null };
  text = text.replace(/^mailto:/i, '').replace(/^<|>$/g, '').trim().toLowerCase();
  const domain = text.split('@')[1] ?? '';
  const ok = EMAIL.test(text) && !text.includes('..') && !domain.startsWith('.') && !domain.endsWith('.');
  return ok ? { value: text, reason: null } : { value: null, reason: 'Email con formato inválido' };
}

// ---------- LinkedIn profile links ----------

const LINKEDIN_SLUG = /^[\p{L}\p{N}_%.-]{1,100}$/u;
const LINKEDIN_MAX = 200;

/** Host of LinkedIn: `linkedin.com` or any subdomain (`pe.linkedin.com`, `www.linkedin.com`). */
const isLinkedinHost = (host: string) => host === 'linkedin.com' || host.endsWith('.linkedin.com');

function parseLinkedinPerson(text: string): { slug: string; hasExtras: boolean } | { reason: string } {
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { reason: 'El enlace de LinkedIn no es válido' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { reason: 'El enlace de LinkedIn debe empezar con https://' };
  if (url.username || url.password || !isLinkedinHost(url.hostname.toLowerCase())) return { reason: 'El enlace debe ser de linkedin.com' };
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0]?.toLowerCase() !== 'in') return { reason: 'Usa el enlace del perfil de una persona: linkedin.com/in/nombre' };
  if (parts.length !== 2) return { reason: 'Usa solo el enlace del perfil, sin secciones: linkedin.com/in/nombre' };
  if (!LINKEDIN_SLUG.test(parts[1])) return { reason: 'El nombre de usuario del enlace de LinkedIn no es válido' };
  return { slug: parts[1].toLowerCase(), hasExtras: url.search !== '' || url.hash !== '' };
}

/**
 * Person profile link of LinkedIn to `https://www.linkedin.com/in/<slug>`: lower case, without query, hash or trailing slash,
 * with or without scheme or `www`. Company pages, other paths and other hosts are rejected.
 */
export function normalizeLinkedinUrl(raw: string | null | undefined): Normalized {
  const text = (raw ?? '').trim().replace(/^<|>$/g, '').trim();
  if (text === '') return { value: null, reason: null };
  const parsed = parseLinkedinPerson(text);
  if ('reason' in parsed) return { value: null, reason: parsed.reason };
  return { value: `https://www.linkedin.com/in/${parsed.slug}`, reason: null };
}

/**
 * Strict check used by the local server before it forwards a link: a LinkedIn person profile, at most 200 characters,
 * no query, no hash, no credentials.
 */
export function isLinkedinPersonUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > LINKEDIN_MAX || value.trim() !== value) return false;
  const parsed = parseLinkedinPerson(value);
  return !('reason' in parsed) && !parsed.hasExtras;
}

/** Username of a profile link, whatever the host (providers answer with their own copies of the link); null when there is none. */
export function linkedinSlug(raw: string | null | undefined): string | null {
  const match = /\/in\/([^/?#\s]+)/i.exec(raw ?? '');
  return match ? match[1].toLowerCase() : null;
}

// ---------- Masks (contact data is shown masked by default) ----------

const BULLET = '•';

function groupChars(chars: string[], sizes: number[]): string {
  const out: string[] = [];
  let at = 0;
  for (const size of sizes) {
    if (at >= chars.length) break;
    out.push(chars.slice(at, at + size).join(''));
    at += size;
  }
  if (at < chars.length) out.push(chars.slice(at).join(''));
  return out.join(' ');
}

/** "+51987654321" -> "+51 9•• ••• •21": first and last two digits of the national number stay visible. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  const spec = Object.values(COUNTRIES).find((c) => phone.startsWith(`+${c.dial}`) && digits.length === c.dial.length + c.nationalLength);
  if (spec) {
    const national = digits.slice(spec.dial.length);
    const chars = national.split('').map((d, i) => (i === 0 || i >= national.length - 2 ? d : BULLET));
    const sizes = national.length === 9 ? [3, 3, 3] : national.length === 10 ? [3, 3, 4] : [3, 3, 3, 3];
    return `+${spec.dial} ${groupChars(chars, sizes)}`;
  }
  if (digits.length <= 4) return BULLET.repeat(digits.length);
  return `${phone.startsWith('+') ? '+' : ''}${digits.slice(0, 2)}${BULLET.repeat(digits.length - 4)}${digits.slice(-2)}`;
}

/** "juan.perez@dominio.com" -> "j•••@dominio.com". */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return '';
  const at = email.lastIndexOf('@');
  if (at < 1) return BULLET.repeat(3);
  return `${email.charAt(0)}${BULLET.repeat(3)}${email.slice(at)}`;
}

/** Masks anything that looks like an email or a phone number inside free text (error messages, logs). */
export function maskInText(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]{2,}/g, (m) => maskEmail(m))
    .replace(/\+?\d[\d\s().-]{6,}\d/g, (m) => maskPhone(`+${m.replace(/\D/g, '')}`));
}
