// The cascade engine. For every lead and every provider it runs the enabled methods in order (phone, email,
// name + company, name + country), stops at the first confident match, fetches the profile and reports each
// request (attempt) and the final outcome.
//
// Everything outside the engine is injected (`transport`, `now`, `sleep`, `saveProfile`), so tests run it with a fake
// network and a fake clock. Providers run in sequence; inside one provider requests are sequential and paced
// by a sliding window of requests per minute.

import { PROVIDER_CODES } from './config';
import { lookupCredits, maxRequestCredits, round3 } from './cost';
import { decide, shouldContinueAfterReview, type Decision } from './match';
import { maskInText } from './normalize';
import { profileIdentity, profileUrlFromProfile } from './profile';
import type {
  AttemptRecord,
  BatchConfig,
  Candidate,
  ErrorAction,
  Lead,
  LeadOutcome,
  LookupMethod,
  MethodCode,
  MethodDefinition,
  ProviderAdapter,
  ProviderCode,
  ProviderRequest,
  ProviderRunConfig,
  ResultCode,
  Transport,
  TransportResponse,
} from './types';

export type StopReason = 'sin_creditos' | 'tope' | 'clave' | 'cancelado' | 'tarifa' | 'cargo_incierto';

export const STOP_TEXT: Record<StopReason, string> = {
  tarifa: 'No se pudo verificar la tarifa del plan; no se hicieron búsquedas.',
  cargo_incierto: 'Cargo sin confirmar. Se detuvo el proveedor; verifica el consumo en su panel.',
  sin_creditos: 'Se acabaron los créditos de este proveedor.',
  tope: 'Se alcanzó el tope de créditos de este proveedor.',
  clave: 'El servicio no aceptó la clave de este proveedor.',
  cancelado: 'La ejecución se canceló.',
};

export interface ProviderTotals {
  providerId: ProviderCode;
  total: number;
  processed: number;
  credits: number;
  /** True when the credits come from the provider (cost header or balance), not from the price list. */
  creditsMeasured: boolean;
  requests: number;
  stopReason: StopReason | null;
  counts: Record<ResultCode, number>;
}

export type EngineEvent =
  | { type: 'attempt'; record: AttemptRecord }
  | { type: 'outcome'; outcome: LeadOutcome }
  | { type: 'progress'; providerId: ProviderCode; totals: ProviderTotals }
  | { type: 'throttle'; providerId: ProviderCode; seconds: number }
  | { type: 'stopped'; providerId: ProviderCode; reason: StopReason }
  | { type: 'done'; cancelled: boolean };

export interface SaveProfileArgs {
  providerId: ProviderCode;
  idOportunidad: number;
  /** Method that found the person; a LinkedIn lookup must not store the link it was given. */
  method: LookupMethod;
  operationPath: string;
  saveType: ProviderAdapter['profileSaveType'];
  /** Request parameters of the fetch (a profile link or a provider id; never contact data). */
  params: Record<string, unknown>;
  /** The raw profile exactly as the provider returned it. */
  profile: unknown;
  durationMs: number | null;
}

export interface EngineDeps {
  transport: Transport;
  now: () => number;
  /** Waits; resolves early when the signal aborts (cancel). */
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Stores a found profile and returns its `idConsulta`; only called in real runs. */
  saveProfile?: (args: SaveProfileArgs) => Promise<number | null>;
  onEvent?: (event: EngineEvent) => void;
}

export interface RunSummary {
  outcomes: LeadOutcome[];
  attempts: AttemptRecord[];
  providers: Record<ProviderCode, ProviderTotals>;
  cancelled: boolean;
}

export interface RunHandle {
  promise: Promise<RunSummary>;
  pause: () => void;
  resume: () => void;
  cancel: () => void;
}

class Cancelled extends Error {}

class Control {
  paused = false;
  cancelled = false;
  private waiters: (() => void)[] = [];
  readonly abort = new AbortController();

  async gate(): Promise<void> {
    while (this.paused && !this.cancelled) await new Promise<void>((resolve) => this.waiters.push(resolve));
    if (this.cancelled) throw new Cancelled();
  }
  private flush() {
    const list = this.waiters;
    this.waiters = [];
    list.forEach((w) => w());
  }
  pause() {
    this.paused = true;
  }
  resume() {
    this.paused = false;
    this.flush();
  }
  cancel() {
    this.cancelled = true;
    this.abort.abort();
    this.flush();
  }
}

