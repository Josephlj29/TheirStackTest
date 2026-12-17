export * from './types';
export { saveConsulta, listConsultas, readConsulta, redactConsulta, countRecords, providerOf, CONSULTA_TYPES } from './consultas';
export type { ConsultaItem, ConsultaDetail, ConsultaQuery } from './consultas';
export { registrarLote, registrarIntento, registrarResultado, actualizarEstado, readLotes, readLote, flushLotes, registroId } from './lotes';
export type { Base, RegistrarResult } from './lotes';
export { buildExport, buildLoteExport, importExport, importMessage, storageStats, clearAll, exportFileName, formatBytes } from './exchange';
export { LocalStore, getStore, resetStore } from './store';
export { MemoryBackend } from './backend';
