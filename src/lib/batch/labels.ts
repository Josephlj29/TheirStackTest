// Spanish labels of the batch vocabulary, in the tester's words.

import { PROVIDER_NAMES } from './config';
import type { BatchState, LookupMethod, MethodCode, ProviderCode, ResultCode } from './types';

export const PROVIDER_LABEL: Record<ProviderCode, string> = PROVIDER_NAMES;

export const METHOD_LABEL: Record<MethodCode, string> = {
  linkedin: 'URL de LinkedIn',
  celular: 'Celular',
  email: 'Email',
  nombre_empresa: 'Nombre y empresa',
  nombre_pais: 'Nombre y país',
  perfil: 'Perfil completo',
};

export const LOOKUP_LABEL: Record<LookupMethod, string> = {
  linkedin: 'URL de LinkedIn',
  celular: 'Celular',
  email: 'Email',
  nombre_empresa: 'Nombre y empresa',
  nombre_pais: 'Nombre y país',
};

export const RESULT_LABEL: Record<ResultCode, string> = {
  encontrado: 'Encontrado',
  requiere_revision: 'Requiere revisión',
  no_encontrado: 'No encontrado',
  error: 'Error',
  omitido: 'Omitido',
};

export const STATE_LABEL: Record<BatchState, string> = {
  borrador: 'Borrador',
  en_ejecucion: 'En ejecución',
  pausado: 'Pausado',
  completado: 'Completado',
  cancelado: 'Cancelado',
};

export function isBatchState(v: unknown): v is BatchState {
  return typeof v === 'string' && v in STATE_LABEL;
}
