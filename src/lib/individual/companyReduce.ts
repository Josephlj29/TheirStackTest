// What the local server lets through of a company answer of People Data Labs or Lusha: professional company data only.
// Anything else the provider returned (contact emails, phone numbers, funding events, parents...) is dropped here, so it
// can never reach the browser, a result card or the test database. Pure.

import { obj, str } from '../batch/profileOnePass.js';
import { publicCompanyLink } from './companyInput.js';

const short = (v: unknown, max = 200): string | null => {
  const s = str(v);
  return s ? s.slice(0, max) : null;
};

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** People Data Labs company answer: name, website, industry, size, employee_count, founded, location, linkedin_url, summary. */
export function reducePdlCompany(raw: unknown): Record<string, unknown> {
  const r = obj(raw);
  const where = obj(r.location);
  return {
    name: short(r.name),
    website: short(r.website),
    industry: short(r.industry),
    size: short(r.size, 40),
    employee_count: finite(r.employee_count),
    founded: finite(r.founded),
    location: { name: short(where.name), country: short(where.country) },
    linkedin_url: publicCompanyLink(r.linkedin_url),
    summary: short(r.summary, 600),
  };
}

/** One result of Lusha's company search-and-enrich: name, domain, industry, employee range, location, linkedin, description. */
export function reduceLushaCompany(raw: unknown): Record<string, unknown> {
  const r = obj(raw);
  const count = obj(r.employeeCount);
  const where = obj(r.location);
  return {
    name: short(r.name),
    domain: short(r.domain),
    industry: short(r.industry),
    description: short(r.description, 600),
    yearFounded: finite(r.yearFounded),
    employeeCount: { exact: finite(count.exact), min: finite(count.min), max: finite(count.max) },
    location: { city: short(where.city), state: short(where.state), country: short(where.country) },
    socialLinks: { linkedin: publicCompanyLink(obj(r.socialLinks).linkedin) },
  };
}