/** Sliding window: at most `rpm` requests in any 60 seconds. */
class Limiter {
  private stamps: number[] = [];
  constructor(
    private rpm: number,
    private deps: EngineDeps,
    private ctl: Control,
  ) {}

  async acquire(): Promise<void> {
    for (;;) {
      const now = this.deps.now();
      this.stamps = this.stamps.filter((t) => t > now - 60_000);
      if (this.stamps.length < this.rpm) {
        this.stamps.push(now);
        return;
      }
      await this.deps.sleep(this.stamps[0] + 60_000 - now, this.ctl.abort.signal);
      await this.ctl.gate();
    }
  }
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += Math.max(1, size)) out.push(list.slice(i, i + Math.max(1, size)));
  return out;
}

function retryAfterMs(resp: TransportResponse): number | null {
  const raw = resp.header('retry-after');
  if (raw === null) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds * 1000, 120_000) : null;
}

const emptyCounts = (): Record<ResultCode, number> => ({ encontrado: 0, requiere_revision: 0, no_encontrado: 0, error: 0, omitido: 0 });

type Sent = { kind: 'ok'; resp: TransportResponse } | { kind: 'fail'; action: ErrorAction; status: number; resp: TransportResponse | null };

interface LeadState {
  lead: Lead;
  attempts: AttemptRecord[];
  done: boolean;
  hadError: boolean;
  found: { method: LookupMethod; decision: Decision; attempt: AttemptRecord } | null;
  review: { method: LookupMethod; decision: Decision; attempt: AttemptRecord } | null;
  note: string | null;
}

interface Sink {
  outcomes: LeadOutcome[];
  attempts: AttemptRecord[];
  totals: Record<ProviderCode, ProviderTotals>;
}

/** Runs every enabled provider over the leads. The returned handle pauses, resumes and cancels the whole run. */
export function runBatch(leads: Lead[], cfg: BatchConfig, adapters: ProviderAdapter[], deps: EngineDeps): RunHandle {
  const ctl = new Control();
  const emit = (e: EngineEvent) => deps.onEvent?.(e);
  const sink: Sink = {
    outcomes: [],
    attempts: [],
    totals: Object.fromEntries(PROVIDER_CODES.map(providerId => [providerId, {providerId,total:0,processed:0,credits:0,creditsMeasured:false,requests:0,stopReason:null,counts:emptyCounts()}])) as Record<ProviderCode,ProviderTotals>,
  };

  const promise = (async (): Promise<RunSummary> => {
    await Promise.resolve();
    const active = adapters.filter((a) => cfg.providers[a.id]?.enabled);
    const accepted = new Set<number>();
    for (const a of active) {
      if (ctl.cancelled) break;
      const start = sink.outcomes.length;
      await new ProviderRun(a, leads, cfg, deps, ctl, sink, emit).run(accepted);
      for (const o of sink.outcomes.slice(start)) if(o.result==='encontrado') accepted.add(o.idOportunidad);
    }
    emit({ type: 'done', cancelled: ctl.cancelled });
    return { outcomes: sink.outcomes, attempts: sink.attempts, providers: sink.totals, cancelled: ctl.cancelled };
  })();

  return { promise, pause: () => ctl.pause(), resume: () => ctl.resume(), cancel: () => ctl.cancel() };
}

class ProviderRun {
  private readonly pc: ProviderRunConfig;
  private readonly simulated: boolean;
  private readonly methods: MethodDefinition[];
  private readonly totals: ProviderTotals;
  private readonly limiter: Limiter | null;
  private readonly exactCost: boolean;
  private readonly usesBalance: boolean;
  private disabled = new Set<LookupMethod>();
  private stop: StopReason | null = null;
  private balanceStart: number | null = null;
  private creditsBase = 0;
  private estimatedSince = 0;
  private quote: number | null = null;
  private lastCheckpointRequests = 0;

