// What travels between the browser and the test database (through the dev server's /__lote routes).
// The payload builders and sanitizers are pure and shared by both sides: the browser builds payloads that carry
// no contact data, and the server cleans whatever arrives again before it reaches the database.

import { maskInText } from './normalize';
import { LOOKUP_METHODS, type BatchConfig, type BatchState, type Lead, type MethodCode, type ProviderCode, type ResultCode } from './types';

import { PROVIDER_CODES as PROVIDERS } from './config';
/** The method catalog of the test database (`T_EnriquecimientoMetodo`) only knows these codes. */
const METHODS: MethodCode[] = [...LOOKUP_METHODS.filter((m) => m !== 'linkedin'), 'perfil'];

/**
 * Code the database stores for a method. A LinkedIn lookup is stored as `perfil` (a profile fetch by link), so the catalog
 * needs no migration; the link itself is never sent (see `urlPerfilOf`).
 */
export function dbMethodCode(method: MethodCode): MethodCode {
  return method === 'linkedin' ? 'perfil' : method;
}

/** Profile link to store with an attempt or result: none for a LinkedIn lookup, whose link is the lead's own identifier. */
export function urlPerfilOf(method: MethodCode | null, url: string | null): string | null {
  return method === 'linkedin' ? null : url;
}
const RESULTS: ResultCode[] = ['encontrado', 'requiere_revision', 'no_encontrado', 'error', 'omitido'];
const STATES: BatchState[] = ['borrador', 'en_ejecucion', 'pausado', 'completado', 'cancelado'];
const COUNTRIES = ['PE', 'CO', 'MX'];

export const MAX_REGISTROS = 5000;
const MAX_SEGMENT = 60;
const MAX_ERROR_TEXT = 300;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]{2,}/;

/** Whether any string inside the value looks like an email or a phone number (7 or more digits in a row once separators are ignored). */
export function containsContactData(value: unknown): boolean {
  if (typeof value === 'string') return EMAIL.test(value) || /\d{7,}/.test(value.replace(/[\s().-]/g, ''));
  if (Array.isArray(value)) return value.some(containsContactData);
  if (typeof value === 'object' && value !== null) return Object.values(value).some(containsContactData);
  return false;
}

/** Free text that may echo contact data (provider errors): emails and numbers are masked, and the length is capped. */
export function scrubText(text: string): string {
  return maskInText(text).slice(0, MAX_ERROR_TEXT);
}

// ---------- Registrar (lote + registros) ----------

export interface RegistroPayload {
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

export interface RegistrarPayload {
  nombre: string;
  esSimulacion: boolean;
  configuracion: Record<string, unknown>;
  registros: RegistroPayload[];
}

function cleanSegment(value: string | null): string | null {
  if (value === null) return null;
  const text = value.trim();
  if (text === '' || containsContactData(text)) return null;
  return text.slice(0, MAX_SEGMENT);
}

/** The configuration as stored with the lote: settings only, no lead data. */
export function configuracionOf(cfg: BatchConfig): Record<string, unknown> {
  return {
    modo: cfg.mode,
    guardarSimulacion: cfg.saveSimulation,
    piloto: cfg.pilot.kind === 'all' ? { tipo: 'todos' } : { tipo: 'primeros', n: cfg.pilot.n },
    semilla: cfg.seed,
    proveedores: Object.fromEntries(
      PROVIDERS.map((id) => {
        const p = cfg.providers[id];
        return [
          id,
          { habilitado: p.enabled, metodos: [...new Set(p.methods.map(dbMethodCode))], perfilCompleto: p.fetchProfile, candidatosMax: p.maxCandidates, topeCreditos: p.creditCap, solicitudesPorMinuto: p.requestsPerMinute },
        ];
      }),
    ),
  };
}

/** The lote and its records: only the Integra key, flags saying which data each lead has, country and segment. */
export function buildRegistrarPayload(nombre: string, cfg: BatchConfig, leads: Lead[]): RegistrarPayload {
  return {
    nombre: nombre.trim().slice(0, 80),
    esSimulacion: cfg.mode === 'simulacion',
    configuracion: configuracionOf(cfg),
    registros: leads.map((l, i) => ({
      idOportunidad: l.idOportunidad,
      idAlumno: l.idAlumno,
      pais: l.country,
      segmento: cleanSegment(l.segment),
      posicion: i + 1,
      tieneCelular: l.phone !== null,
      tieneEmail: l.email !== null,
      tieneNombre: l.firstName !== '' && l.lastName !== '',
      tieneEmpresa: l.company !== '',
    })),
  };
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const intOrNull = (v: unknown): number | null => (isInt(v) ? v : null);

/** Rebuilds the records from whitelisted keys; null when the input is malformed or carries contact data. */
export function sanitizeRegistros(raw: unknown): RegistroPayload[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_REGISTROS) return null;
  const out: RegistroPayload[] = [];
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    if (!isRec(r) || !isInt(r.idOportunidad)) return null;
    if (typeof r.segmento === 'string' && containsContactData(r.segmento)) return null;
    out.push({
      idOportunidad: r.idOportunidad,
      idAlumno: intOrNull(r.idAlumno),
      pais: typeof r.pais === 'string' && COUNTRIES.includes(r.pais) ? r.pais : null,
      segmento: typeof r.segmento === 'string' ? cleanSegment(r.segmento) : null,
      posicion: isInt(r.posicion) && r.posicion >= 1 ? r.posicion : i + 1,
      tieneCelular: r.tieneCelular === true,
      tieneEmail: r.tieneEmail === true,
      tieneNombre: r.tieneNombre === true,
      tieneEmpresa: r.tieneEmpresa === true,
    });
  }
  return out;
}

