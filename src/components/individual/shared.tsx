// Pieces the capabilities of the Individual area share: the data-mode switch, the provider picker with its key state,
// and the estimate table. A new capability (company, job offers) builds its screen from these.

import type { ReactNode } from 'react';
import { formatCredits, formatMinutes } from '../../lib/batch/estimate';
import { PROVIDER_LABEL } from '../../lib/batch/labels';
import type { ProviderCode } from '../../lib/batch/types';
import type { RunMode } from '../../lib/batch/types';
import { KEY_STATE_LABEL, type KeyState } from '../../lib/individual/keys';
import { LOOKUP_PROVIDER_LABEL, type Estimate, type LookupProviderId } from '../../lib/individual/lookup';
import type { Plan } from '../../lib/individual/planner';
import { formatUsd } from '../../lib/pricing';
import { Fuente } from '../Figures';

/** Where a key comes from; the word, not a colour, carries the state. */
export function KeyBadge({ state }: { state: KeyState }) {
  return <span className={`tag ind-key${state === 'own' ? ' strong' : ''}${state === 'none' ? ' bad' : ''}`}>{KEY_STATE_LABEL[state]}</span>;
}

// ---------- Data mode ----------

interface DataModeProps {
  mode: RunMode;
  onMode: (mode: RunMode) => void;
  /** Real needs at least one key: without any, the segment is disabled and says why. */
  realDisabled: boolean;
  disabled?: boolean;
  onOpenSettings: () => void;
  /** Prefix of the ids, so two screens mounted together never repeat one. */
  idPrefix?: string;
}

export function DataModeSwitch({ mode, onMode, realDisabled, disabled, onOpenSettings, idPrefix = 'ind-data' }: DataModeProps) {
  return (
    <div className="field">
      <span className="field-label" id={`${idPrefix}-label`}>
        Datos
      </span>
      <div className="seg ind-seg" role="group" aria-labelledby={`${idPrefix}-label`} aria-describedby={`${idPrefix}-note`}>
        <button type="button" aria-pressed={mode === 'simulacion'} disabled={disabled} onClick={() => onMode('simulacion')}>
          Simulación
        </button>
        <button type="button" aria-pressed={mode === 'real'} disabled={disabled || realDisabled} onClick={() => onMode('real')}>
          Real
        </button>
      </div>
      <p className="field-help" id={`${idPrefix}-note`}>
        {mode === 'real' ? 'Real: consulta a los proveedores y gasta créditos. Antes de empezar verás cuánto puede costar.' : 'Simulación: no llama a ningún proveedor ni gasta créditos. Las respuestas son inventadas.'}
        {realDisabled && ' Real estará disponible cuando agregues la clave de al menos un proveedor. '}
        {realDisabled && (
          <button type="button" className="text-button" onClick={onOpenSettings}>
            Agrega tu clave en Configuración.
          </button>
        )}
      </p>
    </div>
  );
}

// ---------- Provider picker ----------

export interface PickerItem<T extends LookupProviderId = ProviderCode> {
  id: T;
  keyState: KeyState;
  checked: boolean;
  /** Real mode without a key: the provider cannot be used. */
  blocked: boolean;
  /** The provider cannot be used on this screen; the reason is shown next to its name. */
  unavailable?: string;
  /** What goes under the provider's name (its methods). */
  children?: ReactNode;
}

interface PickerProps<T extends LookupProviderId> {
  legend: string;
  items: PickerItem<T>[];
  mode: RunMode;
  disabled?: boolean;
  onToggle: (id: T, checked: boolean) => void;
  onOpenSettings: () => void;
  /** Prefix of the ids, so two screens mounted together never repeat one. */
  idPrefix?: string;
}

export function ProviderPicker<T extends LookupProviderId = ProviderCode>({ legend, items, mode, disabled, onToggle, onOpenSettings, idPrefix = 'ind-key' }: PickerProps<T>) {
  return (
    <fieldset className="batch-methods ind-providers" disabled={disabled}>
      <legend>{legend}</legend>
      {items.map((item) => (
        <div className="ind-provider" key={item.id}>
          <div className="ind-provider-head">
            <label className="toggle-field">
              <input type="checkbox" checked={item.checked && !item.blocked && !item.unavailable} disabled={item.blocked || !!item.unavailable} aria-describedby={`${idPrefix}-${item.id}`} onChange={(e) => onToggle(item.id, e.target.checked)} />
              {LOOKUP_PROVIDER_LABEL[item.id]}
            </label>
            <span id={`${idPrefix}-${item.id}`} className="ind-key-line">
              <KeyBadge state={item.keyState} />
              {item.keyState === 'none' && (
                <>
                  {' '}
                  <button type="button" className="text-button" onClick={onOpenSettings}>
                    Agrega tu clave en Configuración
                  </button>
                </>
              )}
            </span>
            {item.unavailable && <span className="cell-sub">{item.unavailable}</span>}
            {!item.unavailable && item.blocked && mode === 'real' && <span className="cell-sub">En Real necesita su clave; en Simulación sí se puede usar.</span>}
          </div>
          {item.children}
        </div>
      ))}
    </fieldset>
  );
}

