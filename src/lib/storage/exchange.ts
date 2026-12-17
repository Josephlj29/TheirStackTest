// Export, import, size and clearing of everything saved in this browser.

import { PROVIDER_CODES } from '../batch/config';
import { LOOKUP_METHODS, type BatchState, type MethodCode, type ProviderCode, type ResultCode } from '../batch/types';
import { containsContactData } from '../batch/wire';
import { readUserName } from '../keys/store';
import { CONSULTA_TYPES, redactConsulta } from './consultas';
import { dropOpenLotes, flushLotes } from './lotes';
import { getStore } from './store';
import { EXPORT_SCHEMA, EXPORT_VERSION, type ConsultaRecord, type ExportFile, type ImportResult, type IntentoGuardado, type LoteRecord, type RegistroGuardado, type ResultadoGuardado, type StorageStats } from './types';

const STATES: BatchState[] = ['borrador', 'en_ejecucion', 'pausado', 'completado', 'cancelado'];
const RESULTS: ResultCode[] = ['encontrado', 'requiere_revision', 'no_encontrado', 'error', 'omitido'];
/** The codes a lote stores for a method: a LinkedIn lookup is stored as `perfil` (see `dbMethodCode`). */
const METHODS: MethodCode[] = [...LOOKUP_METHODS.filter((m) => m !== 'linkedin'), 'perfil'];

// ---------- Export ----------

/** Name of the export file: `integra-scraping-test-AAAA-MM-DD.json`, with the date of the browser's own calendar. */
export function exportFileName(date: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `integra-scraping-test-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.json`;
}

async function all<T extends { id: number }>(name: 'consultas' | 'lotes'): Promise<T[]> {
  const out: T[] = [];
  await getStore().scan<T>(name, (r) => {
    out.push(r);
  });
  return out.sort((a, b) => a.id - b.id);
}

/** Everything saved in this browser, as one document. */
export async function buildExport(): Promise<ExportFile> {
  await flushLotes();
  const [consultas, lotes] = await Promise.all([all<ConsultaRecord>('consultas'), all<LoteRecord>('lotes')]);
  return { schema: EXPORT_SCHEMA, version: EXPORT_VERSION, exportadoEn: new Date().toISOString(), usuario: readUserName(), consultas, lotes };
}

/** One lote as an export document of its own (same format, so it imports like the full one). */
export async function buildLoteExport(idLote: number): Promise<ExportFile | null> {
  await flushLotes();
  const lote = await getStore().get<LoteRecord>('lotes', idLote);
  if (!lote) return null;
  const wanted = new Set<number>();
  for (const r of lote.resultados) if (r.idConsulta !== null) wanted.add(r.idConsulta);
  for (const i of lote.intentos) if (i.idConsulta !== null) wanted.add(i.idConsulta);
  const consultas = (await all<ConsultaRecord>('consultas')).filter((c) => wanted.has(c.id));
  return { schema: EXPORT_SCHEMA, version: EXPORT_VERSION, exportadoEn: new Date().toISOString(), usuario: readUserName(), consultas, lotes: [lote] };
}

