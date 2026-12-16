import { useCallback, useEffect, useRef, useState } from 'react';
import type { SaveState } from '../../components/SaveStatus';
import type { SaveProfileArgs } from '../batch/engine';
import { BATCH_ADAPTERS } from '../batch/providers';
import { liveTransport, realSleep } from '../batch/liveTransport';
import { acceptReview, discardReview } from '../batch/review';
import { profileSaveHook } from '../batch/saveHook';
import { specOrNull } from '../batch/useBatchRun';
import type { Lead, ProviderCode, RunMode, Transport } from '../batch/types';
import { captureTransport, chooseTransport, executePlans, simulatedTransportFor, type RunRecord, type SaveEvent } from './executor';
import type { RunPlan, Strategy } from './planner';

export type PersonRunStatus = 'idle' | 'running' | 'done' | 'cancelled';

export interface PersonRunView {
  status: PersonRunStatus;
  mode: RunMode;
  strategy: Strategy;
  plans: RunPlan[];
  records: RunRecord[];
  /** The run in progress, with its place in the plan. */
  current: { plan: RunPlan; index: number; total: number } | null;
  startedAt: number;
  endedAt: number | null;
  /** Saving of the found profile of each provider (real runs). */
  saves: Partial<Record<ProviderCode, SaveState>>;
}

export interface StartPersonRun {
  lead: Lead;
  plans: RunPlan[];
  mode: RunMode;
  strategy: Strategy;
  /** Whether the test database is enabled: found profiles are saved only then. */
  storageOk: boolean | null;
}

const BASE_SEED = 20260101;

function saveStateOf(event: SaveEvent): SaveState {
  if (event.status === 'saving') return { status: 'saving' };
  if (event.status === 'error') return { status: 'error', result: { ok: false } };
  return { status: 'saved', result: { ok: true, idConsulta: event.idConsulta, esProcesada: true } };
}

/** Runs the plan of the Individual person screen and keeps what the screen shows: progress, records, saves, manual review. */
export function usePersonRun() {
  const [view, setView] = useState<PersonRunView | null>(null);
  const abort = useRef<AbortController | null>(null);
  const transport = useRef<Transport>(liveTransport);
  const failedSaves = useRef(new Map<ProviderCode, SaveProfileArgs>());
  const runs = useRef(0);
  const viewRef = useRef<PersonRunView | null>(null);
  viewRef.current = view;

  const patch = useCallback((fn: (v: PersonRunView) => PersonRunView) => setView((v) => (v ? fn(v) : v)), []);

  const onSave = useCallback(
    (event: SaveEvent) => {
      if (event.status === 'error') failedSaves.current.set(event.providerId, event.args);
      else failedSaves.current.delete(event.providerId);
      patch((v) => ({ ...v, saves: { ...v.saves, [event.providerId]: saveStateOf(event) } }));
    },
    [patch],
  );

  const start = useCallback(
    async ({ lead, plans, mode, strategy, storageOk }: StartPersonRun) => {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      const simulated = mode === 'simulacion';
      const seed = BASE_SEED + runs.current++;
      failedSaves.current.clear();
      setView({ status: 'running', mode, strategy, plans, records: [], current: null, startedAt: Date.now(), endedAt: null, saves: {} });

      // The OpenAPI documents give the simulated profiles their shape; they are only read in simulation, and only when they arrive in time.
      const wants = (id: ProviderCode) => plans.some((p) => p.providerId === id);
      const [enrichlayer, crustdata] = simulated ? await Promise.all([wants('enrichlayer') ? specOrNull('enrichlayer') : null, wants('crustdata') ? specOrNull('crustdata') : null]) : [null, null];
      transport.current = chooseTransport(mode, { simulated: () => simulatedTransportFor(lead, seed, { specs: { enrichlayer, crustdata } }), live: liveTransport });

      await executePlans({
        lead,
        plans,
        transport: transport.current,
        simulated,
        signal: controller.signal,
        now: () => Date.now(),
        sleep: realSleep,
        ...(simulated || storageOk !== true ? {} : { saveProfile: profileSaveHook() }),
        onStart: (plan, index, total) => patch((v) => ({ ...v, current: { plan, index, total } })),
        onRecord: (record) => patch((v) => ({ ...v, records: [...v.records, record] })),
        onSave,
      });
      if (abort.current === controller) patch((v) => ({ ...v, status: controller.signal.aborted ? 'cancelled' : 'done', current: null, endedAt: Date.now() }));
    },
    [patch, onSave],
  );

  const cancel = useCallback(() => abort.current?.abort(), []);

  const replaceRecord = useCallback(
    (providerId: ProviderCode, next: (r: RunRecord) => RunRecord) => patch((v) => ({ ...v, records: v.records.map((r) => (r.plan.providerId === providerId && r.summary.outcomes.some((o) => o.result === 'requiere_revision') ? next(r) : r)) })),
    [patch],
  );

  /** Accepts one candidate of a provider that needs review; it may fetch the full profile (and use credits). */
  const accept = useCallback(
    async (providerId: ProviderCode, index: number, storageOk: boolean | null) => {
      const v = viewRef.current;
      const record = v?.records.find((r) => r.plan.providerId === providerId && r.summary.outcomes.some((o) => o.result === 'requiere_revision'));
      const outcome = record?.summary.outcomes.find((o) => o.result === 'requiere_revision');
      if (!v || !record || !outcome) return;
      const adapter = BATCH_ADAPTERS.find((a) => a.id === providerId)!;
      const simulated = v.mode === 'simulacion';
      const result = await acceptReview(outcome, index, {
        adapter,
        fetchProfile: record.plan.cfg.providers[providerId].fetchProfile,
        simulated,
        transport: captureTransport(transport.current, record.calls),
        saveProfile:
          !simulated && storageOk === true
            ? async (args) => {
                onSave({ providerId, status: 'saving' });
                const id = await profileSaveHook()(args);
                onSave(id === null ? { providerId, status: 'error', args } : { providerId, status: 'saved', idConsulta: id });
                return id;
              }
            : undefined,
        nextPosition: record.summary.attempts.length + 1,
        now: () => Date.now(),
      });
      replaceRecord(providerId, (r) => ({ ...r, summary: { ...r.summary, outcomes: r.summary.outcomes.map((o) => (o === outcome ? result.outcome : o)), attempts: [...r.summary.attempts, ...result.attempts] } }));
    },
    [replaceRecord, onSave],
  );

  const discard = useCallback(
    (providerId: ProviderCode) => {
      const outcome = viewRef.current?.records.find((r) => r.plan.providerId === providerId)?.summary.outcomes.find((o) => o.result === 'requiere_revision');
      if (outcome) replaceRecord(providerId, (r) => ({ ...r, summary: { ...r.summary, outcomes: r.summary.outcomes.map((o) => (o === outcome ? discardReview(o) : o)) } }));
    },
    [replaceRecord],
  );

  const retrySave = useCallback(
    async (providerId: ProviderCode) => {
      const args = failedSaves.current.get(providerId);
      if (!args) return;
      onSave({ providerId, status: 'saving' });
      const id = await profileSaveHook()(args);
      onSave(id === null ? { providerId, status: 'error', args } : { providerId, status: 'saved', idConsulta: id });
    },
    [onSave],
  );

  const reset = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setView(null);
  }, []);

  // Leaving the page stops what is running.
  useEffect(() => () => abort.current?.abort(), []);

  return { view, start, cancel, accept, discard, retrySave, reset };
}
