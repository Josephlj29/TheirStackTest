import type { CompanyInput } from '../companyInput';
import type { LookupAdapter } from '../lookup';

/** What the tester can switch on besides the providers. */
export interface CompanyOptions {
  /** EnrichLayer: also count the employees (+1 credit). */
  countEmployees: boolean;
}

export const DEFAULT_COMPANY_OPTIONS: CompanyOptions = { countEmployees: false };

/** One company as a provider described it, in the same shape for every provider. A field the provider did not bring is null. */
export interface CompanyRecord {
  name: string | null;
  domain: string | null;
  industry: string | null;
  /** A figure or a range, as text ("201 a 500", "364"). */
  employees: string | null;
  /** City and country of the headquarters. */
  hq: string | null;
  founded: number | null;
  linkedin: string | null;
  description: string | null;
}

export const EMPTY_COMPANY_RECORD: CompanyRecord = { name: null, domain: null, industry: null, employees: null, hq: null, founded: null, linkedin: null, description: null };

export interface CompanyFound {
  record: CompanyRecord;
  /** Facts worth saying next to the result (other matches, the likelihood of the match). */
  notes: string[];
}

export type CompanyAdapter = LookupAdapter<CompanyInput, CompanyOptions, CompanyFound>;

/** The fields of the comparison, in the order of the table. */
export const COMPANY_FIELDS: { key: keyof CompanyRecord; label: string }[] = [
  { key: 'name', label: 'Nombre' },
  { key: 'domain', label: 'Dominio' },
  { key: 'industry', label: 'Industria' },
  { key: 'employees', label: 'Empleados' },
  { key: 'hq', label: 'Sede / país' },
  { key: 'founded', label: 'Fundación' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'description', label: 'Descripción' },
];

export const countFields = (record: CompanyRecord | null): number => (record === null ? 0 : COMPANY_FIELDS.filter((f) => record[f.key] !== null && record[f.key] !== '').length);

/** Limits the text of a description to what a table cell can hold; the full text stays in the Fuente. */
export const clip = (value: string | null, max = 600): string | null => (value === null ? null : value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value);

export function employeeRange(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return min === max ? String(min) : `${min} a ${max}`;
  return min !== null ? `${min} o más` : `hasta ${max}`;
}
