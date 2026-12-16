// Writes a run to the test database as it happens: the lote and its records first, then every attempt and every
// final outcome, one request at a time and in order. A write that keeps failing is counted, never thrown: the run
// must not stop because the database did.

import type { RegistrarResult } from '../../api/batch';
import type { AttemptRecord, BatchConfig, BatchState, Lead, LeadOutcome } from './types';
import { buildRegistrarPayload, dbMethodCode, urlPerfilOf, type IntentoPayload, type RegistrarPayload, type ResultadoPayload } from './wire';

interface Base {
  ok: boolean;
  error?: string;
}

export interface BatchApi {
  registrarLote: (payload: RegistrarPayload) => Promise<RegistrarResult>;
  registrarIntento: (payload: IntentoPayload) => Promise<Base & { idIntento?: number }>;
  registrarResultado: (payload: ResultadoPayload) => Promise<Base & { idResultado?: number }>;
  actualizarEstado: (idLote: number, estado: BatchState) => Promise<Base>;
}

export type RecorderCreation = { status: 'ok'; recorder: BatchRecorder } | { status: 'not_configured' } | { status: 'error' };

const RETRIES = 2;

export class BatchRecorder {
  /** Writes that failed even after retrying. */
  failures = 0;
  private chain: Promise<void> = Promise.resolve();

  private constructor(
    readonly idLote: number,
    private registros: Map<number, number>,
    private api: BatchApi,
    private onChange?: () => void,
  ) {}

  /** Registers the lote and its records, and marks the lote as running. */
  static async create(nombre: string, cfg: BatchConfig, leads: Lead[], api: BatchApi, onChange?: () => void): Promise<RecorderCreation> {
    const res = await api.registrarLote(buildRegistrarPayload(nombre, cfg, leads));
    if (res.error === 'not_configured') return { status: 'not_configured' };
    if (!res.ok || typeof res.idLote !== 'number' || !res.registros) return { status: 'error' };
    const map = new Map(res.registros.map((r) => [r.idOportunidad, r.idRegistro] as const));
    const recorder = new BatchRecorder(res.idLote, map, api, onChange);
    recorder.setState('en_ejecucion');
    await recorder.flush();
    return { status: 'ok', recorder };
  }

  private enqueue(write: () => Promise<Base>) {
    this.chain = this.chain.then(async () => {
      for (let attempt = 0; attempt <= RETRIES; attempt++) {
        try {
          if ((await write()).ok) return;
        } catch {
          /* retry */
        }
      }
      this.failures++;
      this.onChange?.();
    });
  }

  recordAttempt(a: AttemptRecord) {
    const idRegistro = this.registros.get(a.idOportunidad);
    if (idRegistro === undefined) return;
    const payload: IntentoPayload = {
      idRegistro,
      proveedor: a.providerId,
      // LinkedIn lookups are stored as `perfil` and without their link: see `dbMethodCode`.
      metodo: dbMethodCode(a.method),
      resultado: a.result,
      posicion: a.position,
      candidatos: a.candidateCount,
      confianza: a.confidence,
      credito: a.credits,
      esCreditoEstimado: a.creditsEstimated,
      duracionMs: a.durationMs,
      codigoHttp: a.httpCode,
      errorTexto: a.errorText,
      idConsulta: a.idConsulta,
      urlPerfil: urlPerfilOf(a.method, a.profileUrl),
    };
    this.enqueue(() => this.api.registrarIntento(payload));
  }

  recordOutcome(o: LeadOutcome) {
    const idRegistro = this.registros.get(o.idOportunidad);
    if (idRegistro === undefined) return;
    const payload: ResultadoPayload = {
      idRegistro,
      proveedor: o.providerId,
      resultado: o.result,
      metodo: o.method ? dbMethodCode(o.method) : null,
      confianza: o.confidence,
      credito: o.credits,
      idConsulta: o.idConsulta,
      urlPerfil: urlPerfilOf(o.method, o.profileUrl),
      esRevisadoManual: o.manuallyReviewed,
    };
    this.enqueue(() => this.api.registrarResultado(payload));
  }

  setState(estado: BatchState) {
    this.enqueue(() => this.api.actualizarEstado(this.idLote, estado));
  }

  /** Resolves when everything queued so far has been written (or given up on). */
  flush(): Promise<void> {
    return this.chain;
  }
}
