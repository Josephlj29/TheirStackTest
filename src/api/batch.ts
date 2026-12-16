// Client of the batch endpoints of the dev server (`/__lote`). The storage secret never reaches the browser, and
// no contact data of the leads is ever sent: see `lib/batch/wire.ts` for what travels.

import type { BatchState, MethodCode, ProviderCode, ResultCode } from '../lib/batch/types';
import type { IntentoPayload, RegistrarPayload, ResultadoPayload } from '../lib/batch/wire';
import { storageFetch } from '../lib/keys/fetch';
import { saveSearch, type SavePayload } from './theirstack';

interface Base {
  ok: boolean;
  /** `not_configured` when the test database is not enabled. */
  error?: string;
}

export interface RegistrarResult extends Base {
  idLote?: number;
  registros?: { idRegistro: number; idOportunidad: number; posicion: number }[];
}

export interface LoteItem {
  idLote: number;
  nombre: string;
  estado: BatchState;
  esSimulacion: boolean;
  registros: number;
  fechaCreacion: string;
  fechaInicio: string | null;
  fechaFin: string | null;
}

export interface RegistroGuardado {
  idRegistro: number;
  idOportunidad: number;
  idAlumno: number | null;
  pais: string | null;
  segmento: string | null;
  posicion: number;
  tieneCelular: boolean;
  tieneEmail: boolean;
  tieneNombre: boolean;
  tieneEmpresa: boolean;
}

export interface ResultadoGuardado {
  idRegistro: number;
  proveedor: ProviderCode;
  resultado: ResultCode;
  metodo: MethodCode | null;
  confianza: number | null;
  credito: number;
  idConsulta: number | null;
  urlPerfil: string | null;
  esRevisadoManual: boolean;
}

export interface IntentoGuardado {
  idIntento: number;
  idRegistro: number;
  proveedor: ProviderCode;
  metodo: MethodCode;
  resultado: ResultCode;
  posicion: number;
  candidatos: number;
  confianza: number | null;
  credito: number;
  esCreditoEstimado: boolean;
  duracionMs: number | null;
  codigoHttp: number | null;
  errorTexto: string | null;
  idConsulta: number | null;
  urlPerfil: string | null;
  fecha: string;
}

export interface LoteDetalle {
  lote: LoteItem & { configuracion: unknown };
  registros: RegistroGuardado[];
  resultados: ResultadoGuardado[];
  intentos: IntentoGuardado[];
}

export type LoteList = { status: 'ok'; items: LoteItem[] } | { status: 'not_configured' } | { status: 'error' };
export type LoteOne = { status: 'ok'; detalle: LoteDetalle } | { status: 'not_configured' } | { status: 'error' };

async function post<T extends Base>(path: string, body: unknown): Promise<T> {
  try {
    const res = await storageFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
    const json = (await res.json()) as T;
    if (res.status === 503) return { ...json, ok: false, error: 'not_configured' };
    return json;
  } catch {
    return { ok: false, error: 'network' } as T;
  }
}

export const registrarLote = (payload: RegistrarPayload) => post<RegistrarResult>('/__lote', payload);
export const registrarIntento = (payload: IntentoPayload) => post<Base & { idIntento?: number }>('/__lote/intento', payload);
export const registrarResultado = (payload: ResultadoPayload) => post<Base & { idResultado?: number }>('/__lote/resultado', payload);
export const actualizarEstado = (idLote: number, estado: BatchState) => post<Base>('/__lote/estado', { idLote, estado });

/** Saved lotes of the last 180 days, newest first. */
export async function listarLotes(): Promise<LoteList> {
  try {
    const res = await storageFetch('/__lote', { headers: { Accept: 'application/json' } });
    const json = (await res.json()) as Base & { items?: LoteItem[] };
    if (res.status === 503 || json.error === 'not_configured') return { status: 'not_configured' };
    if (!json.ok || !Array.isArray(json.items)) return { status: 'error' };
    return { status: 'ok', items: json.items };
  } catch {
    return { status: 'error' };
  }
}

export async function obtenerLote(id: number): Promise<LoteOne> {
  try {
    const res = await storageFetch(`/__lote/${id}`, { headers: { Accept: 'application/json' } });
    const json = (await res.json()) as Base & Partial<LoteDetalle>;
    if (res.status === 503 || json.error === 'not_configured') return { status: 'not_configured' };
    if (!json.ok || !json.lote) return { status: 'error' };
    return { status: 'ok', detalle: { lote: json.lote, registros: json.registros ?? [], resultados: json.resultados ?? [], intentos: json.intentos ?? [] } };
  } catch {
    return { status: 'error' };
  }
}

/** Stores a found profile through the same path as the Explorar area (`/__guardar`) and returns its `idConsulta`. */
export async function guardarPerfil(payload: SavePayload): Promise<number | null> {
  const res = await saveSearch(payload);
  return res.ok && typeof res.idConsulta === 'number' ? res.idConsulta : null;
}
