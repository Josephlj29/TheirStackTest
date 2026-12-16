import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCredits } from '../../lib/batch/estimate';
import { LOOKUP_LABEL, PROVIDER_LABEL } from '../../lib/batch/labels';
import { methodCostText } from '../../lib/batch/methodInfo';
import { BATCH_ADAPTERS } from '../../lib/batch/providers';
import type { LookupMethod, ProviderCode, RunMode } from '../../lib/batch/types';
import { keyAvailability, type KeyState } from '../../lib/individual/keys';
import { EMPTY_PERSON_FORM, FIELD_LABEL, buildPersonLead, missingFields, runnableMethods, type PersonField, type PersonForm } from '../../lib/individual/person';
import { PERSON_PROVIDERS, defaultSelection, hasProfileToggle, planRuns, type ProviderSelection, type Selection, type Strategy } from '../../lib/individual/planner';
import { usePersonRun } from '../../lib/individual/usePersonRun';
import { usePlan } from '../../lib/usePlan';
import { formatUsd, hasUsdPrice } from '../../lib/pricing';
import { getProvider } from '../../providers/registry';
import { ConfirmRealDialog, type RealRunSummary } from '../ConfirmRealDialog';
import { Play, Stop } from '../Icons';
import { PersonFields } from './PersonFields';
import { PersonResults } from './PersonResults';
import { DataModeSwitch, EstimateTable, ProviderPicker, minutesText, type PickerItem } from './shared';

export interface PersonaProps {
  keyStates: Record<ProviderCode, KeyState>;
  storageOk: boolean | null;
  onOpenSettings: () => void;
  /** Arrives from the provider selector of Explorar: only that provider is selected. */
  preselect: { provider: ProviderCode; nonce: number } | null;
}

