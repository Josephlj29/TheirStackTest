// The shared core of the company and job-offer lookups of the Individual area. Each provider is a small adapter
// (`applicable`, `estimate`, `run`); `runProvider` runs one adapter against a transport and keeps a log of every request
// and answer in memory (for the "Fuente" sheets), and `runAll` runs the adapters one after the other, each independent
// of the others. Nothing here touches the network: the transport is a parameter, so tests pass a fake one.

import type { ConsultaTipo } from '../../providers/types';
import type { ProviderRequest } from '../batch/types';
import type { KeyProviderId } from '../keys/constants';

export type LookupProviderId = KeyProviderId;

export const LOOKUP_PROVIDER_LABEL: Record<LookupProviderId, string> = {
  theirstack: 'TheirStack',
  enrichlayer: 'EnrichLayer',
  crustdata: 'Crustdata',
  peopledatalabs: 'People Data Labs',
  lusha: 'Lusha',
};

/** Providers in the order of the screens. */
export const LOOKUP_PROVIDERS: LookupProviderId[] = ['theirstack', 'enrichlayer', 'crustdata', 'peopledatalabs', 'lusha'];

// ---------- Transport ----------

export interface CallResult {
  status: number;
  body: unknown;
  ms: number;
  header: (name: string) => string | null;
}

/** One request to a provider; the transport adds the route prefix and the credentials. It rejects only when the network fails or the signal aborts. */
export type CallTransport = (providerId: LookupProviderId, request: ProviderRequest, signal?: AbortSignal) => Promise<CallResult>;

export class LookupAborted extends Error {
  constructor() {
    super('aborted');
  }
}

export class NetworkFailure extends Error {
  constructor() {
    super('network');
  }
}

// ---------- Contract of an adapter ----------

export interface Applicable {
  ok: boolean;
  /** Why the provider cannot run with this input, in the tester's words. */
  reason?: string;
}

export interface Estimate {
  min: number;
  max: number;
  /** The provider does not say what a run costs: the credits are known when it ends. */
  unknown?: boolean;
  /** The provider charges by the tariff of the account. */
  accountPriced?: boolean;
  /** One line saying how the run is charged. */
  note?: string;
  /** Requests the run can make at most. */
  requests: number;
}

/** What one call cost: `estimated` when the figure is computed here and the provider did not report it. */
export interface CreditReading {
  credits: number;
  estimated: boolean;
}

export const exact = (credits: number): CreditReading => ({ credits, estimated: false });
export const estimated = (credits: number): CreditReading => ({ credits, estimated: true });

export interface LoggedCall {
  seq: number;
  providerId: LookupProviderId;
  /** What the request was for, in the tester's words ("Buscar la empresa", "Ofertas"). */
  step: string;
  request: ProviderRequest;
  /** HTTP status; null when the call failed before an answer (network, timeout). */
  status: number | null;
  body: unknown;
  ms: number | null;
  credits: number | null;
  creditsEstimated: boolean;
  at: string;
}

export interface LookupContext {
  signal: AbortSignal;
  now: () => number;
  /** One request. A non-2xx status is returned, not thrown; a dead network throws `NetworkFailure`, a stop throws `LookupAborted`. */
  call: (step: string, request: ProviderRequest, credits?: (res: CallResult) => CreditReading | null) => Promise<CallResult>;
}

export type FailureKind = 'key' | 'credits' | 'rate' | 'input' | 'unavailable' | 'other';

export interface ProviderFailure {
  kind: FailureKind;
  status: number | null;
  message: string;
  /** What the tester can do about it. */
  fix: string | null;
  /** The fix is in Configuración: the screen offers the link. */
  settings: boolean;
}

/** What a provider returned that can be saved in the test database. Only the types the database knows are ever drafted. */
export interface SaveDraft {
  tipo: ConsultaTipo;
  cuerpo: Record<string, unknown>;
  respuesta: unknown;
}

export type AdapterOutcome<R> = { outcome: 'found'; data: R; save?: SaveDraft } | { outcome: 'not_found'; reason: string } | { outcome: 'error'; failure: ProviderFailure };

