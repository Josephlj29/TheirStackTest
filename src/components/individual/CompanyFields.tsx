import { ChevronDown } from '../Icons';
import { COMPANY_COUNTRIES, COMPANY_FIELD_LABEL, type CompanyField, type CompanyForm } from '../../lib/individual/companyInput';

interface Props {
  form: CompanyForm;
  errors: Partial<Record<CompanyField, string>>;
  disabled: boolean;
  onChange: (field: CompanyField, value: string) => void;
  /** Prefix of the ids, so two screens mounted together never repeat one. */
  idPrefix: string;
  /** Label of the country field ("País", "País de las ofertas"). */
  countryLabel: string;
  /** What each field is used for, shown under it. */
  hints: Partial<Record<CompanyField, string>>;
}

const ORDER: { field: CompanyField; kind: 'text' | 'url' }[] = [
  { field: 'name', kind: 'text' },
  { field: 'domain', kind: 'text' },
  { field: 'linkedin', kind: 'url' },
  { field: 'country', kind: 'text' },
];

const PLACEHOLDER: Partial<Record<CompanyField, string>> = {
  name: 'Empresa Ejemplo S.A.',
  domain: 'empresa.com',
  linkedin: 'linkedin.com/company/nombre',
};

/** The four data of a company, with what each one is used for. */
export function CompanyFields({ form, errors, disabled, onChange, idPrefix, countryLabel, hints }: Props) {
  return (
    <div className="ind-fields ind-company-fields">
      {ORDER.map(({ field, kind }) => {
        const id = `${idPrefix}-${field}`;
        const error = errors[field];
        const hint = hints[field];
        const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;
        const label = field === 'country' ? countryLabel : COMPANY_FIELD_LABEL[field];
        return (
          <div className="field" key={field}>
            <label htmlFor={id}>{label}</label>
            {field === 'country' ? (
              <div className="control-wrap">
                <select id={id} className="control has-value" value={form.country} disabled={disabled} aria-describedby={describedBy} onChange={(e) => onChange('country', e.target.value)}>
                  <option value="">Sin país</option>
                  {COMPANY_COUNTRIES.map((c) => (
                    <option key={c.value} value={c.value}>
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
                type="text"
                inputMode={kind === 'url' ? 'url' : 'text'}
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