// ---------- Estimate ----------

interface EstimateProps {
  /** "Cuadro 1." */
  number: number;
  title: string;
  plan: Plan;
  mode: RunMode;
  /** Names of the providers left out of the plan, with the reason, ready to show. */
  notes: string[];
  fuente: string;
  /** Free text under the title. */
  meta?: string;
  /** Plan of the reference price, when the providers publish one. */
  referenceNote?: string;
}

const range = (min: number, max: number) => (min === max ? formatCredits(min) : `${formatCredits(min)} a ${formatCredits(max)}`);

export function EstimateTable({ number, title, plan, mode, notes, fuente, meta, referenceNote }: EstimateProps) {
  const real = mode === 'real';
  return (
    <section className="cuadro batch-cuadro ind-estimate" aria-labelledby={`cuadro-${number}`}>
      <div className="cuadro-head">
        <div>
          <h2 id={`cuadro-${number}`}>
            <span className="num">Cuadro {number}.</span> {title}
          </h2>
          {meta && <p className="meta">{meta}</p>}
        </div>
      </div>
      {plan.rows.length === 0 ? (
        <p className="cell-sub batch-empty">Elige al menos un proveedor y escribe un dato que habilite una búsqueda para ver el costo.</p>
      ) : (
        <div className="table-scroll">
          <table className="compare ind-table">
            <caption className="sr-only">Créditos y dólares estimados por proveedor</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="th">Proveedor</span>
                </th>
                <th scope="col" className="num">
                  <span className="th">Créditos</span>
                </th>
                <th scope="col" className="num">
                  <span className="th">≈ US$</span>
                </th>
                <th scope="col" className="num">
                  <span className="th">Solicitudes</span>
                </th>
                {real && (
                  <th scope="col" className="num">
                    <span className="th">Tope</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {plan.rows.map((r) => (
                <tr key={r.providerId}>
                  <th scope="row" className="row-label">
                    {PROVIDER_LABEL[r.providerId]}
                    {r.runs > 1 && <span className="cell-sub"> · {r.runs} búsquedas</span>}
                  </th>
                  <td className="num">{r.accountPriced ? 'Según la tarifa de tu cuenta' : range(r.creditsMin, r.creditsMax)}</td>
                  <td className="num">{r.usdMin !== null && r.usdMax !== null && !r.accountPriced ? (r.usdMin === r.usdMax ? formatUsd(r.usdMin) : `${formatUsd(r.usdMin)} a ${formatUsd(r.usdMax)}`) : '—'}</td>
                  <td className="num">{r.requestsMax}</td>
                  {real && <td className="num">{formatCredits(plan.runs.filter((x) => x.providerId === r.providerId).reduce((s, x) => s + (x.cfg.providers[r.providerId].creditCap ?? 0), 0))}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="ind-total">
                <th scope="row" className="row-label">
                  Total
                </th>
                <td className="num">
                  <strong className="ind-cost">{plan.rows.some((r) => r.accountPriced) ? `${range(plan.totalMin, plan.totalMax)} y la tarifa de tu cuenta` : range(plan.totalMin, plan.totalMax)}</strong>
                </td>
                <td className="num">{plan.usdMin !== null && plan.usdMax !== null ? (plan.usdMin === plan.usdMax ? formatUsd(plan.usdMin) : `${formatUsd(plan.usdMin)} a ${formatUsd(plan.usdMax)}`) : '—'}</td>
                <td className="num">{plan.requestsMax}</td>
                {real && <td className="num">{formatCredits(plan.runs.reduce((s, x) => s + (x.cfg.providers[x.providerId].creditCap ?? 0), 0))}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {(notes.length > 0 || referenceNote || plan.unpriced.length > 0) && (
        <div className="ind-notes">
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
          {plan.unpriced.length > 0 && plan.rows.length > 0 && <p>{plan.unpriced.map((id) => PROVIDER_LABEL[id]).join(', ')}: sin precio por crédito publicado, consúltalo en el panel del proveedor.</p>}
          {referenceNote && <p>{referenceNote}</p>}
        </div>
      )}
      <div className="cuadro-foot">
        <Fuente text={fuente} />
      </div>
    </section>
  );
}

// ---------- Estimate of a lookup (company, job offers) ----------

export interface CostRow {
  id: LookupProviderId;
  estimate: Estimate;
}

/** Credits of a range, or the words that say why there is none. */
export function estimateText(e: Estimate): string {
  if (e.accountPriced) return 'Según tu plan';
  if (e.unknown) return 'Se informa al terminar';
  return e.min === e.max ? formatCredits(e.min) : `${formatCredits(e.min)} a ${formatCredits(e.max)}`;
}

interface CostTableProps {
  number: number;
  title: string;
  rows: CostRow[];
  meta?: string;
  /** Names of the providers left out of the run, with the reason, ready to show. */
  notes: string[];
  fuente: string;
}

/** The cost of a lookup before it runs: what each provider charges and the most the run can use. */
export function CostTable({ number, title, rows, meta, notes, fuente }: CostTableProps) {
  const known = rows.filter((r) => !r.estimate.unknown && !r.estimate.accountPriced);
  const open = rows.filter((r) => r.estimate.unknown || r.estimate.accountPriced);
  const totalMin = known.reduce((s, r) => s + r.estimate.min, 0);
  const totalMax = known.reduce((s, r) => s + r.estimate.max, 0);
  const knownText = known.length === 0 ? '' : totalMin === totalMax ? formatCredits(totalMin) : `${formatCredits(totalMin)} a ${formatCredits(totalMax)}`;
  const openText = open.map((r) => LOOKUP_PROVIDER_LABEL[r.id]).join(' y ');
  return (
    <section className="cuadro batch-cuadro ind-estimate" aria-labelledby={`cuadro-${number}`}>
      <div className="cuadro-head">
        <div>
          <h2 id={`cuadro-${number}`}>
            <span className="num">Cuadro {number}.</span> {title}
          </h2>
          {meta && <p className="meta">{meta}</p>}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="cell-sub batch-empty">Elige al menos un proveedor y escribe un dato que habilite una búsqueda para ver el costo.</p>
      ) : (
        <div className="table-scroll">
          <table className="compare ind-table">
            <caption className="sr-only">Créditos estimados por proveedor</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="th">Proveedor</span>
                </th>
                <th scope="col" className="num">
                  <span className="th">Créditos</span>
                </th>
                <th scope="col" className="num">
                  <span className="th">Solicitudes</span>
                </th>
                <th scope="col">
                  <span className="th">Cómo se cobra</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="row-label">
                    {LOOKUP_PROVIDER_LABEL[r.id]}
                  </th>
                  <td className="num">{estimateText(r.estimate)}</td>
                  <td className="num">{r.estimate.requests}</td>
                  <td className="cell-sub ind-reason">{r.estimate.note ?? '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="ind-total">
                <th scope="row" className="row-label">
                  Total
                </th>
                <td className="num">
                  <strong className="ind-cost">{known.length > 0 ? `${knownText}${open.length > 0 ? ` y lo que cobre ${openText}` : ''}` : 'Se informa al terminar'}</strong>
                </td>
                <td className="num">{rows.reduce((s, r) => s + r.estimate.requests, 0)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {notes.length > 0 && (
        <div className="ind-notes">
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
      <div className="cuadro-foot">
        <Fuente text={fuente} />
      </div>
    </section>
  );
}

/** Time of a plan, for the line under the estimate. */
export function minutesText(plan: Plan): string {
  const minutes = plan.runs.reduce((s, r) => s + r.estimate.minutesMax, 0);
  return minutes < 1 ? 'menos de 1 min' : `hasta ${formatMinutes(minutes)}`;
}

// ---------- Capability that is not built yet ----------

export function ComingSoon({ title }: { title: string }) {
  return (
    <>
      <header className="question">
        <div>
          <h1>{title}</h1>
        </div>
      </header>
      <section className="state">
        <h2>Próximamente</h2>
        <p>Esta consulta se habilita en la siguiente actualización.</p>
      </section>
    </>
  );
}
