import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCredits } from '../../lib/batch/estimate';
import type { RunMode } from '../../lib/batch/types';
import { COMPANY_ADAPTERS } from '../../lib/individual/company';
import { DEFAULT_COMPANY_OPTIONS, type CompanyFound, type CompanyOptions } from '../../lib/individual/company/types';
import { COMPANY_FIELD_LABEL, EMPTY_COMPANY_FORM, buildCompanyInput, hasAnyIdentifier, type CompanyField, type CompanyForm } from '../../lib/individual/companyInput';
import type { KeyState } from '../../lib/individual/keys';
import { LOOKUP_PROVIDERS, LOOKUP_PROVIDER_LABEL, type LookupProviderId } from '../../lib/individual/lookup';
import { ACCOUNT_PRICED_CAP } from '../../lib/individual/planner';
import { useLookupRun } from '../../lib/individual/useLookupRun';
import { ConfirmRealDialog, type RealRunSummary } from '../ConfirmRealDialog';
import { Play, Stop } from '../Icons';
import { CompanyFields } from './CompanyFields';
import { EmpresaResults } from './EmpresaResults';
import { DataModeSwitch, CostTable, ProviderPicker, type PickerItem } from './shared';

export interface EmpresaProps {
  /** Where the key of each provider comes from. */
  keyStates: Record<LookupProviderId, KeyState>;
  storageOk: boolean | null;
  onOpenSettings: () => void;
}

/** What each provider can use of what the tester typed, said once under the provider. */
const USES: Record<LookupProviderId, string> = {
  enrichlayer: 'Usa la URL de LinkedIn. Si no la hay, busca antes la página de la empresa con el nombre o el dominio.',
  crustdata: 'Usa uno solo, en este orden: URL de LinkedIn, dominio o nombre exacto.',
  theirstack: 'Usa uno solo, en este orden: dominio, URL de LinkedIn o nombre (con el país, si lo pones).',
  peopledatalabs: 'Usa el nombre, el dominio y la URL de LinkedIn a la vez; el país ayuda a acertar.',
  lusha: 'Usa el dominio o, si no hay, el nombre. No acepta la URL de LinkedIn.',
};

const HINTS: Partial<Record<CompanyField, string>> = {
  name: 'Lo usan todos los proveedores. Con solo el nombre People Data Labs casi no acierta.',
  domain: 'Lo usan todos los proveedores. Escríbelo sin https:// ni rutas.',
  linkedin: 'Lo usan EnrichLayer, Crustdata, TheirStack y People Data Labs; Lusha no lo acepta.',
  country: 'Acota la búsqueda por nombre en TheirStack, EnrichLayer y People Data Labs.',
};