  constructor(
    private adapter: ProviderAdapter,
    private leads: Lead[],
    cfg: BatchConfig,
    private deps: EngineDeps,
    private ctl: Control,
    private sink: Sink,
    private emit: (e: EngineEvent) => void,
  ) {
    this.pc = cfg.providers[adapter.id];
    this.simulated = cfg.mode === 'simulacion';
    this.methods = adapter.methods.filter((m) => this.pc.methods.includes(m.code));
    this.totals = sink.totals[adapter.id];
    this.limiter = this.simulated ? null : new Limiter(Math.max(1, this.pc.requestsPerMinute), deps, ctl);
    this.exactCost = adapter.costHeader !== null || !!adapter.billedCredits;
    this.usesBalance = !this.simulated && !this.exactCost && adapter.balanceRequest !== null;
  }

  async run(accepted: ReadonlySet<number>): Promise<void> {
    this.totals.total = this.leads.length;
    this.totals.creditsMeasured = !this.simulated && this.exactCost;
    const chunkSize = Math.max(1, ...this.methods.map((m) => m.batchSize));
    try {
      await this.ctl.gate();
      const pending = this.leads.filter(l=>!accepted.has(l.idOportunidad));
      for (const lead of this.leads.filter(l=>accepted.has(l.idOportunidad))) {
        await this.finalize({lead,attempts:[],done:false,hadError:false,found:null,review:null,note:null},'omitido',{reason:'Otro proveedor ya encontró la ficha.'});
      }
      const eligible=pending.some(l=>this.methods.some(m=>m.applicable(l)));
      if (eligible && this.usesBalance) this.balanceStart = await this.readBalance(true);
      if (eligible && !this.simulated && this.adapter.accountQuote) {
        try {
          const r=await this.deps.transport(this.adapter.id,this.adapter.accountQuote.request);
          this.quote=r.status===200?this.adapter.accountQuote.credits(r.body):null;
        } catch { this.quote=null; }
        if(this.quote===null)this.stopProvider('tarifa');
      }
      for (const chunk of chunks(pending, chunkSize)) await this.processChunk(chunk);
    } catch (e) {
      if (!(e instanceof Cancelled)) throw e;
      this.stopProvider('cancelado');
    }
    await this.finalCheckpoint();
    this.emitProgress();
  }

  // ---------- Credits ----------

  private addCredits(credits: number) {
    if (this.simulated || credits === 0) return;
    this.estimatedSince = round3(this.estimatedSince + credits);
    this.totals.credits = round3(this.creditsBase + this.estimatedSince);
  }

  private wouldExceedCap(extra: number): boolean {
    return !this.simulated && this.pc.creditCap !== null && this.totals.credits + extra > this.pc.creditCap + 1e-9;
  }

  /** Reads the balance (free call). `paced` goes through the limiter; the last read after a cancel does not. */
  private async readBalance(paced: boolean): Promise<number | null> {
    const req = this.adapter.balanceRequest;
    if (!req) return null;
    try {
      if (paced) {
        await this.ctl.gate();
        await this.limiter?.acquire();
      }
      const resp = await this.deps.transport(this.adapter.id, req);
      return resp.status >= 200 && resp.status < 300 ? this.adapter.readBalance(resp.body) : null;
    } catch (e) {
      if (e instanceof Cancelled) throw e;
      return null;
    }
  }

  /** Replaces the estimated credits with what the balance says was really spent. */
  private async checkpoint(paced: boolean) {
    if (!this.usesBalance) return;
    const balance = await this.readBalance(paced);
    this.lastCheckpointRequests = this.totals.requests;
    if (balance === null || this.balanceStart === null) {
      this.totals.creditsMeasured = false;
      return;
    }
    this.creditsBase = round3(Math.max(0, this.balanceStart - balance));
    this.estimatedSince = 0;
    this.totals.credits = this.creditsBase;
    this.totals.creditsMeasured = true;
  }

  private async finalCheckpoint() {
    if (!this.usesBalance || this.totals.requests === 0 || this.totals.requests === this.lastCheckpointRequests) return;
    await this.checkpoint(false);
  }

  // ---------- Events ----------