export interface LookupAdapter<I, O, R> {
  id: LookupProviderId;
  applicable: (input: I, options: O) => Applicable;
  estimate: (input: I, options: O) => Estimate;
  run: (input: I, ctx: LookupContext, options: O) => Promise<AdapterOutcome<R>>;
}

// ---------- Failures ----------

/** The failure behind a non-2xx answer, with what the tester can do about it. */
export function failureFromStatus(status: number | null, providerId: LookupProviderId, body?: unknown): ProviderFailure {
  const name = LOOKUP_PROVIDER_LABEL[providerId];
  if (status === null) return { kind: 'unavailable', status, message: `No se pudo conectar con ${name}.`, fix: 'Revisa tu conexión e intenta de nuevo.', settings: false };
  const notConfigured = typeof body === 'object' && body !== null && (body as Record<string, unknown>).error === 'not_configured';
  if (status === 401 || status === 403) {
    return notConfigured
      ? { kind: 'key', status, message: `Falta la clave de ${name}.`, fix: 'Agrégala en Configuración.', settings: true }
      : { kind: 'key', status, message: `${name} rechazó la clave.`, fix: 'Revísala en Configuración.', settings: true };
  }
  if (status === 402) return { kind: 'credits', status, message: `No quedan créditos en ${name}.`, fix: 'Recarga créditos en el panel del proveedor.', settings: false };
  if (status === 429) return { kind: 'rate', status, message: `${name} pide esperar: llegaron demasiadas solicitudes seguidas.`, fix: 'Espera un minuto y vuelve a intentar.', settings: false };
  if (status === 400 || status === 422) return { kind: 'input', status, message: `${name} no aceptó los datos enviados.`, fix: 'Revisa los datos de la empresa y vuelve a intentar.', settings: false };
  if (status >= 500) return { kind: 'unavailable', status, message: `${name} no pudo responder ahora (código ${status}).`, fix: 'Intenta de nuevo en unos minutos.', settings: false };
  return { kind: 'other', status, message: `${name} respondió con un error (código ${status}).`, fix: 'Intenta de nuevo en unos minutos.', settings: false };
}

export const isOk = (res: Pick<CallResult, 'status'>) => res.status >= 200 && res.status < 300;

// ---------- Running ----------

export interface ProviderRun<R> {
  providerId: LookupProviderId;
  /** `skipped`: the provider could not run with this input; `stopped`: the tester stopped the run before it finished. */
  status: 'found' | 'not_found' | 'error' | 'skipped' | 'stopped';
  data: R | null;
  /** Why there is no data: the miss, or why the provider did not run. */
  reason: string | null;
  failure: ProviderFailure | null;
  calls: LoggedCall[];
  /** Credits of every request that was made. */
  credits: number;
  creditsEstimated: boolean;
  /** Time of the requests, in milliseconds. */
  ms: number | null;
  save: SaveDraft | null;
}

