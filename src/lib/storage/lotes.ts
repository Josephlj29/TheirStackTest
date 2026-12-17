// Saved lotes of profile enrichment. A lote is one document: header, records, final results and attempts.
//
// A running lote writes one attempt and one result per lead, thousands of times. Each write changes the document in
// memory and the document is saved to the store at most every few hundred milliseconds (and at once when the state
// changes), so a run never rewrites the whole lote once per attempt.
//
// Only the Integra key, flags, country and segment of each lead are kept: anything that looks like contact data is
// refused or masked here, whatever the screen sent.

import type { BatchState } from '../batch/types';
import { containsContactData, sanitizeEstado, sanitizeIntento, sanitizeRegistros, sanitizeResultado, type IntentoPayload, type RegistrarPayload, type ResultadoPayload } from '../batch/wire';
import { readUserName } from '../keys/store';
import { newUid } from './consultas';
import { getStore, type LocalStore } from './store';
import type { LoteDetalle, LoteItem, LoteRecord } from './types';

/** Days of lotes the list reaches back. */
const LOTE_DIAS = 180;
const SAVE_DELAY_MS = 300;
/** Every lote has at most `MAX_REGISTROS` (5000) records, so the id of a record carries the lote it belongs to. */
const REGISTRO_SPAN = 10_000;

/** Id of a record of a lote: unique across lotes, so a write needs no lote id beside it. */
export const registroId = (idLote: number, posicion: number) => idLote * REGISTRO_SPAN + posicion;
const loteOfRegistro = (idRegistro: number) => Math.floor(idRegistro / REGISTRO_SPAN);

export interface Base {
  ok: boolean;
  error?: string;
}

export interface RegistrarResult extends Base {
  idLote?: number;
  registros?: { idRegistro: number; idOportunidad: number; posicion: number }[];
}

interface Entry {
  rec: LoteRecord;
  dirty: boolean;
  failed: boolean;
  timer?: ReturnType<typeof setTimeout>;
  inflight?: Promise<void>;
}

/** Lotes being written, per store. */
const open = new WeakMap<LocalStore, Map<number, Entry>>();

function entries(store: LocalStore): Map<number, Entry> {
  let m = open.get(store);
  if (!m) open.set(store, (m = new Map()));
  return m;
}

async function persist(store: LocalStore, e: Entry): Promise<void> {
  if (e.timer !== undefined) {
    clearTimeout(e.timer);
    e.timer = undefined;
  }
  if (e.inflight) await e.inflight;
  if (!e.dirty) return;
  e.dirty = false;
  e.inflight = store.put('lotes', e.rec).then(
    () => {
      e.failed = false;
    },
    () => {
      e.failed = true;
      e.dirty = true;
    },
  );
  await e.inflight;
  e.inflight = undefined;
  if (e.dirty && !e.failed) schedule(store, e);
}

function schedule(store: LocalStore, e: Entry) {
  e.dirty = true;
  if (e.timer !== undefined || e.inflight) return;
  e.timer = setTimeout(() => void persist(store, e), SAVE_DELAY_MS);
}

/** Writes every lote that still has pending changes. */
export async function flushLotes(): Promise<void> {
  const store = getStore();
  await Promise.all([...entries(store).values()].map((e) => persist(store, e)));
}

async function entryOf(store: LocalStore, idLote: number): Promise<Entry | null> {
  const known = entries(store).get(idLote);
  if (known) return known;
  const rec = await store.get<LoteRecord>('lotes', idLote);
  if (!rec) return null;
  const e: Entry = { rec, dirty: false, failed: false };
  entries(store).set(idLote, e);
  return e;
}

const nowIso = () => new Date().toISOString();

// ---------- Writes ----------

/** Creates a lote with its records. Contact data in the name, configuration or segments refuses the lote. */
export async function registrarLote(payload: RegistrarPayload): Promise<RegistrarResult> {
  const invalid = { ok: false, error: 'invalid_input' };
  const raw = payload as unknown as Record<string, unknown>;
  const nombre = typeof raw?.nombre === 'string' ? raw.nombre.trim() : '';
  const registros = sanitizeRegistros(raw?.registros);
  const config = raw?.configuracion;
  if (nombre === '' || nombre.length > 80 || /[^\s@]+@[^\s@]+\.[^\s@]{2,}/.test(nombre)) return invalid;
  if (!registros || registros.length === 0 || typeof raw.esSimulacion !== 'boolean') return invalid;
  if (typeof config !== 'object' || config === null || Array.isArray(config) || containsContactData(config)) return invalid;

  const store = getStore();
  try {
    const rec = await store.insert<LoteRecord>('lotes', (id) => ({
      id,
      uid: newUid(),
      nombre,
      estado: 'borrador',
      esSimulacion: raw.esSimulacion as boolean,
      fechaCreacion: nowIso(),
      fechaInicio: null,
      fechaFin: null,
      configuracion: config,
      usuario: readUserName(),
      registros: registros.map((r, i) => ({ ...r, idRegistro: registroId(id, i + 1), posicion: i + 1 })),
      resultados: [],
      intentos: [],
      ultimoIntento: 0,
    }));
    entries(store).set(rec.id, { rec, dirty: false, failed: false });
    return { ok: true, idLote: rec.id, registros: rec.registros.map((r) => ({ idRegistro: r.idRegistro, idOportunidad: r.idOportunidad, posicion: r.posicion })) };
  } catch {
    return { ok: false, error: 'save_failed' };
  }
}

