// Pieces the results of the company and job-offer screens share: the state tag of a provider, the way a failure is told,
// a long text with "Ver más", and the saving line.

import { useState } from 'react';
import { formatCredits } from '../../lib/batch/estimate';
import { LOOKUP_PROVIDER_LABEL, type ProviderRun } from '../../lib/individual/lookup';
import type { LookupView } from '../../lib/individual/useLookupRun';
import { SaveStatus } from '../SaveStatus';

export const DASH = '—';

/** Words of each state; `found` and `not_found` change with what is looked up. */
export function runLabel(status: ProviderRun<unknown>['status'], words: { found: string; not_found: string }): string {
  return status === 'found' ? words.found : status === 'not_found' ? words.not_found : status === 'error' ? 'Error' : status === 'skipped' ? 'Omitido' : 'Detenido';
}

export function RunTag({ run, words }: { run: ProviderRun<unknown> | undefined; words: { found: string; not_found: string } }) {
  if (!run) return <span className="tag">Consultando…</span>;
  return <span className={`tag${run.status === 'found' ? ' strong' : ''}${run.status === 'error' ? ' bad' : ''}`}>{runLabel(run.status, words)}</span>;
}

/** Why a provider has no data, and what the tester can do about it. */
export function RunReason({ run, onOpenSettings }: { run: ProviderRun<unknown> | undefined; onOpenSettings: () => void }) {
  if (!run) return null;
  if (run.failure) {
    return (
      <span className="cell-sub ind-reason">
        {run.failure.message}
        {run.failure.fix ? ` ${run.failure.fix}` : ''}
        {run.failure.settings && (
          <>
            {' '}
            <button type="button" className="text-button" onClick={onOpenSettings}>
              Ir a Configuración
            </button>
          </>
        )}
      </span>
    );
  }
  if (run.status !== 'found' && run.reason) return <span className="cell-sub ind-reason">{run.reason}</span>;
  return null;
}

/** A long text cut to a few lines, with "Ver más" to open it in place. */
export function Clamp({ text, limit = 140 }: { text: string; limit?: number }) {
  const [open, setOpen] = useState(false);
  if (text.length <= limit) return <>{text}</>;
  return (
    <>
      {open ? text : `${text.slice(0, limit).trimEnd()}…`}{' '}
      <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? 'Ver menos' : 'Ver más'}
      </button>
    </>
  );
}

export const creditsCell = (run: ProviderRun<unknown> | undefined, simulated: boolean): string => {
  if (!run) return DASH;
  if (simulated) return '0';
  if (run.calls.length === 0) return DASH;
  return `${formatCredits(run.credits)}${run.creditsEstimated ? ' (est.)' : ''}`;
};

export const msCell = (run: ProviderRun<unknown> | undefined): string => (run?.ms === null || run === undefined ? DASH : `${run.ms.toLocaleString('es-PE')} ms`);

interface SavesProps<R> {
  view: LookupView<R>;
  storageOk: boolean | null;
  onRetrySave: (id: ProviderRun<R>['providerId']) => void;
}

/** What happened to each real result: saved, saving, or why it is not saved. Nothing is saved in simulation. */
export function SaveLines<R>({ view, storageOk, onRetrySave }: SavesProps<R>) {
  if (view.mode === 'simulacion') return <p className="cell-sub ind-notes-line">Simulación: no se guarda nada en la base de pruebas.</p>;
  const found = view.runs.filter((r) => r.status === 'found');
  if (found.length === 0) return null;
  return (
    <div className="ind-saves">
      {found.map((r) => {
        const state = view.saves[r.providerId];
        return (
          <div className="ind-save" key={r.providerId}>
            <span className="cell-sub">{LOOKUP_PROVIDER_LABEL[r.providerId]}:</span>
            {r.save ? (
              storageOk === true ? (
                state ? (
                  <SaveStatus state={state} onRetry={() => onRetrySave(r.providerId)} />
                ) : (
                  <span className="cell-sub">Pendiente de guardar.</span>
                )
              ) : (
                <span className="cell-sub">La base de pruebas no está habilitada: este resultado no se guarda.</span>
              )
            ) : (
              <span className="cell-sub">Este resultado no se guarda: el proveedor no tiene registro en la base.</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