export interface RunEnv {
  transport: CallTransport;
  signal: AbortSignal;
  now: () => number;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

function emptyRun<R>(providerId: LookupProviderId, status: ProviderRun<R>['status'], reason: string | null = null): ProviderRun<R> {
  return { providerId, status, data: null, reason, failure: null, calls: [], credits: 0, creditsEstimated: false, ms: null, save: null };
}

/** Runs one adapter: its requests are logged, its failures become a result, and one provider never throws into the next. */
export async function runProvider<I, O, R>(adapter: LookupAdapter<I, O, R>, input: I, options: O, env: RunEnv): Promise<ProviderRun<R>> {
  const id = adapter.id;
  const can = adapter.applicable(input, options);
  if (!can.ok) return emptyRun(id, 'skipped', can.reason ?? 'No puede correr con estos datos.');
  if (env.signal.aborted) return emptyRun(id, 'stopped');

  const calls: LoggedCall[] = [];
  const ctx: LookupContext = {
    signal: env.signal,
    now: env.now,
    call: async (step, request, credits) => {
      if (env.signal.aborted) throw new LookupAborted();
      const seq = calls.length + 1;
      const at = new Date(env.now()).toISOString();
      let res: CallResult;
      try {
        res = await env.transport(id, request, env.signal);
      } catch {
        calls.push({ seq, providerId: id, step, request, status: null, body: null, ms: null, credits: null, creditsEstimated: false, at });
        if (env.signal.aborted) throw new LookupAborted();
        throw new NetworkFailure();
      }
      const reading = credits ? credits(res) : null;
      calls.push({ seq, providerId: id, step, request, status: res.status, body: res.body, ms: res.ms, credits: reading ? reading.credits : null, creditsEstimated: reading?.estimated ?? false, at });
      return res;
    },
  };

  const run = emptyRun<R>(id, 'error');
  try {
    const out = await adapter.run(input, ctx, options);
    if (out.outcome === 'found') {
      run.status = 'found';
      run.data = out.data;
      run.save = out.save ?? null;
    } else if (out.outcome === 'not_found') {
      run.status = 'not_found';
      run.reason = out.reason;
    } else {
      run.failure = out.failure;
    }
  } catch (e) {
    if (e instanceof LookupAborted) run.status = 'stopped';
    else if (e instanceof NetworkFailure) run.failure = failureFromStatus(null, id);
    else run.failure = { kind: 'other', status: null, message: `${LOOKUP_PROVIDER_LABEL[id]} dio una respuesta que no se pudo leer.`, fix: 'Mira la solicitud y la respuesta en Fuente.', settings: false };
  }
  run.calls = calls;
  run.credits = round3(calls.reduce((s, c) => s + (c.credits ?? 0), 0));
  run.creditsEstimated = calls.some((c) => c.creditsEstimated && (c.credits ?? 0) > 0);
  const timed = calls.filter((c) => c.ms !== null);
  run.ms = timed.length === 0 ? null : timed.reduce((s, c) => s + (c.ms ?? 0), 0);
  return run;
}

export interface RunAllHooks<R> {
  onStart?: (providerId: LookupProviderId, index: number, total: number) => void;
  onResult?: (run: ProviderRun<R>) => void;
}

/** Runs the adapters one after the other; each is independent, and the run ends early only when the signal aborts. */
export async function runAll<I, O, R>(adapters: LookupAdapter<I, O, R>[], input: I, options: O, env: RunEnv, hooks: RunAllHooks<R> = {}): Promise<ProviderRun<R>[]> {
  const out: ProviderRun<R>[] = [];
  for (let i = 0; i < adapters.length; i++) {
    if (env.signal.aborted) break;
    hooks.onStart?.(adapters[i].id, i, adapters.length);
    const run = await runProvider(adapters[i], input, options, env);
    out.push(run);
    hooks.onResult?.(run);
  }
  return out;
}

/** The transport of a run: the simulated one in simulation (the live one is never even asked for), the live one otherwise. */
export function chooseCallTransport(mode: 'simulacion' | 'real', sources: { simulated: () => CallTransport; live: CallTransport }): CallTransport {
  return mode === 'simulacion' ? sources.simulated() : sources.live;
}

// ---------- Small readers shared by the adapters ----------

export type Rec = Record<string, unknown>;
export const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
export const rec = (v: unknown): Rec => (isRec(v) ? v : {});
export const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
export const numeric = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const joinText = (...parts: (string | null)[]): string | null => {
  const kept = parts.filter((p): p is string => p !== null && p !== '');
  return kept.length > 0 ? kept.join(', ') : null;
};

/** A link that may be opened from the screen: http or https only. */
export function safeHttpUrl(raw: unknown): string | null {
  const value = text(raw);
  if (!value || value.length > 2000) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Domain of a website address (`https://www.empresa.com/x` to `empresa.com`); null when it is not one. */
export function domainOf(raw: unknown): string | null {
  const value = text(raw);
  if (!value) return null;
  const host = value.toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split(/[/?#:\s]/)[0].replace(/^www\./, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
}

/** Credits of the response header of a provider; null when the header is absent. */
export function headerNumber(res: CallResult, name: string): number | null {
  const raw = res.header(name);
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
