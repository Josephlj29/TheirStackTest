import { ChevronDown } from '../Icons';
import { LOOKUP_LABEL } from '../../lib/batch/labels';
import type { Lead, LookupMethod } from '../../lib/batch/types';
import { FIELD_LABEL, METHOD_FIELDS, PERSON_COUNTRIES, hasField, methodsUsing, missingFields, type PersonField, type PersonForm } from '../../lib/individual/person';

interface Props {
  form: PersonForm;
  lead: Lead;
  errors: Partial<Record<PersonField, string>>;
  disabled: boolean;
  onChange: (field: PersonField, value: string) => void;
}

/** The nine fields, in the order the tester usually knows them. */
const ORDER: { field: PersonField; kind: 'text' | 'email' | 'tel' | 'url' }[] = [
  { field: 'firstName', kind: 'text' },
  { field: 'lastName', kind: 'text' },
  { field: 'secondLastName', kind: 'text' },
  { field: 'phone', kind: 'tel' },
  { field: 'email', kind: 'email' },
  { field: 'company', kind: 'text' },
  { field: 'jobTitle', kind: 'text' },
  { field: 'country', kind: 'text' },
  { field: 'linkedin', kind: 'url' },
];

const PLACEHOLDER: Partial<Record<PersonField, string>> = {
  phone: '+51 900 000 000',
  email: 'nombre@empresa.com',
  linkedin: 'linkedin.com/in/nombre',
};

const METHOD_OF_LABEL = (m: LookupMethod) => LOOKUP_LABEL[m];

/** What a field does for the search: the methods it enables, or what is still missing. */
export function fieldHint(field: PersonField, lead: Lead, hasError: boolean): string {
  const all = methodsUsing(field);
  // Fields such as the maternal surname or the job title start no lookup and are not scored by match.ts.
  if (all.length === 0) return hasError ? 'Corrígelo o déjalo vacío.' : 'No inicia búsquedas; sirve de referencia para revisar el resultado.';
  if (hasError) return `Corrígelo para usarlo en: ${all.join(', ')}.`;
  if (!hasField(lead, field)) return `Sirve para: ${all.join(', ')}.`;
  const methods = (Object.keys(METHOD_FIELDS) as LookupMethod[]).filter((m) => METHOD_FIELDS[m].includes(field));
  const ready = methods.filter((m) => missingFields(m, lead).length === 0);
  if (ready.length > 0) return `Habilita: ${ready.map(METHOD_OF_LABEL).join(', ')}.`;
  if (methods.length === 0) return '';
  return `Todavía no habilita ninguna búsqueda: falta ${missingFields(methods[0], lead).join(', ').toLowerCase()}.`;
}

export function PersonFields({ form, lead, errors, disabled, onChange }: Props) {
  return (
    <div className="ind-fields">
      {ORDER.map(({ field, kind }) => {
        const id = `ind-${field}`;
        const error = errors[field];
        const hint = fieldHint(field, lead, !!error);
        const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;
        return (
          <div className="field" key={field}>
            <label htmlFor={id}>{FIELD_LABEL[field]}</label>
            {field === 'country' ? (
              <div className="control-wrap">
                <select id={id} className="control has-value" value={form.country} disabled={disabled} aria-describedby={describedBy} onChange={(e) => onChange('country', e.target.value)}>
                  <option value="">Sin país</option>
                  {PERSON_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="chevron" />
              </div>
            ) : (
              <input
                id={id}
                className="control text-input"
                type={kind === 'tel' ? 'tel' : kind === 'email' ? 'email' : 'text'}
                inputMode={kind === 'tel' ? 'tel' : kind === 'email' ? 'email' : kind === 'url' ? 'url' : 'text'}
                value={form[field]}
                disabled={disabled}
                maxLength={field === 'linkedin' ? 300 : 120}
                autoComplete="off"
                spellCheck={false}
                placeholder={PLACEHOLDER[field]}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
                onChange={(e) => onChange(field, e.target.value)}
              />
            )}
            {error && (
              <p className="param-error" id={`${id}-error`} role="alert">
                {error}
              </p>
            )}
            {hint && (
              <p className="field-help" id={`${id}-hint`}>
                {hint}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
