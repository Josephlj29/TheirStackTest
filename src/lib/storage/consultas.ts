// Saved consultas: one live answer of a provider with the request that produced it. Contact data is removed before
// anything is written, whatever the screen handed over.

import { professionalData } from '../batch/profileOnePass';
import { readUserName } from '../keys/store';
import { redactContact, redactParams } from '../redact';
import type { ConsultaTipo } from '../../providers/types';
import { getStore } from './store';
import type { ConsultaRecord, SavePayload, SaveResult } from './types';

const SEARCH_TYPES: ConsultaTipo[] = ['jobs', 'companies'];
const PROFILE_TYPES: ConsultaTipo[] = ['enrichlayer.persona', 'enrichlayer.empresa', 'crustdata.persona', 'crustdata.empresa', 'peopledatalabs.persona', 'lusha.persona'];
export const CONSULTA_TYPES: ConsultaTipo[] = [...SEARCH_TYPES, ...PROFILE_TYPES];

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function newUid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

/** Provider that answered: TheirStack for searches, the prefix of the type for profile lookups. */
export function providerOf(tipo: ConsultaTipo): string {
  const dot = tipo.indexOf('.');
  return dot < 0 ? 'theirstack' : tipo.slice(0, dot);
}

/** Number of records an answer holds: the `data` list of a search, a bare list, or 1 for a single profile. */
export function countRecords(respuesta: unknown): number {
  if (Array.isArray(respuesta)) return respuesta.length;
  if (!isRec(respuesta)) return 0;
  return Array.isArray(respuesta.data) ? respuesta.data.length : 1;
}

/** The request and the answer as they are stored: profiles lose personal contact data; PDL and Lusha keep only professional data. */
export function redactConsulta(payload: Pick<SavePayload, 'tipo' | 'cuerpo' | 'respuesta'>): { cuerpo: unknown; respuesta: unknown } {
  if (!PROFILE_TYPES.includes(payload.tipo)) return { cuerpo: payload.cuerpo ?? {}, respuesta: payload.respuesta };
  if (payload.tipo === 'peopledatalabs.persona' || payload.tipo === 'lusha.persona') {
    const lusha = payload.tipo === 'lusha.persona';
    return { cuerpo: { _operacion: lusha ? '/v3/contacts/search' : '/v5/person/enrich' }, respuesta: professionalData(lusha ? 'lusha' : 'peopledatalabs', payload.respuesta) };
  }
  const cuerpo = isRec(payload.cuerpo) ? redactParams(payload.cuerpo) : (payload.cuerpo ?? {});
  return { cuerpo, respuesta: redactContact(payload.respuesta) };
}

/** Saves one live answer in this browser. */
export async function saveConsulta(payload: SavePayload): Promise<SaveResult> {
  const r = payload?.respuesta;
  const isProfile = !!payload && PROFILE_TYPES.includes(payload.tipo);
  // TheirStack answers are objects; profile enrichment of the catalog providers may also be a list.
  const validResponse = typeof r === 'object' && r !== null && (isProfile || !Array.isArray(r));
  if (!payload || !CONSULTA_TYPES.includes(payload.tipo) || !validResponse) return { ok: false, error: 'invalid_input' };

  const { cuerpo, respuesta } = redactConsulta(payload);
  const registros = countRecords(respuesta);
  try {
    const saved = await getStore().insert<ConsultaRecord>('consultas', (id) => ({
      id,
      uid: newUid(),
      tipo: payload.tipo,
      proveedor: providerOf(payload.tipo),
      preset: payload.preset ?? null,
      fechaEjecucion: payload.fechaEjecucion || new Date().toISOString(),
      registros,
      cuerpo,
      respuesta,
      duracionMs: typeof payload.duracionMs === 'number' ? Math.round(payload.duracionMs) : null,
      creditos: typeof payload.creditos === 'number' && Number.isFinite(payload.creditos) ? payload.creditos : null,
      usuario: readUserName(),
    }));
    return {
      ok: true,
      idConsulta: saved.id,
      esProcesada: true,
      ofertaCantidad: payload.tipo === 'jobs' ? registros : 0,
      empresaCantidad: payload.tipo === 'companies' ? registros : 0,
    };
  } catch {
    return { ok: false, error: 'save_failed' };
  }
}

export interface ConsultaItem {
  idConsulta: number;
  tipo: ConsultaTipo;
  proveedor: string | null;
  preset: string | null;
  fechaEjecucion: string;
  registros: number;
  procesada: boolean;
  cuerpo: unknown;
}

export interface ConsultaDetail extends ConsultaItem {
  respuesta: unknown;
  duracionMs: number | null;
}

export interface ConsultaQuery {
  tipo: ConsultaTipo;
  /** Only consultas of this preset; omit for every preset. */
  preset?: string | null;
  dias?: number;
  limite?: number;
}

const itemOf = (r: ConsultaRecord): ConsultaItem => ({
  idConsulta: r.id,
  tipo: r.tipo,
  proveedor: r.proveedor,
  preset: r.preset,
  fechaEjecucion: r.fechaEjecucion,
  registros: r.registros,
  procesada: true,
  cuerpo: r.cuerpo,
});

/** Saved consultas of one type (and preset), newest first. Answers are not loaded into the list. */
export async function listConsultas(q: ConsultaQuery): Promise<ConsultaItem[]> {
  const since = Date.now() - (q.dias ?? 90) * 86_400_000;
  const limit = Math.min(Math.max(q.limite ?? 20, 1), 100);
  const items: ConsultaItem[] = [];
  await getStore().scan<ConsultaRecord>('consultas', (r) => {
    if (r.tipo !== q.tipo || (q.preset && r.preset !== q.preset)) return;
    const at = Date.parse(r.fechaEjecucion);
    if (Number.isFinite(at) && at < since) return;
    items.push(itemOf(r));
  });
  return items.sort((a, b) => Date.parse(b.fechaEjecucion) - Date.parse(a.fechaEjecucion) || b.idConsulta - a.idConsulta).slice(0, limit);
}

export async function readConsulta(id: number): Promise<ConsultaDetail | null> {
  const r = await getStore().get<ConsultaRecord>('consultas', id);
  return r ? { ...itemOf(r), respuesta: r.respuesta, duracionMs: r.duracionMs } : null;
}
