import { useCallback, useEffect, useRef, useState } from 'react';
import { actualizarEstado, registrarIntento, registrarLote, registrarResultado } from '../../api/batch';
import { getProvider } from '../../providers/registry';
import { loadSpec } from '../openapiCatalog';
import { runBatch, type EngineEvent, type ProviderTotals, type RunHandle } from './engine';
import { profileSaveHook } from './saveHook';
import { liveTransport, realSleep } from './liveTransport';
import { maskEmail, maskPhone } from './normalize';
import { BATCH_ADAPTERS, adapterOf } from './providers';
import { BatchRecorder } from './recorder';
import { acceptReview as acceptReviewLogic, discardReview as discardReviewLogic } from './review';
import { createSimulatedTransport } from './simulate';
import type { AttemptRecord, BatchConfig, Lead, LeadOutcome, MethodCode, ProviderCode, ResultCode, Transport } from './types';

export type RunStatus = 'running' | 'paused' | 'done' | 'cancelled';

export interface LogLine {
  id: number;
  at: string;
  providerId: ProviderCode;
  idOportunidad: number;
  method: MethodCode;
  result: ResultCode;
  credits: number;
  /** What was looked up, with contact data masked. */
  subject: string;
}

export type StorageView =
  | { kind: 'off' }
  | { kind: 'not_configured' }
  | { kind: 'saving'; idLote: number; failures: number }
  | { kind: 'saved'; idLote: number; failures: number }
  | { kind: 'error' };

export interface RunView {
  status: RunStatus;
  name: string;
  cfg: BatchConfig;
  leads: Lead[];
  totals: Record<ProviderCode, ProviderTotals | null>;
  outcomes: LeadOutcome[];
  attempts: AttemptRecord[];
  log: LogLine[];
  startedAt: number;
  endedAt: number | null;
  /** A provider asked to slow down: waiting until `until` (ms since epoch). */
  throttle: { providerId: ProviderCode; until: number } | null;
  storage: StorageView;
}

const LOG_SIZE = 12;
const SPEC_WAIT_MS = 4000;

/** "J. P." from "Juan Pérez": names are not shown in the live log. */
function initials(lead: Lead): string {
  const letter = (s: string) => (s.trim() ? `${s.trim().charAt(0).toUpperCase()}.` : '');
  return [letter(lead.firstName), letter(lead.lastName)].filter(Boolean).join(' ');
}

function subjectOf(lead: Lead | undefined, method: MethodCode): string {
  if (!lead) return '';
  if (method === 'celular') return maskPhone(lead.phone);
  if (method === 'email') return maskEmail(lead.email);
  if (method === 'perfil' || method === 'linkedin') return '';
  return `${initials(lead)}${lead.country ? ` · ${lead.country}` : ''}`;
}

/** The provider's OpenAPI document, or null when it does not load in time (the simulation then uses a plain profile). */
export function specOrNull(id: 'enrichlayer' | 'crustdata') {
  // In simulation, never open a proxied vendor route (even for an OpenAPI document).
  if (!getProvider(id).openApiUrl.startsWith('/specs/')) return Promise.resolve(null);
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), SPEC_WAIT_MS));
  return Promise.race([loadSpec(getProvider(id)).catch(() => null), timeout]);
}

export interface StartArgs {
  name: string;
  cfg: BatchConfig;
  leads: Lead[];
  /** Whether the test database is configured; null while unknown. */
  storageOk: boolean | null;
}

