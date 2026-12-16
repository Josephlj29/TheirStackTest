// Runs the plan of the Individual area: one engine run after the other, each with its own single-provider configuration.
// The engine is not touched: a thin wrapper around the transport remembers every request and answer in memory (for the
// "Fuente" sheets), and a rate window shared by all the runs of a provider keeps the requests-per-minute of its plan.

import { runBatch, type RunSummary, type SaveProfileArgs } from '../batch/engine';
import { createSimulatedTransport, type SimulationOptions } from '../batch/simulate';
import { BATCH_ADAPTERS } from '../batch/providers';
import type { AttemptRecord, Lead, ProviderCode, ProviderRequest, RunMode, Transport } from '../batch/types';
import type { RunPlan } from './planner';

/** One call the transport made. The credentials are added below the transport, so they can never be here. */
export interface CapturedCall {
  seq: number;
  providerId: ProviderCode;
  request: ProviderRequest;
  /** HTTP status; null when the call failed before an answer (network, timeout). */
  status: number | null;
  /** Raw body of the answer. */
  body: unknown;
  ms: number | null;
  at: string;
}

/** Wraps a transport so that every call is appended to `log`; the wrapped transport behaves exactly as before. */
export function captureTransport(inner: Transport, log: CapturedCall[], clock: () => number = () => Date.now()): Transport {
  return async (providerId, request) => {
    const at = new Date(clock()).toISOString();
    const seq = log.length + 1;
    try {
      const response = await inner(providerId, request);
      log.push({ seq, providerId, request, status: response.status, body: response.body, ms: response.ms, at });
      return response;
    } catch (error) {
      log.push({ seq, providerId, request, status: null, body: null, ms: null, at });
      throw error;
    }
  };
}

/** Sliding window of requests per minute, shared by every run of a provider. */
export class RateWindow {
  private stamps = new Map<ProviderCode, number[]>();
  constructor(
    private rpm: (providerId: ProviderCode) => number,
    private now: () => number,
    private sleep: (ms: number, signal?: AbortSignal) => Promise<void>,
  ) {}

  async acquire(providerId: ProviderCode, signal?: AbortSignal): Promise<void> {
    for (;;) {
      if (signal?.aborted) return;
      const now = this.now();
      const stamps = (this.stamps.get(providerId) ?? []).filter((t) => t > now - 60_000);
      if (stamps.length < Math.max(1, this.rpm(providerId))) {
        stamps.push(now);
        this.stamps.set(providerId, stamps);
        return;
      }
      this.stamps.set(providerId, stamps);
      await this.sleep(stamps[0] + 60_000 - now, signal);
    }
  }
}

export interface RunRecord {
  plan: RunPlan;
  summary: RunSummary;
  calls: CapturedCall[];
  startedAt: number;
  endedAt: number;
}

export type SaveEvent = { providerId: ProviderCode; status: 'saving' } | { providerId: ProviderCode; status: 'saved'; idConsulta: number } | { providerId: ProviderCode; status: 'error'; args: SaveProfileArgs };

export interface ExecuteOptions {
  lead: Lead;
  plans: RunPlan[];
  /** Where the answers come from; the simulated transport never reaches a provider. */
  transport: Transport;
  /** True in simulation: no pacing and nothing is saved. */
  simulated: boolean;
  signal: AbortSignal;
  now: () => number;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Stores a found profile (real runs only). Only the first profile of each provider is stored. */
  saveProfile?: (args: SaveProfileArgs) => Promise<number | null>;
  onStart?: (plan: RunPlan, index: number, total: number) => void;
  onRecord?: (record: RunRecord) => void;
  onSave?: (event: SaveEvent) => void;
}

/** The transport of a run: the simulated one in simulation (the live one is never even asked for), the live one otherwise. */
export function chooseTransport(mode: RunMode, sources: { simulated: () => Transport; live: Transport }): Transport {
  return mode === 'simulacion' ? sources.simulated() : sources.live;
}

/** Simulated transport over the person alone: the fictional answers follow what the tester typed. */
export function simulatedTransportFor(lead: Lead, seed: number, options: SimulationOptions = {}): Transport {
  return createSimulatedTransport([lead], seed, options);
}

/** Runs the plans one after the other; stops between runs (and inside the current one) when the signal aborts. */
export async function executePlans(options: ExecuteOptions): Promise<RunRecord[]> {
  const { lead, plans, simulated, signal, now, sleep } = options;
  const rate = simulated ? null : new RateWindow((id) => plans.find((p) => p.providerId === id)?.cfg.providers[id].requestsPerMinute ?? 1, now, sleep);
  const records: RunRecord[] = [];
  const storedFor = new Set<ProviderCode>();

  const saveProfile = !simulated && options.saveProfile
    ? async (args: SaveProfileArgs): Promise<number | null> => {
        if (storedFor.has(args.providerId)) return null;
        storedFor.add(args.providerId);
        options.onSave?.({ providerId: args.providerId, status: 'saving' });
        const id = await options.saveProfile!(args);
        options.onSave?.(id === null ? { providerId: args.providerId, status: 'error', args } : { providerId: args.providerId, status: 'saved', idConsulta: id });
        return id;
      }
    : undefined;

  for (let i = 0; i < plans.length; i++) {
    if (signal.aborted) break;
    const plan = plans[i];
    const adapter = BATCH_ADAPTERS.find((a) => a.id === plan.providerId)!;
    options.onStart?.(plan, i, plans.length);

    const calls: CapturedCall[] = [];
    const paced: Transport = rate
      ? async (providerId, request) => {
          // The free reads of the balance and the tariff are not searches: the engine paces them itself.
          if (!isFreeRead(request.path)) {
            await rate.acquire(providerId, signal);
            // The wait ended because the tester stopped the search: nothing more goes out.
            if (signal.aborted) throw new Error('cancelled');
          }
          return options.transport(providerId, request);
        }
      : options.transport;
    const startedAt = now();
    const handle = runBatch([lead], plan.cfg, [adapter], { transport: captureTransport(paced, calls, now), now, sleep, ...(saveProfile ? { saveProfile } : {}) });
    const onAbort = () => handle.cancel();
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) handle.cancel();
    let summary: RunSummary;
    try {
      summary = await handle.promise;
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
    const record: RunRecord = { plan, summary, calls, startedAt, endedAt: now() };
    records.push(record);
    options.onRecord?.(record);
  }
  return records;
}

// ---------- Reading the records ----------

const FREE_READ = /(credit-balance|account\/credits|account\/usage)$/;

/** Free calls that read a balance or a tariff: they carry no data about the person. */
export function isFreeRead(path: string): boolean {
  return FREE_READ.test(path);
}

/** Calls that carry data (lookups and profile fetches), without the free balance and tariff reads. */
export function dataCalls(calls: CapturedCall[]): CapturedCall[] {
  const real = calls.filter((c) => !isFreeRead(c.request.path));
  // A request the engine repeated (throttled or failed, then retried) counts once: its last answer.
  return real.filter((c, i) => !(i + 1 < real.length && JSON.stringify(real[i + 1].request) === JSON.stringify(c.request) && (c.status === null || c.status === 429 || c.status >= 500)));
}

/** The attempt of the engine that belongs to each data call, in order; undefined where the two lists do not line up. */
export function attemptsByCall(calls: CapturedCall[], attempts: AttemptRecord[]): (AttemptRecord | undefined)[] {
  const data = dataCalls(calls);
  const made = attempts.filter((a) => a.result !== 'omitido' || a.httpCode !== null);
  return data.map((_, i) => (data.length === made.length ? made[i] : undefined));
}
