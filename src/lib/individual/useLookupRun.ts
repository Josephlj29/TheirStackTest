import { useCallback, useEffect, useRef, useState } from 'react';
import { saveSearch } from '../../api/theirstack';
import type { SaveState } from '../../components/SaveStatus';
import type { RunMode } from '../batch/types';
import { chooseCallTransport, runAll, type LookupAdapter, type LookupProviderId, type ProviderRun, type SaveDraft } from './lookup';
import { createSimulatedCallTransport } from './simulation';
import { liveCallTransport } from './transport';

export type LookupStatus = 'running' | 'done' | 'cancelled';

export interface LookupView<R> {
  status: LookupStatus;
  mode: RunMode;
  /** Providers of the run, in the order they run. */
  providers: LookupProviderId[];
  /** The provider asking now, with its place in the run. */
  current: { providerId: LookupProviderId; index: number; total: number } | null;
  runs: ProviderRun<R>[];
  /** Saving of the result of each provider (real runs). */
  saves: Partial<Record<LookupProviderId, SaveState>>;
  startedAt: number;
  endedAt: number | null;
}

export interface StartLookup<I, O, R> {
  adapters: LookupAdapter<I, O, R>[];
  input: I;
  options: O;
  mode: RunMode;
  /** Whether the test database is enabled: results are saved only then. */
  storageOk: boolean | null;
}

const BASE_SEED = 20260101;

/** Saves one result through the same route and payload as the searches of Explorar. */
export async function saveDraft(draft: SaveDraft, ms: number | null, at: number): Promise<SaveState> {
  const result = await saveSearch({ tipo: draft.tipo, preset: null, cuerpo: draft.cuerpo, respuesta: draft.respuesta, duracionMs: ms, fechaEjecucion: new Date(at).toISOString() });
  return result.ok ? { status: 'saved', result } : { status: 'error', result };
}

/** Runs the providers of a company or job-offer screen one after the other and keeps what the screen shows: progress, results, saves. */
export function useLookupRun<I, O, R>() {
  const [view, setView] = useState<LookupView<R> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const drafts = useRef(new Map<LookupProviderId, { draft: SaveDraft; ms: number | null; at: number }>());
  const runs = useRef(0);

  const patch = useCallback((fn: (v: LookupView<R>) => LookupView<R>) => setView((v) => (v ? fn(v) : v)), []);

  const persist = useCallback(
    async (providerId: LookupProviderId) => {
      const item = drafts.current.get(providerId);
      if (!item) return;
      patch((v) => ({ ...v, saves: { ...v.saves, [providerId]: { status: 'saving' } } }));
      const state = await saveDraft(item.draft, item.ms, item.at);
      if (state.status === 'saved') drafts.current.delete(providerId);
      patch((v) => ({ ...v, saves: { ...v.saves, [providerId]: state } }));
    },
    [patch],
  );

  const start = useCallback(
    async ({ adapters, input, options, mode, storageOk }: StartLookup<I, O, R>) => {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      const simulated = mode === 'simulacion';
      const seed = BASE_SEED + runs.current++;
      drafts.current.clear();
      setView({ status: 'running', mode, providers: adapters.map((a) => a.id), current: null, runs: [], saves: {}, startedAt: Date.now(), endedAt: null });

      const transport = chooseCallTransport(mode, { simulated: () => createSimulatedCallTransport(seed), live: liveCallTransport });
      await runAll(adapters, input, options, { transport, signal: controller.signal, now: () => Date.now() }, {
        onStart: (providerId, index, total) => patch((v) => ({ ...v, current: { providerId, index, total } })),
        onResult: (run) => {
          if (abort.current !== controller) return;
          patch((v) => ({ ...v, runs: [...v.runs, run] }));
          // A simulated answer is never saved; only the types the test database knows have a draft.
          if (!simulated && storageOk === true && run.status === 'found' && run.save) {
            drafts.current.set(run.providerId, { draft: run.save, ms: run.ms, at: Date.now() - (run.ms ?? 0) });
            void persist(run.providerId);
          }
        },
      });
      if (abort.current === controller) patch((v) => ({ ...v, status: controller.signal.aborted ? 'cancelled' : 'done', current: null, endedAt: Date.now() }));
    },
    [patch, persist],
  );

  const cancel = useCallback(() => abort.current?.abort(), []);

  const reset = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    drafts.current.clear();
    setView(null);
  }, []);

  // Leaving the page stops what is running.
  useEffect(() => () => abort.current?.abort(), []);

  return { view, start, cancel, reset, retrySave: persist };
}