export function EmpresaScreen({ keyStates, storageOk, onOpenSettings }: EmpresaProps) {
  const [form, setForm] = useState<CompanyForm>(EMPTY_COMPANY_FORM);
  const [selected, setSelected] = useState<Record<LookupProviderId, boolean>>(() => Object.fromEntries(LOOKUP_PROVIDERS.map((id) => [id, true])) as Record<LookupProviderId, boolean>);
  const [options, setOptions] = useState<CompanyOptions>(DEFAULT_COMPANY_OPTIONS);
  const [mode, setMode] = useState<RunMode>('simulacion');
  const [confirming, setConfirming] = useState(false);
  const [tried, setTried] = useState(false);
  const run = useLookupRun<ReturnType<typeof buildCompanyInput>['input'], CompanyOptions, CompanyFound>();
  const { view } = run;
  const running = view?.status === 'running';

  const anyKey = LOOKUP_PROVIDERS.some((id) => keyStates[id] !== 'none');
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
  const plan = COMPANY_ADAPTERS.map((a) => ({ adapter: a, can: a.applicable(input, options), chosen: selected[a.id] }));
  const runList = plan.filter((p) => p.chosen && p.can.ok && !blockedIn(p.adapter.id));
  const rows = runList.map((p) => ({ id: p.adapter.id, estimate: p.adapter.estimate(input, options) }));
  const notes = plan
    .filter((p) => p.chosen && !runList.includes(p))
    .map((p) => (blockedIn(p.adapter.id) ? `${LOOKUP_PROVIDER_LABEL[p.adapter.id]}: no se incluye en Real porque falta su clave.` : `${LOOKUP_PROVIDER_LABEL[p.adapter.id]}: no se incluye. ${p.can.reason ?? ''}`.trim()));

  const problems: string[] = [];
  for (const [field, message] of Object.entries(errors)) problems.push(`${COMPANY_FIELD_LABEL[field as CompanyField]}: ${message}`);
  if (!LOOKUP_PROVIDERS.some((p) => selected[p])) problems.push('Elige al menos un proveedor.');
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

  const cap = rows.reduce((s, r) => s + (r.estimate.unknown && !r.estimate.accountPriced ? 0 : r.estimate.max), 0);
  const open = rows.filter((r) => r.estimate.unknown && !r.estimate.accountPriced);
  const confirmSummary = (): RealRunSummary => ({
    providerName: rows.map((r) => LOOKUP_PROVIDER_LABEL[r.id]).join(', '),
    operation: 'Enriquecer los datos de una empresa',
    credits: cap,
    creditsText: `${formatCredits(cap)} créditos${open.length > 0 ? ` y lo que cobre ${open.map((r) => LOOKUP_PROVIDER_LABEL[r.id]).join(' y ')}` : ''}`,
    usd: null,
    balanceText: null,
    extraRows: [
      { label: 'Solicitudes', value: `hasta ${rows.reduce((s, r) => s + r.estimate.requests, 0)}` },
      {
        label: 'Tope por proveedor',
        value: rows.map((r) => `${LOOKUP_PROVIDER_LABEL[r.id]} ${r.estimate.accountPriced ? `${ACCOUNT_PRICED_CAP} cr. (según tu plan)` : r.estimate.unknown ? 'se informa al terminar' : `${formatCredits(r.estimate.max)} cr.`}`).join(' · '),
      },
    ],
    note: 'Es el máximo posible: casi siempre se gasta menos. Los proveedores se consultan uno tras otro y puedes detener la búsqueda cuando quieras. Los resultados de EnrichLayer, Crustdata y TheirStack se guardan en la base de pruebas.',
    allowSkip: false,
    confirmLabel: 'Buscar y gastar créditos',
  });

  const items: PickerItem<LookupProviderId>[] = COMPANY_ADAPTERS.map((a) => {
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
              <input type="checkbox" checked={options.countEmployees} disabled={off || !can.ok} onChange={(e) => setOptions((o) => ({ ...o, countEmployees: e.target.checked }))} />
              Contar empleados (+1 crédito)
              <span className="cell-sub"> · pide el conteo de empleados de LinkedIn además del perfil</span>
            </label>
          )}
        </div>
      ),
    };
  });

  return (
    <>
      <header className="question">
        <div>
          <h1>Enriquecer una empresa</h1>
          <p className="ind-lead">Busca una empresa en varios proveedores y compara lo que devuelve cada uno.</p>
        </div>
      </header>

      <section className="filters batch-block" aria-label="Datos de la búsqueda">
        <div className="batch-section">
          <h2>Empresa</h2>
          <p className="filter-note">Escribe lo que sepas: cada proveedor usa los datos que acepta. Los datos no se guardan en el navegador ni en la base de pruebas.</p>
          <CompanyFields form={form} errors={errors} disabled={running} idPrefix="emp" countryLabel="País (opcional)" hints={HINTS} onChange={(field, value) => setForm((f) => ({ ...f, [field]: value }))} />
        </div>

        <div className="batch-section">
          <h2>Proveedores</h2>
          <ProviderPicker<LookupProviderId> legend="Dónde buscar" idPrefix="emp-key" items={items} mode={mode} disabled={running} onToggle={(id, on) => setSelected((s) => ({ ...s, [id]: on }))} onOpenSettings={onOpenSettings} />
        </div>

        <div className="batch-section ind-how">
          <h2>Cómo buscar</h2>
          <div className="ind-how-grid">
            <DataModeSwitch idPrefix="emp-data" mode={mode} onMode={setMode} realDisabled={!anyKey} disabled={running} onOpenSettings={onOpenSettings} />
          </div>
        </div>
      </section>

      <CostTable
        number={1}
        title="Costo estimado"
        rows={rows}
        notes={notes}
        meta={`Para una empresa. ${mode === 'real' ? 'Es lo máximo que puede gastar cada proveedor.' : 'En Simulación no se gasta nada; así costaría en Real.'}`}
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
              Buscar empresa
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
        <EmpresaResults ref={resultsRef} view={view} storageOk={storageOk} onRetrySave={(id) => void run.retrySave(id)} onOpenSettings={onOpenSettings} />
      ) : (
        <section className="state ind-empty" aria-labelledby="emp-empty-title">
          <h2 id="emp-empty-title">Aún no hay resultados</h2>
          <ol>
            <li>Escribe el nombre, el dominio web o la URL de LinkedIn de la empresa. Con más de un dato, cada proveedor usa el que mejor acepta.</li>
            <li>Elige los proveedores. El Cuadro 1 dice cuánto puede costar antes de buscar.</li>
            <li>Pulsa «Buscar empresa». En Simulación no se llama a ningún proveedor ni se gastan créditos: úsala para recorrer la pantalla.</li>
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
