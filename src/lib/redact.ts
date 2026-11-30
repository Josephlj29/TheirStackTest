// Removes personal contact data before anything is sent to the test database.
// Pure and dependency-free so the dev server (vite.config.ts) and the browser share it.

export const OMITTED = '[omitido]';

/** Keys that always hold contact data, at any depth (compared in lower case). */
const CONTACT_KEYS = new Set([
  'personal_emails',
  'personal_email',
  'personal_numbers',
  'personal_number',
  'personal_contact_number',
  'personal_contact_numbers',
  'phone_numbers',
  'phone_numbers_info',
  'phone_number',
  'phones',
  'business_emails',
  'business_email',
  'work_email',
  'work_emails',
  'email_address',
]);

/** Conservative pattern for contact keys; applied only inside person-shaped objects (and to person requests). */
const CONTACT_KEY_RE = /(^|_)(personal_|contact_)?(emails?|phones?|phone_numbers?|numbers)$/;

/** Keys that tell an object describes a person. */
const PERSON_MARKERS = new Set([
  'first_name',
  'last_name',
  'full_name',
  'headline',
  'public_identifier',
  'person_data',
  'crustdata_person_id',
  'basic_profile',
  'experiences',
  'experience',
  'education',
]);

/** Values of flag parameters such as `personal_email=include` are not contact data. */
const FLAG_VALUES = new Set(['include', 'exclude', 'enrich', 'skip', 'true', 'false']);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isPersonShaped(o: Record<string, unknown>): boolean {
  return Object.keys(o).some((k) => PERSON_MARKERS.has(k.toLowerCase()));
}

function isContactKey(key: string, inPerson: boolean): boolean {
  const k = key.toLowerCase();
  return CONTACT_KEYS.has(k) || (inPerson && CONTACT_KEY_RE.test(k));
}

/** Booleans and nulls (for example `has_business_email: true`) carry no contact data: they stay as they are. */
function shouldOmit(value: unknown): boolean {
  return value !== null && value !== undefined && typeof value !== 'boolean';
}

function walk(value: unknown, inPerson: boolean): unknown {
  if (Array.isArray(value)) return value.map((v) => walk(v, inPerson));
  if (!isRecord(value)) return value;
  const person = inPerson || isPersonShaped(value);
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = isContactKey(key, person) && shouldOmit(v) ? OMITTED : walk(v, person);
  }
  return out;
}

/** Deep copy of an API response with the values of personal contact fields replaced by "[omitido]". */
export function redactContact<T>(response: T): T {
  return walk(response, false) as T;
}

/** Copy of the request parameters with contact data (email, phone…) replaced by "[omitido]". */
export function redactParams(params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(params)) {
    const flag = typeof v === 'string' && FLAG_VALUES.has(v.trim().toLowerCase());
    out[key] = isContactKey(key, true) && shouldOmit(v) && !flag ? OMITTED : walk(v, true);
  }
  return out;
}
