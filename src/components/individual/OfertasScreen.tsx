import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCredits } from '../../lib/batch/estimate';
import type { RunMode } from '../../lib/batch/types';
import { COMPANY_FIELD_LABEL, EMPTY_COMPANY_FORM, buildCompanyInput, hasAnyIdentifier, type CompanyField, type CompanyForm, type CompanyInput } from '../../lib/individual/companyInput';
import { JOBS_ADAPTERS, JOBS_UNSUPPORTED } from '../../lib/individual/jobs';
import { DEFAULT_JOBS_OPTIONS, JOB_DAYS, JOB_MAX, THEIRSTACK_MAX_LIMIT, type JobsFound, type JobsOptions } from '../../lib/individual/jobs/types';
import type { KeyState } from '../../lib/individual/keys';
import { LOOKUP_PROVIDER_LABEL, type LookupProviderId } from '../../lib/individual/lookup';
import { useLookupRun } from '../../lib/individual/useLookupRun';
import { ConfirmRealDialog, type RealRunSummary } from '../ConfirmRealDialog';
import { ChevronDown, Play, Stop } from '../Icons';
import { CompanyFields } from './CompanyFields';
import { OfertasResults } from './OfertasResults';
import { CostTable, DataModeSwitch, ProviderPicker, type PickerItem } from './shared';

export interface OfertasProps {
  /** Where the key of each provider comes from. */
  keyStates: Record<LookupProviderId, KeyState>;
  storageOk: boolean | null;
  onOpenSettings: () => void;
}

/** What each provider can use of what the tester typed, said once under the provider. */
const USES: Partial<Record<LookupProviderId, string>> = {
  theirstack: 'Usa uno solo, en este orden: dominio, URL de LinkedIn o nombre. Admite país, período y cantidad.',
  crustdata: 'Usa el dominio o, si no hay, el nombre. No filtra por la URL de LinkedIn. Admite país, período y cantidad.',
  enrichlayer: 'Necesita la URL de LinkedIn de la empresa. No filtra por país ni por cantidad: se muestran las primeras ofertas.',
};

const HINTS: Partial<Record<CompanyField, string>> = {
  name: 'Lo usan TheirStack, Crustdata y, para encontrar la página de la empresa, EnrichLayer.',
  domain: 'Lo usan TheirStack, Crustdata y, para encontrar la página de la empresa, EnrichLayer.',
  linkedin: 'Lo usan TheirStack y EnrichLayer; Crustdata no filtra ofertas por este dato.',
  country: 'Solo lo aplican TheirStack y Crustdata.',
};

function SelectField({ id, label, value, disabled, options, onChange }: { id: string; label: string; value: number; disabled: boolean; options: { value: number; label: string }[]; onChange: (v: number) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="control-wrap">
        <select id={id} className="control has-value" value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="chevron" />
      </div>
    </div>
  );
}