/** Runs a batch and keeps everything the screens show: progress, log, outcomes, storage state, manual review. */
export function useBatchRun(onFinished?: () => void) {
  const [view, setView] = useState<RunView | null>(null);
  const handle = useRef<RunHandle | null>(null);
  const recorder = useRef<BatchRecorder | null>(null);
  const transport = useRef<Transport>(liveTransport);
  const leadsById = useRef<Map<number, Lead>>(new Map());
  const logId = useRef(0);
  const finished = useRef(onFinished);
  finished.current = onFinished;
  // The latest view, for the async handlers below.
  const viewRef = useRef<RunView | null>(null);
  viewRef.current = view;

  const patch = useCallback((fn: (v: RunView) => RunView) => setView((v) => (v ? fn(v) : v)), []);

  const onEvent = useCallback(
    (e: EngineEvent) => {
      switch (e.type) {
        case 'attempt': {
          recorder.current?.recordAttempt(e.record);
          const a = e.record;
          const line: LogLine = {
            id: ++logId.current,
            at: a.at,
            providerId: a.providerId,
            idOportunidad: a.idOportunidad,
            method: a.method,
            result: a.result,
            credits: a.credits,
            subject: subjectOf(leadsById.current.get(a.idOportunidad), a.method),
          };
          patch((v) => ({ ...v, attempts: [...v.attempts, a], log: [line, ...v.log].slice(0, LOG_SIZE) }));
          break;
        }
        case 'outcome':
          recorder.current?.recordOutcome(e.outcome);
          patch((v) => ({ ...v, outcomes: [...v.outcomes, e.outcome] }));
          break;
        case 'progress':
          patch((v) => ({ ...v, totals: { ...v.totals, [e.providerId]: e.totals } }));
          break;
        case 'throttle':
          patch((v) => ({ ...v, throttle: { providerId: e.providerId, until: Date.now() + e.seconds * 1000 } }));
          break;
        case 'stopped':
          break;
        case 'done': {
          const rec = recorder.current;
          patch((v) => ({ ...v, status: e.cancelled ? 'cancelled' : 'done', endedAt: Date.now(), throttle: null }));
          if (rec) {
            rec.setState(e.cancelled ? 'cancelado' : 'completado');
            void rec.flush().then(() => {
              patch((v) => (v.storage.kind === 'saving' ? { ...v, storage: { kind: 'saved', idLote: v.storage.idLote, failures: rec.failures } } : v));
              finished.current?.();
            });
          }
          break;
        }
      }
    },
    [patch],
  );

  const start = useCallback(
    async ({ name, cfg, leads, storageOk }: StartArgs) => {
      const simulated = cfg.mode === 'simulacion';
      leadsById.current = new Map(leads.map((l) => [l.idOportunidad, l]));
      logId.current = 0;

      if (simulated) {
        const [enrichlayer, crustdata] = await Promise.all([cfg.providers.enrichlayer.enabled ? specOrNull('enrichlayer') : null, cfg.providers.crustdata.enabled ? specOrNull('crustdata') : null]);
        transport.current = createSimulatedTransport(leads, cfg.seed, { specs: { enrichlayer, crustdata } });
      } else {
        transport.current = liveTransport;
      }

      let storage: StorageView = { kind: 'off' };
      recorder.current = null;
      const wantsStorage = !simulated || cfg.saveSimulation;
      if (wantsStorage) {
        if (storageOk === true) {
          const created = await BatchRecorder.create(name, cfg, leads, { registrarLote, registrarIntento, registrarResultado, actualizarEstado }, () =>
            patch((v) => (v.storage.kind === 'saving' || v.storage.kind === 'saved' ? { ...v, storage: { ...v.storage, failures: (recorder.current?.failures ?? 0) } } : v)),
          );
          if (created.status === 'ok') {
            recorder.current = created.recorder;
            storage = { kind: 'saving', idLote: created.recorder.idLote, failures: 0 };
          } else storage = created.status === 'not_configured' ? { kind: 'not_configured' } : { kind: 'error' };
        } else storage = { kind: 'not_configured' };
      }

      const empty: Record<ProviderCode, ProviderTotals | null> = { enrichlayer: null, crustdata: null, peopledatalabs:null, lusha:null };
      setView({ status: 'running', name, cfg, leads, totals: empty, outcomes: [], attempts: [], log: [], startedAt: Date.now(), endedAt: null, throttle: null, storage });

      handle.current = runBatch(leads, cfg, BATCH_ADAPTERS, {
        transport: transport.current,
        now: () => Date.now(),
        sleep: realSleep,
        onEvent,
        // Simulated profiles are never saved as if they were real ones.
        ...(simulated || storageOk !== true ? {} : { saveProfile: profileSaveHook() }),
      });
    },
    [onEvent, patch],
  );

  const pause = useCallback(() => {
    handle.current?.pause();
    recorder.current?.setState('pausado');
    patch((v) => (v.status === 'running' ? { ...v, status: 'paused' } : v));
  }, [patch]);

  const resume = useCallback(() => {
    handle.current?.resume();
    recorder.current?.setState('en_ejecucion');
    patch((v) => (v.status === 'paused' ? { ...v, status: 'running' } : v));
  }, [patch]);

  const cancel = useCallback(() => handle.current?.cancel(), []);

  const replaceOutcome = useCallback(
    (next: LeadOutcome, newAttempts: AttemptRecord[]) => {
      recorder.current?.recordOutcome(next);
      newAttempts.forEach((a) => recorder.current?.recordAttempt(a));
      patch((v) => {
        const outcomes = v.outcomes.map((o) => (o.providerId === next.providerId && o.idOportunidad === next.idOportunidad ? next : o));
        const prev = v.totals[next.providerId];
        const old = v.outcomes.find((o) => o.providerId === next.providerId && o.idOportunidad === next.idOportunidad);
        const totals = prev && old ? { ...prev, credits: Math.round((prev.credits + (next.credits - old.credits)) * 1000) / 1000, counts: { ...prev.counts, [old.result]: prev.counts[old.result] - 1, [next.result]: prev.counts[next.result] + 1 } } : prev;
        return { ...v, outcomes, attempts: [...v.attempts, ...newAttempts], totals: { ...v.totals, [next.providerId]: totals } };
      });
    },
    [patch],
  );

  /** Accepts one candidate of a review item; it may fetch the full profile (and use credits). */
  const accept = useCallback(
    async (providerId: ProviderCode, idOportunidad: number, index: number) => {
      const v = viewRef.current;
      const current = v?.outcomes.find((o) => o.providerId === providerId && o.idOportunidad === idOportunidad);
      if (!v || !current) return;
      const result = await acceptReviewLogic(current, index, {
        adapter: adapterOf(providerId),
        fetchProfile: v.cfg.providers[providerId].fetchProfile,
        simulated: v.cfg.mode === 'simulacion',
        transport: transport.current,
        saveProfile: v.cfg.mode === 'real' && v.storage.kind !== 'not_configured' && v.storage.kind !== 'off' ? profileSaveHook() : undefined,
        nextPosition: v.attempts.filter((a) => a.providerId === providerId && a.idOportunidad === idOportunidad).length + 1,
        now: () => Date.now(),
      });
      replaceOutcome(result.outcome, result.attempts);
    },
    [replaceOutcome],
  );

  const discard = useCallback(
    (providerId: ProviderCode, idOportunidad: number) => {
      const current = viewRef.current?.outcomes.find((o) => o.providerId === providerId && o.idOportunidad === idOportunidad);
      if (current) replaceOutcome(discardReviewLogic(current), []);
    },
    [replaceOutcome],
  );

  // Leaving the page cancels what is running.
  useEffect(() => () => handle.current?.cancel(), []);

  const reset = useCallback(() => {
    setView(null);
    handle.current = null;
    recorder.current = null;
  }, []);

  return { view, start, pause, resume, cancel, accept, discard, reset };
}
