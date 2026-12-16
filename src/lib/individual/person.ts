// The person of the Individual area: what the tester types, how it becomes a lead, and which methods each field enables.
// Pure. The lead lives in memory only (it holds a phone, an email and a profile link), like the leads of a batch.

import { COUNTRY_LABEL, normalizeEmail, normalizeLinkedinUrl, normalizePhone, titleCase } from '../batch/normalize';
import type { CountryCode, Lead, LookupMethod } from '../batch/types';

export interface PersonForm {
  firstName: string;
  lastName: string;
  secondLastName: string;
  phone: string;
  email: string;
  company: string;
  jobTitle: string;
  /** '' while not chosen. */
  country: CountryCode | '';
  linkedin: string;
}

export type PersonField = keyof PersonForm;

export const EMPTY_PERSON_FORM: PersonForm = { firstName: '', lastName: '', secondLastName: '', phone: '', email: '', company: '', jobTitle: '', country: '', linkedin: '' };

/** Countries the lead normalization supports, in the order of the select. */
export const PERSON_COUNTRIES: { code: CountryCode; label: string }[] = (Object.keys(COUNTRY_LABEL) as CountryCode[]).map((code) => ({ code, label: COUNTRY_LABEL[code] }));

/** Lead id of the single person: the engine only needs it to be stable. */
export const PERSON_LEAD_ID = 1;

export const FIELD_LABEL: Record<PersonField, string> = {
  firstName: 'Nombres',
  lastName: 'Apellido paterno',
  secondLastName: 'Apellido materno',
  phone: 'Celular',
  email: 'Email',
  company: 'Empresa',
  jobTitle: 'Cargo',
  country: 'País',
  linkedin: 'URL de LinkedIn',
};

export interface PersonLead {
  lead: Lead;
  /** Why a typed value was rejected, by field. */
  errors: Partial<Record<PersonField, string>>;
}

/** Normalizes the typed values into a lead; a value that does not pass is left out of the lead and reported. */
export function buildPersonLead(form: PersonForm): PersonLead {
  const errors: PersonLead['errors'] = {};
  const country: CountryCode | null = form.country === '' ? null : form.country;
  const phone = normalizePhone(form.phone, country);
  if (phone.reason) errors.phone = phone.reason;
  const email = normalizeEmail(form.email);
  if (email.reason) errors.email = email.reason;
  const link = normalizeLinkedinUrl(form.linkedin);
  if (link.reason) errors.linkedin = link.reason;

  const lead: Lead = {
    idOportunidad: PERSON_LEAD_ID,
    idAlumno: null,
    firstName: titleCase(form.firstName),
    lastName: titleCase(form.lastName),
    secondLastName: titleCase(form.secondLastName),
    phone: phone.value,
    email: email.value,
    country,
    company: form.company.trim(),
    jobTitle: form.jobTitle.trim(),
    segment: null,
    ...(link.value ? { linkedinUrl: link.value } : {}),
  };
  return { lead, errors };
}

/** What each method needs from the person (the field names of the form). */
export const METHOD_FIELDS: Record<LookupMethod, PersonField[]> = {
  linkedin: ['linkedin'],
  celular: ['phone'],
  email: ['email'],
  nombre_empresa: ['firstName', 'lastName', 'company'],
  nombre_pais: ['firstName', 'lastName', 'country'],
};

const METHOD_NAME: Record<LookupMethod, string> = {
  linkedin: 'URL de LinkedIn',
  celular: 'Celular',
  email: 'Email',
  nombre_empresa: 'Nombre y empresa',
  nombre_pais: 'Nombre y país',
};

/** Whether the field of the lead holds a usable value. */
export function hasField(lead: Lead, field: PersonField): boolean {
  switch (field) {
    case 'firstName':
      return lead.firstName !== '';
    case 'lastName':
      return lead.lastName !== '';
    case 'secondLastName':
      return lead.secondLastName !== '';
    case 'phone':
      return lead.phone !== null;
    case 'email':
      return lead.email !== null;
    case 'company':
      return lead.company !== '';
    case 'jobTitle':
      return lead.jobTitle !== '';
    case 'country':
      return lead.country !== null;
    case 'linkedin':
      return !!lead.linkedinUrl;
  }
}

/** Fields a method still lacks, in the tester's words; empty when the method can run. */
export function missingFields(method: LookupMethod, lead: Lead): string[] {
  return METHOD_FIELDS[method].filter((f) => !hasField(lead, f)).map((f) => FIELD_LABEL[f]);
}

/** Methods a field takes part in ("Empresa" enables "Nombre y empresa"), for the hint under each input. */
export function methodsUsing(field: PersonField): string[] {
  return (Object.keys(METHOD_FIELDS) as LookupMethod[]).filter((m) => METHOD_FIELDS[m].includes(field)).map((m) => METHOD_NAME[m]);
}

/** Methods that can run with the typed data, whatever the provider. */
export function runnableMethods(lead: Lead): LookupMethod[] {
  return (Object.keys(METHOD_FIELDS) as LookupMethod[]).filter((m) => missingFields(m, lead).length === 0);
}