/** Applies a change to the lote a record belongs to; the answer says whether the lote is being kept safely. */
async function change(idRegistro: number, apply: (rec: LoteRecord) => boolean): Promise<Base> {
  const store = getStore();
  try {
    const e = await entryOf(store, loteOfRegistro(idRegistro));
    // Records are stored in position order, so the position in the id finds the record.
    if (!e || e.rec.registros[(idRegistro % REGISTRO_SPAN) - 1]?.idRegistro !== idRegistro) return { ok: false, error: 'not_found' };
    if (!apply(e.rec)) return { ok: false, error: 'invalid_input' };
    schedule(store, e);
    return e.failed ? { ok: false, error: 'save_failed' } : { ok: true };
  } catch {
    return { ok: false, error: 'save_failed' };
  }
}

export async function registrarIntento(payload: IntentoPayload): Promise<Base & { idIntento?: number }> {
  const clean = sanitizeIntento(payload);
  if (!clean) return { ok: false, error: 'invalid_input' };
  let idIntento: number | undefined;
  const res = await change(clean.idRegistro, (rec) => {
    idIntento = ++rec.ultimoIntento;
    rec.intentos.push({ idIntento, ...clean, fecha: nowIso() });
    return true;
  });
  return res.ok ? { ...res, idIntento } : res;
}

/** The final outcome of a lead for a provider; a later one (a manual review) replaces the earlier one. */
export async function registrarResultado(payload: ResultadoPayload): Promise<Base & { idResultado?: number }> {
  const clean = sanitizeResultado(payload);
  if (!clean) return { ok: false, error: 'invalid_input' };
  const res = await change(clean.idRegistro, (rec) => {
    const at = rec.resultados.findIndex((r) => r.idRegistro === clean.idRegistro && r.proveedor === clean.proveedor);
    if (at >= 0) rec.resultados[at] = clean;
    else rec.resultados.push(clean);
    return true;
  });
  return res.ok ? { ...res, idResultado: clean.idRegistro } : res;
}

/** Changes the state of a lote and saves it right away. */
export async function actualizarEstado(idLote: number, estado: BatchState): Promise<Base> {
  const clean = sanitizeEstado({ idLote, estado });
  if (!clean) return { ok: false, error: 'invalid_input' };
  const store = getStore();
  try {
    const e = await entryOf(store, clean.idLote);
    if (!e) return { ok: false, error: 'not_found' };
    e.rec.estado = clean.estado;
    if (clean.estado === 'en_ejecucion' && !e.rec.fechaInicio) e.rec.fechaInicio = nowIso();
    if (clean.estado === 'completado' || clean.estado === 'cancelado') e.rec.fechaFin = nowIso();
    e.dirty = true;
    await persist(store, e);
    return e.failed ? { ok: false, error: 'save_failed' } : { ok: true };
  } catch {
    return { ok: false, error: 'save_failed' };
  }
}

// ---------- Reads ----------

const itemOf = (r: LoteRecord): LoteItem => ({
  idLote: r.id,
  nombre: r.nombre,
  estado: r.estado,
  esSimulacion: r.esSimulacion,
  registros: r.registros.length,
  fechaCreacion: r.fechaCreacion,
  fechaInicio: r.fechaInicio,
  fechaFin: r.fechaFin,
});

/** Saved lotes of the last 180 days, newest first. */
export async function readLotes(): Promise<LoteItem[]> {
  const store = getStore();
  const since = Date.now() - LOTE_DIAS * 86_400_000;
  const found = new Map<number, LoteItem>();
  await store.scan<LoteRecord>('lotes', (r) => {
    found.set(r.id, itemOf(r));
  });
  // A lote being written may be ahead of what the store holds.
  for (const [id, e] of entries(store)) if (found.has(id)) found.set(id, itemOf(e.rec));
  return [...found.values()]
    .filter((l) => !(Date.parse(l.fechaCreacion) < since))
    .sort((a, b) => Date.parse(b.fechaCreacion) - Date.parse(a.fechaCreacion) || b.idLote - a.idLote);
}

/** One lote with its records, final results and attempts. */
export async function readLote(id: number): Promise<LoteDetalle | null> {
  const store = getStore();
  const rec = entries(store).get(id)?.rec ?? (await store.get<LoteRecord>('lotes', id));
  if (!rec) return null;
  return {
    lote: { ...itemOf(rec), configuracion: rec.configuracion },
    registros: [...rec.registros].sort((a, b) => a.posicion - b.posicion),
    resultados: [...rec.resultados],
    intentos: [...rec.intentos].sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha) || a.idIntento - b.idIntento),
  };
}

/** Forgets the lotes being written (after "Borrar todo" or an import). */
export function dropOpenLotes() {
  const store = getStore();
  for (const e of entries(store).values()) if (e.timer !== undefined) clearTimeout(e.timer);
  entries(store).clear();
}