export function PersonaScreen({ keyStates, storageOk, onOpenSettings, preselect }: PersonaProps) {
  const [form, setForm] = useState<PersonForm>(EMPTY_PERSON_FORM);
  const [selection, setSelection] = useState<Selection>(() => defaultSelection(preselect?.provider ?? null));
  const [strategy, setStrategy] = useState<Strategy>('first_hit');
  const [mode, setMode] = useState<RunMode>('simulacion');
  const [confirming, setConfirming] = useState(false);
  const [tried, setTried] = useState(false);
  const [elPlan] = usePlan(getProvider('enrichlayer'));
  const [cdPlan] = usePlan(getProvider('crustdata'));
  const run = usePersonRun();
  const { view } = run;
  const running = view?.status === 'running';

  const keys = useMemo(() => keyAvailability(keyStates), [keyStates]);
  const anyKey = PERSON_PROVIDERS.some((id) => keys[id]);
  const { lead, errors } = useMemo(() => buildPersonLead(form), [form]);

  // A provider chosen in the selector of Explorar arrives alone.
  const lastNonce = useRef(preselect?.nonce ?? 0);
  useEffect(() => {
    if (preselect && preselect.nonce !== lastNonce.current) {
      lastNonce.current = preselect.nonce;
      setSelection(defaultSelection(preselect.provider));
    }
  }, [preselect]);

  // Real needs a key: when the last one goes away the screen goes back to simulation.
  useEffect(() => {
    if (mode === 'real' && !anyKey) setMode('simulacion');
  }, [mode, anyKey]);

  const plan = useMemo(() => planRuns({ lead, selection, strategy, mode, keys, plans: { enrichlayer: elPlan, crustdata: cdPlan } }), [lead, selection, strategy, mode, keys, elPlan, cdPlan]);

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

  const setField = (field: PersonField, value: string) => setForm((f) => ({ ...f, [field]: value }) as PersonForm);
  const choose = (id: ProviderCode, patch: Partial<ProviderSelection>) => setSelection((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const toggleMethod = (id: ProviderCode, method: LookupMethod, on: boolean) => {
    const adapter = BATCH_ADAPTERS.find((a) => a.id === id)!;
    const current = selection[id].methods;
    choose(id, { methods: adapter.methods.map((m) => m.code).filter((code) => (code === method ? on : current.includes(code))) });
  };

  // ---------- What stops the run ----------
  const problems: string[] = [];
  for (const [field, message] of Object.entries(errors)) problems.push(`${FIELD_LABEL[field as PersonField]}: ${message}.`);
  if (!PERSON_PROVIDERS.some((id) => selection[id].enabled)) problems.push('Elige al menos un proveedor.');
  else if (plan.runs.length === 0) {
    if (runnableMethods(lead).length === 0) problems.push('Escribe al menos un dato que habilite una búsqueda: URL de LinkedIn, celular, email, o nombres con empresa o país.');
    else if (mode === 'real' && plan.excluded.every((e) => e.reason === 'sin_clave')) problems.push('Ninguno de los proveedores elegidos tiene clave. Agrega una en Configuración o usa Simulación.');
    else problems.push('Los métodos marcados no pueden correr con estos datos. Marca otro método o escribe el dato que le falta.');
  }

  const notes = plan.excluded.map((e) => (e.reason === 'sin_clave' ? `${PROVIDER_LABEL[e.providerId]}: no se incluye en Real porque falta su clave.` : `${PROVIDER_LABEL[e.providerId]}: no se incluye porque ninguno de sus métodos puede correr con estos datos.`));

  const begin = () => {
    void run.start({ lead, plans: plan.runs, mode, strategy, storageOk });
  };

  const request = () => {
    setTried(true);
    if (problems.length > 0) return;
    if (mode === 'real') setConfirming(true);
    else begin();
  };

  const totalCap = plan.runs.reduce((s, r) => s + (r.cfg.providers[r.providerId].creditCap ?? 0), 0);
  const confirmSummary = (): RealRunSummary => {
    const ids = plan.rows.map((r) => r.providerId);
    return {
      providerName: ids.map((id) => PROVIDER_LABEL[id]).join(', '),
      operation: `Consulta individual: una persona${strategy === 'each_method' ? ', cada método por separado' : ''}`,
      credits: totalCap,
      creditsText: `${formatCredits(totalCap)} créditos`,
      usd: plan.usdMax !== null ? `${formatUsd(plan.usdMax)}${plan.unpriced.length > 0 ? ' (solo los proveedores con precio publicado)' : ''}` : null,
      balanceText: null,
      extraRows: [
        { label: 'Solicitudes', value: `hasta ${plan.requestsMax}` },
        { label: 'Duración estimada', value: minutesText(plan) },
        { label: 'Tope por proveedor', value: plan.rows.map((r) => `${PROVIDER_LABEL[r.providerId]} ${formatCredits(plan.runs.filter((x) => x.providerId === r.providerId).reduce((s, x) => s + (x.cfg.providers[r.providerId].creditCap ?? 0), 0))} cr.`).join(' · ') },
      ],
      note: 'Es el máximo posible: casi siempre se gasta menos. Cada proveedor se detiene al llegar a su tope y puedes detener la búsqueda cuando quieras. Los datos de la persona no se guardan.',
      allowSkip: false,
      confirmLabel: 'Buscar y gastar créditos',
    };
  };

  const items: PickerItem[] = PERSON_PROVIDERS.map((id) => {
    const adapter = BATCH_ADAPTERS.find((a) => a.id === id)!;
    const choice = selection[id];
    const blocked = mode === 'real' && keyStates[id] === 'none';
    const off = !choice.enabled || blocked || running;
    return {
      id,
      keyState: keyStates[id],
      checked: choice.enabled,
      blocked,
      children: (
        <div className="ind-provider-body">
          <ol className="ind-methods" aria-label={`Métodos de ${PROVIDER_LABEL[id]}, en el orden en que se prueban`}>
            {adapter.methods.map((m) => {
              const missing = missingFields(m.code, lead);
              const applicable = missing.length === 0;
              return (
                <li key={m.code}>
                  <label className="toggle-field">
                    <input type="checkbox" checked={applicable && choice.methods.includes(m.code)} disabled={!applicable || off} onChange={(e) => toggleMethod(id, m.code, e.target.checked)} />
                    {LOOKUP_LABEL[m.code]}
                  </label>
                  <span className="cell-sub">{applicable ? methodCostText(adapter, m, choice.fetchProfile) : `Falta: ${missing.join(', ')}`}</span>
                </li>
              );
            })}
          </ol>
          {hasProfileToggle(adapter) ? (
            <label className="toggle-field ind-profile">
              <input type="checkbox" checked={choice.fetchProfile} disabled={off} onChange={(e) => choose(id, { fetchProfile: e.target.checked })} />
              Perfil completo
              <span className="cell-sub"> · {formatCredits(adapter.profileCost)} cr. más cuando la búsqueda no lo trae</span>
            </label>
          ) : (
            <p className="cell-sub ind-profile">La ficha profesional viene incluida con la búsqueda; no se compran emails ni teléfonos.</p>
          )}
        </div>
      ),
    };
  });

  return (
    <>
      <header className="question">
        <div>
          <h1>Enriquecer una persona</h1>
          <p className="ind-lead">Busca a una persona en varios proveedores y compara sus resultados.</p>
        </div>
      </header>

      <section className="filters batch-block" aria-label="Datos de la búsqueda">
        <div className="batch-section">
          <h2>Persona</h2>
          <p className="filter-note">Escribe lo que sepas: cada dato habilita búsquedas distintas. Los datos no se guardan en el navegador ni en la base de pruebas.</p>
          <PersonFields form={form} lead={lead} errors={errors} disabled={running} onChange={setField} />
        </div>

        <div className="batch-section">
          <h2>Proveedores</h2>
          <ProviderPicker legend="Dónde buscar y con qué métodos, en el orden en que se prueban" items={items} mode={mode} disabled={running} onToggle={(id, on) => choose(id, { enabled: on })} onOpenSettings={onOpenSettings} />
        </div>

        <div className="batch-section ind-how">
          <h2>Cómo buscar</h2>
          <div className="ind-how-grid">
            <fieldset className="batch-methods" disabled={running}>
              <legend>Estrategia</legend>
              <label className="toggle-field">
                <input type="radio" name="ind-strategy" checked={strategy === 'first_hit'} onChange={() => setStrategy('first_hit')} />
                Detenerse en el primer acierto
              </label>
              <label className="toggle-field">
                <input type="radio" name="ind-strategy" checked={strategy === 'each_method'} onChange={() => setStrategy('each_method')} />
                Probar cada método por separado
              </label>
              <p className="field-help">{strategy === 'each_method' ? 'Una búsqueda por proveedor y método, para ver qué dato resuelve cada uno. Cuesta más: cada método se cobra aparte.' : 'Cada proveedor prueba sus métodos en orden y se detiene al acertar, igual que en Lotes.'}</p>
            </fieldset>
            <DataModeSwitch mode={mode} onMode={setMode} realDisabled={!anyKey} disabled={running} onOpenSettings={onOpenSettings} />
          </div>
        </div>
      </section>

      <EstimateTable
        number={1}
        title="Costo estimado"
        plan={plan}
        mode={mode}
        notes={notes}
        meta={`Para una persona. ${strategy === 'each_method' ? 'Cada método se cobra por separado.' : 'El mínimo supone que el primer método acierta; el máximo, que todos corren y cobran.'}${mode === 'real' ? ` Duración ${minutesText(plan)}.` : ' En Simulación no se gasta nada; así costaría en Real.'}`}
        fuente="tarifas publicadas por cada proveedor"
        referenceNote={hasUsdPrice(elPlan) ? `Precio de referencia de EnrichLayer: ${elPlan.label}.` : undefined}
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
              Buscar perfil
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
              setForm(EMPTY_PERSON_FORM);
              setTried(false);
            }}
          >
            Borrar los datos y los resultados
          </button>
        )}
        <span style={{ flex: 1 }} />
        <p className="batch-hint" role="status" aria-live="polite">
          {running && view?.current
            ? `Buscando en ${view.current.plan.label} (${view.current.index + 1} de ${view.current.total})…`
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
        <PersonResults ref={resultsRef} view={view} storageOk={storageOk} onAccept={(id, index) => run.accept(id, index, storageOk)} onDiscard={run.discard} onRetrySave={(id) => void run.retrySave(id)} />
      ) : (
        <section className="state ind-empty" aria-labelledby="ind-empty-title">
          <h2 id="ind-empty-title">Aún no hay resultados</h2>
          <ol>
            <li>Escribe lo que sepas de la persona. Cada dato habilita una búsqueda: URL de LinkedIn, celular, email, nombres con empresa, o nombres con país.</li>
            <li>Elige los proveedores y los métodos de cada uno. El Cuadro 1 dice cuánto puede costar antes de buscar.</li>
            <li>Pulsa «Buscar perfil». En Simulación no se llama a ningún proveedor ni se gastan créditos: úsala para recorrer la pantalla.</li>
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