// ---------- Attempts and results ----------

export interface IntentoPayload {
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
}

export function sanitizeIntento(raw: unknown): IntentoPayload | null {
  if (!isRec(raw) || !isInt(raw.idRegistro)) return null;
  if (!PROVIDERS.includes(raw.proveedor as ProviderCode) || !METHODS.includes(raw.metodo as MethodCode) || !RESULTS.includes(raw.resultado as ResultCode)) return null;
  if (!isInt(raw.posicion) || raw.posicion < 1) return null;
  return {
    idRegistro: raw.idRegistro,
    proveedor: raw.proveedor as ProviderCode,
    metodo: raw.metodo as MethodCode,
    resultado: raw.resultado as ResultCode,
    posicion: raw.posicion,
    candidatos: isInt(raw.candidatos) && raw.candidatos >= 0 ? raw.candidatos : 0,
    confianza: numOrNull(raw.confianza),
    credito: numOrNull(raw.credito) ?? 0,
    esCreditoEstimado: raw.esCreditoEstimado === true,
    duracionMs: intOrNull(raw.duracionMs),
    codigoHttp: intOrNull(raw.codigoHttp),
    errorTexto: typeof raw.errorTexto === 'string' && raw.errorTexto !== '' ? scrubText(raw.errorTexto) : null,
    idConsulta: intOrNull(raw.idConsulta),
    urlPerfil: cleanUrl(raw.urlPerfil),
  };
}

export interface ResultadoPayload {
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

export function sanitizeResultado(raw: unknown): ResultadoPayload | null {
  if (!isRec(raw) || !isInt(raw.idRegistro)) return null;
  if (!PROVIDERS.includes(raw.proveedor as ProviderCode) || !RESULTS.includes(raw.resultado as ResultCode)) return null;
  if (raw.metodo !== null && raw.metodo !== undefined && !METHODS.includes(raw.metodo as MethodCode)) return null;
  return {
    idRegistro: raw.idRegistro,
    proveedor: raw.proveedor as ProviderCode,
    resultado: raw.resultado as ResultCode,
    metodo: (raw.metodo as MethodCode | null | undefined) ?? null,
    confianza: numOrNull(raw.confianza),
    credito: numOrNull(raw.credito) ?? 0,
    idConsulta: intOrNull(raw.idConsulta),
    urlPerfil: cleanUrl(raw.urlPerfil),
    esRevisadoManual: raw.esRevisadoManual === true,
  };
}

export function sanitizeEstado(raw: unknown): { idLote: number; estado: BatchState } | null {
  if (!isRec(raw) || !isInt(raw.idLote) || !STATES.includes(raw.estado as BatchState)) return null;
  return { idLote: raw.idLote, estado: raw.estado as BatchState };
}

/** Public profile links only (http/https), at most 500 characters. */
function cleanUrl(value: unknown): string | null {
  return typeof value === 'string' && /^https?:\/\/\S+$/i.test(value) ? value.slice(0, 500) : null;
}

/** Parameters of SP_LoteEnriquecimientoIntentoRegistrar (PostgREST wants them in lower case). */
export function toIntentoRpc(i: IntentoPayload, user: string): Record<string, unknown> {
  return {
    p_idloteenriquecimientoregistro: i.idRegistro,
    p_codigoproveedor: i.proveedor,
    p_codigometodo: i.metodo,
    p_codigoresultado: i.resultado,
    p_posicion: i.posicion,
    p_candidatocantidad: i.candidatos,
    p_confianza: i.confianza,
    p_creditousado: i.credito,
    p_escreditoestimado: i.esCreditoEstimado,
    p_duracionms: i.duracionMs,
    p_codigohttp: i.codigoHttp,
    p_errortexto: i.errorTexto,
    p_idconsulta: i.idConsulta,
    p_urlperfil: i.urlPerfil,
    p_usuario: user,
  };
}

/** Parameters of SP_LoteEnriquecimientoResultadoRegistrar. */
export function toResultadoRpc(r: ResultadoPayload, user: string): Record<string, unknown> {
  return {
    p_idloteenriquecimientoregistro: r.idRegistro,
    p_codigoproveedor: r.proveedor,
    p_codigoresultado: r.resultado,
    p_codigometodo: r.metodo,
    p_confianza: r.confianza,
    p_creditousado: r.credito,
    p_idconsulta: r.idConsulta,
    p_urlperfil: r.urlPerfil,
    p_esrevisadomanual: r.esRevisadoManual,
    p_usuario: user,
  };
}
