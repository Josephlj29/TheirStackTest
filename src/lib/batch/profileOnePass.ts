import type { ProfileSummary } from './profile';
export type SingleProvider = 'peopledatalabs' | 'lusha';
export const isSingleProvider = (id: string): id is SingleProvider => id === 'peopledatalabs' || id === 'lusha';
export const obj = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && !!v && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
export const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
export const nonnegative = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
export function publicLink(raw: unknown): string | null {
  const value = str(raw);
  if (!value) return null;
  try {
    const u = new URL(value.includes('://') ? value : 'https://' + value);
    return u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      /^(www\.)?linkedin\.com$/.test(u.hostname) &&
      /^\/in\/[\w%.\-]+\/?$/.test(u.pathname)
      ? 'https://www.linkedin.com' + u.pathname
      : null;
  } catch {
    return null;
  }
}
/** Only these professional fields may reach a profile card or storage; no returned contact details. */
export function professionalData(id: SingleProvider, raw: unknown): Record<string, unknown> {
  const r = obj(raw);
  if (id === 'peopledatalabs')
    return Object.fromEntries(
      Object.entries(r)
        .filter(
          ([k, v]) =>
            ['full_name', 'job_title', 'job_company_name', 'location_country', 'location_name', 'linkedin_url'].includes(
              k,
            ) && typeof v === 'string',
        )
        .map(([k, v]) => [k, k === 'linkedin_url' ? publicLink(v) : v]),
    );
  return {
    firstName: str(r.firstName),
    lastName: str(r.lastName),
    fullName: str(r.fullName),
    jobTitle: { title: str(obj(r.jobTitle).title) },
    company: { name: str(obj(r.company).name) },
    location: { country: str(obj(r.location).country), city: str(obj(r.location).city) },
    socialLinks: { linkedin: publicLink(obj(r.socialLinks).linkedin) },
  };
}
export function singleSummary(id: SingleProvider, raw: unknown): ProfileSummary {
  const r = obj(raw);
  const pdl = id === 'peopledatalabs';
  const title = pdl ? str(r.job_title) : str(obj(r.jobTitle).title);
  return {
    name: pdl
      ? str(r.full_name)
      : (str(r.fullName) ?? ([str(r.firstName), str(r.lastName)].filter(Boolean).join(' ') || null)),
    headline: title,
    currentJob: title,
    company: pdl ? str(r.job_company_name) : str(obj(r.company).name),
    location: pdl
      ? (str(r.location_name) ?? str(r.location_country))
      : [str(obj(r.location).city), str(obj(r.location).country)].filter(Boolean).join(', ') || null,
    education: null,
    experienceCount: 0,
    skillsCount: null,
  };
}