  private stopProvider(reason: StopReason) {
    if (this.stop) return;
    this.stop = reason;
    this.totals.stopReason = reason;
    this.emit({ type: 'stopped', providerId: this.adapter.id, reason });
  }

  private emitProgress() {
    this.emit({ type: 'progress', providerId: this.adapter.id, totals: { ...this.totals, counts: { ...this.totals.counts } } });
  }

  // ---------- Requests ----------

  private async send(req: ProviderRequest): Promise<Sent> {
    let retries = 0;
    let throttles = 0;
    for (;;) {
      await this.ctl.gate();
      if (this.limiter) await this.limiter.acquire();
      await this.ctl.gate();

      let resp: TransportResponse;
      try {
        resp = await this.deps.transport(this.adapter.id, req);
      } catch {
        if (this.adapter.bundledOnly || ++retries > 2) return { kind: 'fail', action: 'error', status: 0, resp: null };
        await this.deps.sleep(1000 * 2 ** (retries - 1), this.ctl.abort.signal);
        continue;
      }
      this.totals.requests++;
      if (this.usesBalance && this.totals.requests % 10 === 0) await this.checkpoint(true);

      if (resp.status >= 200 && resp.status < 300) {
        const action=this.adapter.validateResponse?.(resp.body);
        return action ? {kind:'fail',action,status:resp.status,resp} : {kind:'ok',resp};
      }
      const action = this.adapter.classifyError(resp.status, resp.body);
      if (action === 'throttle') {
        if (++throttles > 4) return { kind: 'fail', action, status: resp.status, resp };
        const wait = retryAfterMs(resp) ?? Math.min(60_000, 5000 * 2 ** (throttles - 1));
        this.emit({ type: 'throttle', providerId: this.adapter.id, seconds: Math.round(wait / 1000) });
        await this.deps.sleep(wait, this.ctl.abort.signal);
        continue;
      }
      if (action === 'retry') {
        if (++retries > 2) return { kind: 'fail', action, status: resp.status, resp };
        await this.deps.sleep(1000 * 2 ** (retries - 1), this.ctl.abort.signal);
        continue;
      }
      return { kind: 'fail', action, status: resp.status, resp };
    }
  }