export function OfertasScreen({ keyStates, storageOk, onOpenSettings }: OfertasProps) {
  const [form, setForm] = useState<CompanyForm>(EMPTY_COMPANY_FORM);
  const [selected, setSelected] = useState<Record<string, boolean>>(() => Object.fromEntries(JOBS_ADAPTERS.map((a) => [a.id, true])));
  const [options, setOptions] = useState<JobsOptions>(DEFAULT_JOBS_OPTIONS);
  const [mode, setMode] = useState<RunMode>('simulacion');
  const [confirming, setConfirming] = useState(false);
  const [tried, setTried] = useState(false);
  const run = useLookupRun<CompanyInput, JobsOptions, JobsFound>();
  const { view } = run;
  const running = view?.status === 'running';

  const anyKey = JOBS_ADAPTERS.some((a) => keyStates[a.id] !== 'none');
  const { input, errors } = useMemo(() => buildCompanyInput(form), [form]);

  // Real needs a key: when the last one goes away the screen goes back to simulation.
  useEffect(() => {
    if (mode === 'real' && !anyKey) setMode('simulacion');
  }, [mode, anyKey]);

  // ---------- Focus: the stop button when a run starts, the results when it ends ----------
  const stopRef = useRef<HTMLButtonElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const previous = useRef(view?.status ?? 'idle');
  useEffect(() => {
    const status = view?.status ?? 'idle';
    if (previous.current !== status) {
      if (status === 'running') stopRef.current?.focus();
      else if (previous.current === 'running') resultsRef.current?.focus();
      previous.current = status;
    }
  }, [view?.status]);

  // ---------- The plan: who runs and what it costs ----------
  const blockedIn = (id: LookupProviderId) => mode === 'real' && keyStates[id] === 'none';
  const plan = JOBS_ADAPTERS.map((a) => ({ adapter: a, can: a.applicable(input, options), chosen: selected[a.id] }));
  const runList = plan.filter((p) => p.chosen && p.can.ok && !blockedIn(p.adapter.id));
  const rows = runList.map((p) => ({ id: p.adapter.id, estimate: p.adapter.estimate(input, options) }));
  const notes = plan
    .filter((p) => p.chosen && !runList.includes(p))
    .map((p) => (blockedIn(p.adapter.id) ? `${LOOKUP_PROVIDER_LABEL[p.adapter.id]}: no se incluye en Real porque falta su clave.` : `${LOOKUP_PROVIDER_LABEL[p.adapter.id]}: no se incluye. ${p.can.reason ?? ''}`.trim()));

  const problems: string[] = [];
  for (const [field, message] of Object.entries(errors)) problems.push(`${COMPANY_FIELD_LABEL[field as CompanyField]}: ${message}`);
  if (!JOBS_ADAPTERS.some((a) => selected[a.id])) problems.push('Elige al menos un proveedor.');
  else if (!hasAnyIdentifier(input)) problems.push('Escribe al menos el nombre, el dominio o la URL de LinkedIn de la empresa.');
  else if (runList.length === 0) {
    if (mode === 'real' && plan.filter((p) => p.chosen && p.can.ok).every((p) => blockedIn(p.adapter.id))) problems.push('Ninguno de los proveedores elegidos tiene clave. Agrega una en Configuración o usa Simulación.');
    else problems.push('Ninguno de los proveedores elegidos puede buscar con estos datos. Escribe otro dato de la empresa.');
  }

  const begin = () => {
    void run.start({ adapters: runList.map((p) => p.adapter), input, options, mode, storageOk });
  };

  const request = () => {
    setTried(true);
    if (problems.length > 0) return;
    if (mode === 'real') setConfirming(true);
    else begin();
  };

  const cap = rows.reduce((s, r) => s + (r.estimate.unknown ? 0 : r.estimate.max), 0);
  const open = rows.filter((r) => r.estimate.unknown);
  const confirmSummary = (): RealRunSummary => ({
    providerName: rows.map((r) => LOOKUP_PROVIDER_LABEL[r.id]).join(', '),
    operation: `Ofertas de empleo de una empresa, últimos ${options.days} días, hasta ${options.max} por proveedor`,
    credits: cap,
    creditsText: `${formatCredits(cap)} créditos${open.length > 0 ? ` y lo que cobre ${open.map((r) => LOOKUP_PROVIDER_LABEL[r.id]).join(' y ')}` : ''}`,
    usd: null,
    balanceText: null,
    extraRows: [
      { label: 'Solicitudes', value: `hasta ${rows.reduce((s, r) => s + r.estimate.requests, 0)}` },
      { label: 'Tope por proveedor', value: rows.map((r) => `${LOOKUP_PROVIDER_LABEL[r.id]} ${r.estimate.unknown ? 'se informa al terminar' : `${formatCredits(r.estimate.max)} cr.`}`).join(' · ') },
    ],
    note: 'Es el máximo posible: casi siempre se gasta menos. Crustdata no publica el precio de esta consulta y informa lo que cobró al terminar. Los proveedores se consultan uno tras otro y puedes detener la búsqueda cuando quieras. Solo las ofertas de TheirStack se guardan en la base de pruebas.',
    allowSkip: false,
    confirmLabel: 'Buscar y gastar créditos',
  });

  const items: PickerItem<LookupProviderId>[] = [
    ...JOBS_ADAPTERS.map((a) => {
      const blocked = blockedIn(a.id);
      const off = !selected[a.id] || blocked || running;
      const can = a.applicable(input, options);
      return {
        id: a.id,
        keyState: keyStates[a.id],
        checked: selected[a.id],
        blocked,
        children: (
          <div className="ind-provider-body">
            <p className="cell-sub ind-profile">{USES[a.id]}</p>
            <p className="cell-sub ind-profile">{can.ok ? a.estimate(input, options).note : `Falta: ${can.reason}`}</p>
            {a.id === 'enrichlayer' && (
              <label className="toggle-field ind-profile">
                <input type="checkbox" checked={options.resolveFirst} disabled={off || input.linkedinUrl !== ''} onChange={(e) => setOptions((o) => ({ ...o, resolveFirst: e.target.checked }))} />
                Buscar primero la empresa (+2 créditos)
                <span className="cell-sub"> · {input.linkedinUrl ? 'ya escribiste la URL de LinkedIn' : 'encuentra la página de la empresa con el nombre o el dominio'}</span>
              </label>
            )}
          </div>
        ),
      };
    }),
    ...JOBS_UNSUPPORTED.map((u) => ({ id: u.id, keyState: keyStates[u.id], checked: false, blocked: false, unavailable: u.reason })),
  ];

  return (
    <>
      <header className="question">
        <div>
          <h1>Ofertas de empleo de una empresa</h1>
          <p className="ind-lead">Busca las ofertas publicadas por una empresa y compara los proveedores.</p>
        </div>
      </header>

      <section className="filters batch-block" aria-label="Datos de la búsqueda">
        <div className="batch-section">
          <h2>Empresa y período</h2>
          <p className="filter-note">Escribe lo que sepas de la empresa: cada proveedor usa los datos que acepta. Los datos no se guardan en el navegador ni en la base de pruebas.</p>
          <CompanyFields form={form} errors={errors} disabled={running} idPrefix="ofe" countryLabel="País de las ofertas (opcional)" hints={HINTS} onChange={(field, value) => setForm((f) => ({ ...f, [field]: value }))} />
          <div className="ind-fields ind-company-fields">
            <SelectField id="ofe-days" label="Publicadas en" value={options.days} disabled={running} options={JOB_DAYS.map((d) => ({ value: d, label: `Los últimos ${d} días` }))} onChange={(days) => setOptions((o) => ({ ...o, days }))} />
            <SelectField id="ofe-max" label="Máximo de ofertas por proveedor" value={options.max} disabled={running} options={JOB_MAX.map((m) => ({ value: m, label: `${m} ofertas` }))} onChange={(max) => setOptions((o) => ({ ...o, max }))} />
          </div>
          <p className="field-help">TheirStack nunca pide más de {THEIRSTACK_MAX_LIMIT} ofertas por búsqueda, el máximo de un plan gratuito.</p>
        </div>

        <div className="batch-section">
          <h2>Proveedores</h2>
          <ProviderPicker<LookupProviderId> legend="Dónde buscar" idPrefix="ofe-key" items={items} mode={mode} disabled={running} onToggle={(id, on) => setSelected((s) => ({ ...s, [id]: on }))} onOpenSettings={onOpenSettings} />
        </div>

        <div className="batch-section ind-how">
          <h2>Cómo buscar</h2>
          <div className="ind-how-grid">
            <DataModeSwitch idPrefix="ofe-data" mode={mode} onMode={setMode} realDisabled={!anyKey} disabled={running} onOpenSettings={onOpenSettings} />
          </div>
        </div>
      </section>

      <CostTable
        number={1}
        title="Costo estimado"
        rows={rows}
        notes={notes}
        meta={`Para una empresa, hasta ${options.max} ofertas por proveedor. ${mode === 'real' ? 'Es lo máximo que puede gastar cada proveedor.' : 'En Simulación no se gasta nada; así costaría en Real.'}`}
        fuente="tarifas publicadas por cada proveedor"
      />

      {tried && problems.length > 0 && (
        <div className="form-problems ind-problems" role="alert">
          {problems.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}

      <div className="batch-actions">
        <button type="button" className="primary" disabled={running} onClick={request}>
          {running ? (
            <>
              <span className="loader" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              Buscando…
            </>
          ) : (
            <>
              <Play />
              Buscar ofertas
            </>
          )}
        </button>
        {running && (
          <button ref={stopRef} type="button" className="secondary" onClick={run.cancel}>
            <Stop />
            Detener
          </button>
        )}
        {!running && view && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              run.reset();
              setForm(EMPTY_COMPANY_FORM);
              setTried(false);
            }}
          >
            Borrar los datos y los resultados
          </button>
        )}
        <span style={{ flex: 1 }} />
        <p className="batch-hint" role="status" aria-live="polite">
          {running && view?.current
            ? `Buscando en ${LOOKUP_PROVIDER_LABEL[view.current.providerId]} (${view.current.index + 1} de ${view.current.total})…`
            : view?.status === 'cancelled'
              ? 'Búsqueda detenida.'
              : view?.status === 'done'
                ? 'Búsqueda terminada. Los resultados están más abajo.'
                : mode === 'real'
                  ? 'Se pedirá confirmación antes de gastar créditos.'
                  : ''}
        </p>
      </div>

      {view ? (
        <OfertasResults ref={resultsRef} view={view} storageOk={storageOk} onRetrySave={(id) => void run.retrySave(id)} onOpenSettings={onOpenSettings} />
      ) : (
        <section className="state ind-empty" aria-labelledby="ofe-empty-title">
          <h2 id="ofe-empty-title">Aún no hay resultados</h2>
          <ol>
            <li>Escribe el nombre, el dominio web o la URL de LinkedIn de la empresa, y elige el período y cuántas ofertas quieres por proveedor.</li>
            <li>Elige los proveedores. El Cuadro 1 dice cuánto puede costar antes de buscar. People Data Labs y Lusha no ofrecen ofertas de empleo.</li>
            <li>Pulsa «Buscar ofertas». En Simulación no se llama a ningún proveedor ni se gastan créditos: úsala para recorrer la pantalla.</li>
          </ol>
        </section>
      )}

      {confirming && (
        <ConfirmRealDialog
          summary={confirmSummary()}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            begin();
          }}
        />
      )}
    </>
  );
}
