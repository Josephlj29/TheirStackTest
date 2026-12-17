// The company of the Individual area: what the tester types and how it is normalized and validated. Pure, no DOM, no
// network. The strict checks (`isCompanyDomain`, `isLinkedinCompanyUrl`) are shared with the local server, which runs
// them again before it forwards a company lookup to People Data Labs or Lusha.

import { COUNTRIES } from '../options.js';

export interface Checked {
  value: string | null;
  /** Why a present value was rejected; null when the value was simply missing. */
  reason: string | null;
}

const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const TLD = '(?:[a-z]{2,24}|xn--[a-z0-9-]{2,20})';
const DOMAIN_RE = new RegExp(`^(?=.{4,253}$)(?:${LABEL}\\.)+${TLD}$`);

/** Strict check: a bare lower-case domain such as `empresa.com` (no scheme, path, port or credentials). */
export function isCompanyDomain(value: unknown): value is string {
  return typeof value === 'string' && DOMAIN_RE.test(value);
}

/** `https://www.Empresa.com/inicio?x=1` to `empresa.com`; a value that is not a domain is rejected with the reason. */
export function normalizeCompanyDomain(raw: string | null | undefined): Checked {
  const text = (raw ?? '').trim().toLowerCase();
  if (text === '') return { value: null, reason: null };
  if (/\s/.test(text)) return { value: null, reason: 'El dominio no puede llevar espacios: escribe solo empresa.com' };
  if (text.includes('@')) return { value: null, reason: 'Eso parece un email. Escribe solo el dominio de la web: empresa.com' };
  const host = text
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, '')
    .replace(/^www\./, '')
    .replace(/\.$/, '');
  if (!isCompanyDomain(host)) return { value: null, reason: 'Escribe solo el dominio de la web de la empresa, por ejemplo empresa.com' };
  return { value: host, reason: null };
}

const SLUG = '[\\p{L}\\p{N}%._-]{1,100}';
const STRICT_COMPANY_LINK = new RegExp(`^(?:https://)?(?:www\\.)?linkedin\\.com/company/(${SLUG})/?$`, 'iu');
const MAX_LINK = 200;

/** Strict check used by the local server: a LinkedIn company page, `https://www.linkedin.com/company/<slug>` or without the scheme. */
export function isLinkedinCompanyUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_LINK && value.trim() === value && STRICT_COMPANY_LINK.test(value);
}

/** `linkedin.com/company/<slug>` (People Data Labs' `profile` input) from a normalized company link. */
export function pdlCompanyProfile(url: string): string {
  return url.replace(/^https:\/\/www\./, '');
}

/** Slug of a company page link, whatever the host (providers answer with their own copies of the link); null when there is none. */
export function companySlug(raw: string | null | undefined): string | null {
  const match = /linkedin\.com\/company\/([^/?#\s]+)/i.exec(raw ?? '');
  return match ? match[1].toLowerCase() : null;
}

/** A company link a provider answered with, as `https://www.linkedin.com/company/<slug>`; null when it is not one. */
export function publicCompanyLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  const slug = companySlug(text);
  if (!slug || text.length > 300 || !new RegExp(`^${SLUG}$`, 'u').test(slug)) return null;
  return `https://www.linkedin.com/company/${slug}`;
}

/**
 * Company page link of LinkedIn to `https://www.linkedin.com/company/<slug>`: lower case, with or without scheme or `www`, a
 * country subdomain accepted, and whatever follows the name (`/about`, `?trk=...`) dropped. A person profile is rejected.
 */
export function normalizeCompanyLinkedinUrl(raw: string | null | undefined): Checked {
  const text = (raw ?? '').trim().replace(/^<|>$/g, '').trim();
  if (text === '') return { value: null, reason: null };
  if (/\s/.test(text)) return { value: null, reason: 'La URL de LinkedIn no puede llevar espacios' };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { value: null, reason: 'La URL de LinkedIn no es válida. Ejemplo: linkedin.com/company/nombre' };
  }
  const host = url.hostname.toLowerCase();
  if (!/^(?:(?:www|[a-z]{2,3})\.)?linkedin\.com$/.test(host)) return { value: null, reason: 'Usa un enlace de linkedin.com. Ejemplo: linkedin.com/company/nombre' };
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return { value: null, reason: 'La URL de LinkedIn no es válida. Ejemplo: linkedin.com/company/nombre' };
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0]?.toLowerCase() === 'in') return { value: null, reason: 'Ese enlace es de una persona. Usa el de la empresa: linkedin.com/company/nombre' };
  if (parts[0]?.toLowerCase() !== 'company' || !parts[1]) return { value: null, reason: 'Usa el enlace de la página de la empresa: linkedin.com/company/nombre' };
  const slug = parts[1].toLowerCase();
  if (!new RegExp(`^${SLUG}$`, 'u').test(slug)) return { value: null, reason: 'El nombre de la empresa en el enlace de LinkedIn no es válido' };
  return { value: `https://www.linkedin.com/company/${slug}`, reason: null };
}

// ---------- The form ----------

export interface CompanyForm {
  name: string;
  domain: string;
  linkedin: string;
  /** ISO 3166-1 alpha-2 of the country, '' while not chosen. */
  country: string;
}

export type CompanyField = keyof CompanyForm;

export const EMPTY_COMPANY_FORM: CompanyForm = { name: '', domain: '', linkedin: '', country: '' };

export const COMPANY_FIELD_LABEL: Record<CompanyField, string> = {
  name: 'Nombre de la empresa',
  domain: 'Dominio web',
  linkedin: 'URL de LinkedIn de la empresa',
  country: 'País',
};

/** What the lookups use: normalized values, '' where the tester left a field empty or wrote a value that did not pass. */
export interface CompanyInput {
  name: string;
  domain: string;
  linkedinUrl: string;
  /** ISO2 or ''. */
  country: string;
}

export const COMPANY_COUNTRIES = COUNTRIES;

/** English name of each country of the select, for the providers that filter by name. */
export const COUNTRY_ENGLISH: Record<string, string> = {
  PE: 'Peru',
  MX: 'Mexico',
  CO: 'Colombia',
  CL: 'Chile',
  AR: 'Argentina',
  EC: 'Ecuador',
  BO: 'Bolivia',
  UY: 'Uruguay',
  PY: 'Paraguay',
  CR: 'Costa Rica',
  PA: 'Panama',
  DO: 'Dominican Republic',
  BR: 'Brazil',
  ES: 'Spain',
  US: 'United States',
};

export interface CompanyInputResult {
  input: CompanyInput;
  errors: Partial<Record<CompanyField, string>>;
}

export function buildCompanyInput(form: CompanyForm): CompanyInputResult {
  const errors: CompanyInputResult['errors'] = {};
  const domain = normalizeCompanyDomain(form.domain);
  if (domain.reason) errors.domain = domain.reason;
  const link = normalizeCompanyLinkedinUrl(form.linkedin);
  if (link.reason) errors.linkedin = link.reason;
  const name = form.name.trim().replace(/\s+/g, ' ').slice(0, 120);
  const country = COUNTRIES.some((c) => c.value === form.country) ? form.country : '';
  return { input: { name, domain: domain.value ?? '', linkedinUrl: link.value ?? '', country }, errors };
}

export const hasAnyIdentifier = (input: CompanyInput): boolean => input.name !== '' || input.domain !== '' || input.linkedinUrl !== '';
