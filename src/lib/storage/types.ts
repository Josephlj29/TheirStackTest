// Shapes of everything the app keeps in this browser (consultas and lotes) and of the export file.

import type { BatchState, MethodCode, ProviderCode, ResultCode } from '../batch/types';
import type { ConsultaTipo } from '../../providers/types';

export type StoreName = 'consultas' | 'lotes';

/** A record of either store: the numeric `id` is the N.º the screens show; `uid` identifies it across browsers. */
export interface Rec {
  id: number;
  [key: string]: unknown;
}

// ---------- Consultas ----------

/** What a screen hands over to save one live answer. */
export interface SavePayload {
  tipo: ConsultaTipo;
  preset: string | null;
  cuerpo: Record<string, unknown>;
  respuesta: unknown;
  duracionMs: number | null;
  fechaEjecucion: string;
  /** Credits the call charged, when known. */
  creditos?: number | null;
}

export interface SaveResult {
  ok: boolean;
  idConsulta?: number;
  esProcesada?: boolean;
  ofertaCantidad?: number;
  empresaCantidad?: number;
  error?: string;
}

export interface ConsultaRecord extends Rec {
  uid: string;
  tipo: ConsultaTipo;
  proveedor: string | null;
  preset: string | null;
  fechaEjecucion: string;
  registros: number;
  cuerpo: unknown;
  respuesta: unknown;
  duracionMs: number | null;
  creditos: number | null;
  /** Tester name at the time of saving. */
  usuario: string | null;
}

// ---------- Lotes ----------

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

/** One lote as stored: header, records, final results and attempts in a single document. */
export interface LoteRecord extends Rec {
  uid: string;
  nombre: string;
  estado: BatchState;
  esSimulacion: boolean;
  fechaCreacion: string;
  fechaInicio: string | null;
  fechaFin: string | null;
  configuracion: unknown;
  usuario: string | null;
  registros: RegistroGuardado[];
  resultados: ResultadoGuardado[];
  intentos: IntentoGuardado[];
  /** Last attempt number handed out. */
  ultimoIntento: number;
}

// ---------- Export file ----------

export const EXPORT_SCHEMA = 'integra-scraping-test';
export const EXPORT_VERSION = 1;

export interface ExportFile {
  schema: typeof EXPORT_SCHEMA;
  version: number;
  exportadoEn: string;
  usuario: string | null;
  consultas: ConsultaRecord[];
  lotes: LoteRecord[];
}

export type ImportResult = { ok: true; consultas: number; lotes: number; existentes: number } | { ok: false; error: string };

export interface StorageStats {
  consultas: number;
  lotes: number;
  /** Approximate size of the saved data, in bytes. */
  bytes: number;
  /** True while saved data lives only in memory and will not survive a reload. */
  volatile: boolean;
}
