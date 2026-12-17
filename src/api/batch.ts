// Lotes saved in this browser. No contact data of the leads is ever kept: see `lib/batch/wire.ts` for what is stored.

import type { IntentoPayload, RegistrarPayload, ResultadoPayload } from '../lib/batch/wire';
import type { BatchState } from '../lib/batch/types';
import { actualizarEstado as updateState, readLote, readLotes, registrarIntento as recordAttempt, registrarLote as recordLote, registrarResultado as recordResult, type Base, type RegistrarResult } from '../lib/storage/lotes';
import type { LoteDetalle, LoteItem } from '../lib/storage/types';
import { saveSearch, type SavePayload } from './theirstack';

export type { Base, RegistrarResult };
export type { IntentoGuardado, LoteDetalle, LoteItem, RegistroGuardado, ResultadoGuardado } from '../lib/storage/types';

export type LoteList = { status: 'ok'; items: LoteItem[] } | { status: 'error' };
export type LoteOne = { status: 'ok'; detalle: LoteDetalle } | { status: 'error' };

export const registrarLote = (payload: RegistrarPayload): Promise<RegistrarResult> => recordLote(payload);
export const registrarIntento = (payload: IntentoPayload) => recordAttempt(payload);
export const registrarResultado = (payload: ResultadoPayload) => recordResult(payload);
export const actualizarEstado = (idLote: number, estado: BatchState) => updateState(idLote, estado);

/** Saved lotes of the last 180 days, newest first. */
export async function listarLotes(): Promise<LoteList> {
  try {
    return { status: 'ok', items: await readLotes() };
  } catch {
    return { status: 'error' };
  }
}

export async function obtenerLote(id: number): Promise<LoteOne> {
  try {
    const detalle = await readLote(id);
    return detalle ? { status: 'ok', detalle } : { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

/** Stores a found profile through the same path as the Explorar area and returns its `idConsulta`. */
export async function guardarPerfil(payload: SavePayload): Promise<number | null> {
  const res = await saveSearch(payload);
  return res.ok && typeof res.idConsulta === 'number' ? res.idConsulta : null;
}