  /** Credits of one call from the provider's cost header; null when the provider has none or it is missing. */
  private headerCredits(resp: TransportResponse): number | null {
    if (this.adapter.billedCredits) return this.adapter.billedCredits(resp.body);
    if (!this.adapter.costHeader) return null;
    const raw = resp.header(this.adapter.costHeader);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  // ---------- Per-lead records ----------

  private newAttempt(s: LeadState, method: MethodCode, result: ResultCode, extra: Partial<AttemptRecord> = {}): AttemptRecord {
    const record: AttemptRecord = {
      providerId: this.adapter.id,
      idOportunidad: s.lead.idOportunidad,
      method,
      result,
      position: s.attempts.length + 1,
      candidateCount: 0,
      confidence: null,
      credits: 0,
      creditsEstimated: false,
      durationMs: null,
      httpCode: null,
      errorText: null,
      idConsulta: null,
      profileUrl: null,
      at: new Date(this.deps.now()).toISOString(),
      ...extra,
    };
    s.attempts.push(record);
    return record;
  }

  private async finalize(s: LeadState, result: ResultCode, extra: Partial<LeadOutcome> = {}) {
    s.done = true;
    const credits = round3(s.attempts.reduce((sum, a) => sum + a.credits, 0));
    const outcome: LeadOutcome = {
      providerId: this.adapter.id,
      idOportunidad: s.lead.idOportunidad,
      result,
      method: null,
      confidence: null,
      credits,
      idConsulta: null,
      profileUrl: null,
      profile: null,
      candidates: [],
      reason: s.note,
      manuallyReviewed: false,
      ...extra,
    };
    for (const a of s.attempts) {
      this.sink.attempts.push(a);
      this.emit({ type: 'attempt', record: a });
    }
    this.sink.outcomes.push(outcome);
    this.totals.processed++;
    this.totals.counts[result]++;
    this.emit({ type: 'outcome', outcome });
    this.emitProgress();
  }

  private async finalizeFound(s: LeadState) {
    const found = s.found;
    if (!found?.decision.best) return;
    const cand = found.decision.best.candidate;
    let idConsulta: number | null = null;
    if (!this.simulated && this.deps.saveProfile && cand.profile) {
      const req = this.adapter.buildProfileRequest([cand]);
      idConsulta = await this.deps.saveProfile({
        providerId: this.adapter.id,
        idOportunidad: s.lead.idOportunidad,
        method: found.method,
        operationPath: this.adapter.profileOperationPath,
        saveType: this.adapter.profileSaveType,
        params: (req.method === 'GET' ? req.query : (req.body as Record<string, unknown>)) ?? {},
        profile: cand.profile,
        durationMs: found.attempt.durationMs,
      });
    }
    const carrier = s.attempts.find((a) => a.method === 'perfil' && a.result === 'encontrado') ?? found.attempt;
    carrier.idConsulta = idConsulta;
    await this.finalize(s, 'encontrado', {
      method: found.method,
      confidence: found.decision.confidence,
      idConsulta,
      profileUrl: cand.profileUrl,
      profile: cand.profile,
      reason: found.decision.reason ?? s.note,
    });
  }

  private async finalizeReview(s: LeadState) {
    const review = s.review;
    if (!review?.decision.best) return;
    await this.finalize(s, 'requiere_revision', {
      method: review.method,
      confidence: review.decision.confidence,
      profileUrl: review.decision.best.candidate.profileUrl,
      profile: review.decision.best.candidate.profile,
      candidates: review.decision.scored,
      reason: review.decision.reason,
    });
  }

  /** The cascade ended for this lead without a match (or was cut short): say why. */
  private async finalizeEnd(s: LeadState) {
    if (s.review) return this.finalizeReview(s);
    if(this.adapter.bundledOnly && s.hadError) return this.finalize(s,'error',{reason:this.stop?STOP_TEXT[this.stop]:'El proveedor no confirmó un resultado.'});
    if (this.stop && this.stop !== 'cancelado') return this.finalize(s, 'omitido', { reason: STOP_TEXT[this.stop] });
    if (s.hadError) return this.finalize(s, 'error', { reason: 'No se pudo completar la búsqueda.' });
    const ran = s.attempts.filter((a) => a.result !== 'omitido');
    if (ran.length === 0) {
      const last = s.attempts[s.attempts.length - 1];
      return this.finalize(s, 'omitido', { reason: last?.errorText ?? 'No hay datos para buscar a esta persona.' });
    }
    return this.finalize(s, 'no_encontrado', {});
  }

  // ---------- The cascade ----------

  private async processChunk(items: Lead[]) {
    const states: LeadState[] = items.map((lead) => ({ lead, attempts: [], done: false, hadError: false, found: null, review: null, note: null }));
    for (let mi = 0; mi < this.methods.length; mi++) {
      const method = this.methods[mi];
      if (this.stop || states.every((s) => s.done)) break;
      const runnable: LeadState[] = [];
      for (const s of states.filter((x) => !x.done)) {
        // A one-pass adapter already submitted all enabled identifiers; a miss is final.
        if (this.adapter.bundledOnly && s.attempts.some(a => a.result!=='omitido')) continue;
        if (this.disabled.has(method.code)) this.newAttempt(s, method.code, 'omitido', { errorText: 'Tu plan no incluye esta consulta.' });
        // A lead without a profile link has nothing to say about this step: it leaves no "skipped" attempt behind.
        else if (!method.applicable(s.lead)) {
          if (method.code !== 'linkedin') this.newAttempt(s, method.code, 'omitido', { errorText: 'Sin datos para este método.' });
        }
        else runnable.push(s);
      }
      for (const group of chunks(runnable, method.batchSize)) {
        if (this.stop) break;
        await this.runLookup(method, group, mi);
      }
    }
    for (const s of states) if (!s.done) await this.finalizeEnd(s);
  }

  private remainingMethods(s: LeadState, afterIndex: number): LookupMethod[] {
    return this.methods
      .slice(afterIndex + 1)
      .filter((m) => !this.disabled.has(m.code) && m.applicable(s.lead))
      .map((m) => m.code);
  }

  private async runLookup(method: MethodDefinition, group: LeadState[], methodIndex: number) {
    const fetchProfile = this.pc.fetchProfile;
    const leads = group.map((s) => s.lead);
    const req = method.buildRequest(leads, { fetchProfile, maxCandidates: this.pc.maxCandidates, enabledMethods: this.pc.methods });
    if (this.wouldExceedCap(this.quote ?? maxRequestCredits(method, group.length, this.pc.maxCandidates, fetchProfile))) {
      this.stopProvider('tope');
      return;
    }

    const sent = await this.send(req);
    let body: unknown = null;
    let status = 200;
    let ms: number | null = null;
    let requestCredits: number | null = null;

    if (sent.kind === 'fail') {
      status = sent.status;
      ms = sent.resp?.ms ?? null;
      if (sent.action !== 'miss') {
        this.failGroup(method, group, sent);
        return;
      }
    } else {
      body = sent.resp.body;
      ms = sent.resp.ms;
      requestCredits = this.headerCredits(sent.resp);
    }

    const parsed = sent.kind === 'ok' ? method.parseCandidates(body, leads) : leads.map(() => ({ candidates: [] }));
    const matched = parsed.filter((p) => p.candidates.length > 0).length;
    const attempts: AttemptRecord[] = [];
    group.forEach((s, i) => {
      const n = parsed[i].candidates.length;
      const credits = this.simulated ? 0 : requestCredits !== null ? (group.length===1 ? requestCredits : n>0 && matched>0 ? round3(requestCredits/matched) : 0) : lookupCredits(method,n,fetchProfile);
      const a = this.newAttempt(s, method.code, n > 0 ? 'encontrado' : 'no_encontrado', {
        candidateCount: n,
        credits,
        creditsEstimated: !this.simulated && requestCredits === null,
        durationMs: ms,
        httpCode: status === 200 ? null : status,
      });
      this.addCredits(credits);
      attempts.push(a);
    });

    // Identifier hits that say nothing about who the person is need their profile before they can be judged.
    if (fetchProfile) {
      const pre = group.flatMap((s, i) => {
        const c = parsed[i].candidates[0];
        return c && c.name === null && c.profile === null && (c.profileUrl || c.personId !== null) ? [{ s, cand: c }] : [];
      });
      if (pre.length > 0) await this.fetchProfiles(pre);
    }

    const toFinish: LeadState[] = [];
    group.forEach((s, i) => {
      const attempt = attempts[i];
      const decision = decide(s.lead, method.code, parsed[i].candidates);
      if(decision.best?.candidate.reviewReason) {
        decision.result='requiere_revision';
        decision.reason=decision.best.candidate.reviewReason;
      }
      attempt.result = decision.result;
      attempt.confidence = decision.confidence;
      attempt.profileUrl = decision.best?.candidate.profileUrl ?? null;
      if (decision.result === 'encontrado') {
        s.found = { method: method.code, decision, attempt };
        if (decision.reason) s.note = decision.reason;
        toFinish.push(s);
      } else if (decision.result === 'requiere_revision') {
        if (!s.review || decision.confidence! >= (s.review.decision.confidence ?? 0)) s.review = { method: method.code, decision, attempt };
        if (!shouldContinueAfterReview(method.code, this.remainingMethods(s, methodIndex))) toFinish.push(s);
      }
    });

    // The full profile of the people found, in batches when the provider allows it.
    if (fetchProfile) {
      const post = toFinish.flatMap((s) => {
        const c = s.found?.decision.best?.candidate;
        return s.found && c && c.profile === null && (c.profileUrl || c.personId !== null) ? [{ s, cand: c }] : [];
      });
      if (post.length > 0) await this.fetchProfiles(post);
    }
    for (const s of toFinish) {
      if (s.found) await this.finalizeFound(s);
      else await this.finalizeReview(s);
    }
  }

  /** Records a failed request for every lead of the group and reacts to it. */
  private failGroup(method: MethodDefinition, group: LeadState[], sent: Extract<Sent, { kind: 'fail' }>) {
    const ms = sent.resp?.ms ?? null;
    const measured=sent.resp && this.adapter.billedCredits?.(sent.resp.body);
    const uncertain=!!this.adapter.bundledOnly && (sent.status===0 || sent.status>=500 || sent.status===200 && sent.action==='error');
    const estimated=measured==null && uncertain;
    const charged=this.simulated?0:measured ?? (sent.status===200 && this.adapter.id==='peopledatalabs'?1:0);
    if(uncertain && measured==null) this.totals.creditsMeasured=false;
    this.addCredits(charged);
    const base = { durationMs: ms, httpCode: sent.status || null, credits:charged, creditsEstimated:estimated };
    if(uncertain)this.stopProvider('cargo_incierto');
    if(this.adapter.bundledOnly) for (const s of group) s.hadError=true;
    for (const s of group) {
      switch (sent.action) {
        case 'stop_credits':
          this.newAttempt(s, method.code, 'error', { ...base, errorText: STOP_TEXT.sin_creditos });
          break;
        case 'stop_key':
          this.newAttempt(s, method.code, 'error', { ...base, errorText: STOP_TEXT.clave });
          break;
        case 'disable_method':
          this.newAttempt(s, method.code, 'omitido', { ...base, errorText: 'Tu plan no incluye esta consulta.' });
          break;
        default:
          s.hadError = true;
          this.newAttempt(s, method.code, 'error', {
            ...base,
            errorText: maskInText(
              sent.action === 'throttle' || sent.action === 'retry' ? 'El proveedor no respondió a tiempo; se agotaron los reintentos.' : `El proveedor rechazó la solicitud (código ${sent.status || 'sin respuesta'}).`,
            ),
          });
      }
    }
    if (sent.action === 'stop_credits') this.stopProvider('sin_creditos');
    else if (sent.action === 'stop_key') this.stopProvider('clave');
    else if (sent.action === 'disable_method') this.disabled.add(method.code);
  }

  /** Fetches full profiles, `profileBatchSize` at a time, and merges what they say about the person into the candidates. */
  private async fetchProfiles(items: { s: LeadState; cand: Candidate }[]) {
    for (const batch of chunks(items, this.adapter.profileBatchSize)) {
      if (this.stop) return;
      if (this.wouldExceedCap(this.adapter.profileCost * batch.length)) {
        this.stopProvider('tope');
        return;
      }
      const targets = batch.map((b) => b.cand);
      const sent = await this.send(this.adapter.buildProfileRequest(targets));
      const fail = sent.kind === 'fail' ? sent : null;
      if (fail?.action === 'stop_credits') this.stopProvider('sin_creditos');
      if (fail?.action === 'stop_key') this.stopProvider('clave');

      const raws = sent.kind === 'ok' ? this.adapter.parseProfiles(sent.resp.body, targets) : targets.map(() => null);
      const headerCost = sent.kind === 'ok' ? this.headerCredits(sent.resp) : null;
      const got = raws.filter((r) => r !== null).length;
      batch.forEach(({ s, cand }, i) => {
        const raw = raws[i];
        const credits = this.simulated ? 0 : headerCost !== null ? (got > 0 && raw ? round3(headerCost / got) : 0) : raw ? this.adapter.profileCost : 0;
        const record = this.newAttempt(s, 'perfil', raw ? 'encontrado' : fail && fail.action !== 'miss' ? 'error' : 'no_encontrado', {
          candidateCount: raw ? 1 : 0,
          credits,
          creditsEstimated: !this.simulated && headerCost === null,
          durationMs: sent.resp?.ms ?? null,
          httpCode: fail ? fail.status || null : null,
          profileUrl: cand.profileUrl,
          errorText: fail && fail.action !== 'miss' ? 'No se pudo traer el perfil completo.' : null,
        });
        this.addCredits(credits);
        if (raw) {
          const id = profileIdentity(this.adapter.id, raw);
          cand.profile = raw;
          cand.name = cand.name ?? id.name;
          cand.country = cand.country ?? id.country;
          if (id.companies.length > 0) cand.companies = id.companies;
          cand.headline = cand.headline ?? id.headline;
          cand.profileUrl = cand.profileUrl ?? profileUrlFromProfile(this.adapter.id, raw);
          record.profileUrl = cand.profileUrl;
        } else if (!s.note) {
          s.note = 'No se pudo traer el perfil completo.';
        }
      });
    }
  }
}