// ---------- Import ----------

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const int = (v: unknown): number | null => (isInt(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const link = (v: unknown): string | null => (typeof v === 'string' && /^https?:\/\/\S+$/i.test(v) ? v.slice(0, 500) : null);

function parseConsulta(raw: unknown): ConsultaRecord | null {
  if (!isRec(raw) || !isInt(raw.id) || typeof raw.uid !== 'string' || raw.uid === '') return null;
  const tipo = CONSULTA_TYPES.find((t) => t === raw.tipo);
  if (!tipo || typeof raw.respuesta !== 'object' || raw.respuesta === null || typeof raw.fechaEjecucion !== 'string') return null;
  // A file edited by hand must not bring contact data back in.
  const { cuerpo, respuesta } = redactConsulta({ tipo, cuerpo: isRec(raw.cuerpo) ? raw.cuerpo : {}, respuesta: raw.respuesta });
  return {
    id: raw.id,
    uid: raw.uid,
    tipo,
    proveedor: str(raw.proveedor),
    preset: str(raw.preset),
    fechaEjecucion: raw.fechaEjecucion,
    registros: int(raw.registros) ?? 0,
    cuerpo,
    respuesta,
    duracionMs: int(raw.duracionMs),
    creditos: num(raw.creditos),
    usuario: str(raw.usuario),
  };
}

function parseRegistro(raw: unknown): RegistroGuardado | null {
  if (!isRec(raw) || !isInt(raw.idRegistro) || !isInt(raw.idOportunidad) || !isInt(raw.posicion)) return null;
  const segmento = str(raw.segmento);
  if (segmento !== null && containsContactData(segmento)) return null;
  return {
    idRegistro: raw.idRegistro,
    idOportunidad: raw.idOportunidad,
    idAlumno: int(raw.idAlumno),
    pais: str(raw.pais),
    segmento,
    posicion: raw.posicion,
    tieneCelular: raw.tieneCelular === true,
    tieneEmail: raw.tieneEmail === true,
    tieneNombre: raw.tieneNombre === true,
    tieneEmpresa: raw.tieneEmpresa === true,
  };
}

function parseResultado(raw: unknown): ResultadoGuardado | null {
  if (!isRec(raw) || !isInt(raw.idRegistro)) return null;
  if (!PROVIDER_CODES.includes(raw.proveedor as ProviderCode) || !RESULTS.includes(raw.resultado as ResultCode)) return null;
  if (raw.metodo !== null && raw.metodo !== undefined && !METHODS.includes(raw.metodo as MethodCode)) return null;
  return {
    idRegistro: raw.idRegistro,
    proveedor: raw.proveedor as ProviderCode,
    resultado: raw.resultado as ResultCode,
    metodo: (raw.metodo as MethodCode | null | undefined) ?? null,
    confianza: num(raw.confianza),
    credito: num(raw.credito) ?? 0,
    idConsulta: int(raw.idConsulta),
    urlPerfil: link(raw.urlPerfil),
    esRevisadoManual: raw.esRevisadoManual === true,
  };
}

function parseIntento(raw: unknown): IntentoGuardado | null {
  if (!isRec(raw) || !isInt(raw.idIntento) || !isInt(raw.idRegistro) || !isInt(raw.posicion) || typeof raw.fecha !== 'string') return null;
  if (!PROVIDER_CODES.includes(raw.proveedor as ProviderCode) || !METHODS.includes(raw.metodo as MethodCode) || !RESULTS.includes(raw.resultado as ResultCode)) return null;
  const error = str(raw.errorTexto);
  return {
    idIntento: raw.idIntento,
    idRegistro: raw.idRegistro,
    proveedor: raw.proveedor as ProviderCode,
    metodo: raw.metodo as MethodCode,
    resultado: raw.resultado as ResultCode,
    posicion: raw.posicion,
    candidatos: int(raw.candidatos) ?? 0,
    confianza: num(raw.confianza),
    credito: num(raw.credito) ?? 0,
    esCreditoEstimado: raw.esCreditoEstimado === true,
    duracionMs: int(raw.duracionMs),
    codigoHttp: int(raw.codigoHttp),
    errorTexto: error !== null && containsContactData(error) ? null : error,
    idConsulta: int(raw.idConsulta),
    urlPerfil: link(raw.urlPerfil),
    fecha: raw.fecha,
  };
}

function parseList<T>(raw: unknown, parse: (r: unknown) => T | null): T[] | null {
  if (!Array.isArray(raw)) return null;
  const out: T[] = [];
  for (const r of raw) {
    const p = parse(r);
    if (p === null) return null;
    out.push(p);
  }
  return out;
}

function parseLote(raw: unknown): LoteRecord | null {
  if (!isRec(raw) || !isInt(raw.id) || typeof raw.uid !== 'string' || raw.uid === '') return null;
  if (typeof raw.nombre !== 'string' || !STATES.includes(raw.estado as BatchState) || typeof raw.esSimulacion !== 'boolean' || typeof raw.fechaCreacion !== 'string') return null;
  if (containsContactData(raw.configuracion) || /[^\s@]+@[^\s@]+\.[^\s@]{2,}/.test(raw.nombre)) return null;
  const registros = parseList(raw.registros, parseRegistro);
  const resultados = parseList(raw.resultados, parseResultado);
  const intentos = parseList(raw.intentos, parseIntento);
  if (!registros || !resultados || !intentos) return null;
  return {
    id: raw.id,
    uid: raw.uid,
    nombre: raw.nombre.slice(0, 80),
    estado: raw.estado as BatchState,
    esSimulacion: raw.esSimulacion,
    fechaCreacion: raw.fechaCreacion,
    fechaInicio: str(raw.fechaInicio),
    fechaFin: str(raw.fechaFin),
    configuracion: isRec(raw.configuracion) ? raw.configuracion : {},
    usuario: str(raw.usuario),
    registros,
    resultados,
    intentos,
    ultimoIntento: Math.max(0, ...intentos.map((i) => i.idIntento)),
  };
}

const BAD_FILE = 'Este archivo no es una exportación de Integra Scraping Test. Elige un archivo que hayas exportado desde aquí.';

/**
 * Merges an export file into this browser. A record that is already saved (same `uid`) is skipped; new ones take the
 * next free number here, and the consultas a lote points to follow their new numbers.
 */
export async function importExport(text: string): Promise<ImportResult> {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { ok: false, error: BAD_FILE };
  }
  if (!isRec(doc) || doc.schema !== EXPORT_SCHEMA || !isInt(doc.version)) return { ok: false, error: BAD_FILE };
  if (doc.version > EXPORT_VERSION) return { ok: false, error: 'Este archivo se exportó con una versión más nueva de la herramienta. Actualiza la página e inténtalo de nuevo.' };
  if (doc.version < 1) return { ok: false, error: BAD_FILE };
  const consultas = parseList(doc.consultas, parseConsulta);
  const lotes = parseList(doc.lotes, parseLote);
  if (!consultas || !lotes) return { ok: false, error: 'El archivo tiene datos con un formato que no se reconoce. No se importó nada.' };

  const store = getStore();
  try {
    await flushLotes();
    const known = { consultas: new Map<string, number>(), lotes: new Set<string>() };
    await store.scan<ConsultaRecord>('consultas', (r) => {
      known.consultas.set(r.uid, r.id);
    });
    await store.scan<LoteRecord>('lotes', (r) => {
      known.lotes.add(r.uid);
    });

    const added = { consultas: 0, lotes: 0 };
    let existentes = 0;
    /** Number a consulta has in the file → number it has here. */
    const renumbered = new Map<number, number>();
    for (const c of [...consultas].sort((a, b) => a.id - b.id)) {
      const there = known.consultas.get(c.uid);
      if (there !== undefined) {
        renumbered.set(c.id, there);
        existentes++;
        continue;
      }
      const saved = await store.insert<ConsultaRecord>('consultas', (id) => ({ ...c, id }));
      known.consultas.set(c.uid, saved.id);
      renumbered.set(c.id, saved.id);
      added.consultas++;
    }
    const relink = (id: number | null) => (id === null ? null : (renumbered.get(id) ?? null));
    for (const l of [...lotes].sort((a, b) => a.id - b.id)) {
      if (known.lotes.has(l.uid)) {
        existentes++;
        continue;
      }
      await store.insert<LoteRecord>('lotes', (id) => ({
        ...l,
        id,
        resultados: l.resultados.map((r) => ({ ...r, idConsulta: relink(r.idConsulta) })),
        intentos: l.intentos.map((i) => ({ ...i, idConsulta: relink(i.idConsulta) })),
      }));
      known.lotes.add(l.uid);
      added.lotes++;
    }
    return { ok: true, consultas: added.consultas, lotes: added.lotes, existentes };
  } catch {
    return { ok: false, error: 'No se pudo guardar lo importado en este navegador. Puede que no quede espacio.' };
  }
}

/** The message shown after a successful import. */
export function importMessage(r: Extract<ImportResult, { ok: true }>): string {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return `Se importaron ${n(r.consultas, 'consulta', 'consultas')} y ${n(r.lotes, 'lote', 'lotes')}; ${r.existentes} ya ${r.existentes === 1 ? 'existía' : 'existían'}.`;
}

// ---------- Size and clearing ----------

export async function storageStats(): Promise<StorageStats> {
  const store = getStore();
  await flushLotes();
  let bytes = 0;
  const size = (r: unknown) => {
    try {
      bytes += JSON.stringify(r).length;
    } catch {
      /* not measurable: left out of the estimate */
    }
  };
  await store.scan('consultas', size);
  await store.scan('lotes', size);
  const [consultas, lotes, volatile] = await Promise.all([store.count('consultas'), store.count('lotes'), store.isVolatile()]);
  return { consultas, lotes, bytes, volatile };
}

export async function clearAll(): Promise<{ ok: boolean }> {
  try {
    dropOpenLotes();
    await getStore().clear();
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/** "1,2 MB", "340 KB": the size of the saved data in words. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('es-PE', { maximumFractionDigits: 1 })} MB`;
}
