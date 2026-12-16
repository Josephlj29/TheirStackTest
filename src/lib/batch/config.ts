// Settings of a batch run: defaults, the pilot selection and the checks the tester must pass before running.

import type { BatchConfig, LookupMethod, PilotSize, ProviderCode, ProviderRunConfig } from './types';
import { LOOKUP_METHODS } from './types';

/** Methods each provider can run (Crustdata has no phone lookup). */
export const PROVIDER_METHODS: Record<ProviderCode, LookupMethod[]> = {
  enrichlayer: ['linkedin', 'celular', 'email', 'nombre_empresa', 'nombre_pais'],
  crustdata: ['linkedin', 'email', 'nombre_pais'],
  peopledatalabs: ['linkedin', 'email', 'celular', 'nombre_empresa'],
  lusha: ['linkedin', 'email', 'nombre_empresa'],
};

/** Requests per minute allowed on the providers' entry tiers (EnrichLayer trial: 2; Crustdata starter: 5). */
export const DEFAULT_RPM: Record<ProviderCode, number> = { enrichlayer: 2, crustdata: 5, peopledatalabs: 5, lusha: 5 };

export const PROVIDER_NAMES: Record<ProviderCode, string> = { enrichlayer: 'EnrichLayer', crustdata: 'Crustdata', peopledatalabs: 'People Data Labs', lusha: 'Lusha' };

export const PROVIDER_CODES: ProviderCode[] = ['enrichlayer', 'crustdata', 'peopledatalabs', 'lusha'];

function providerDefaults(id: ProviderCode): ProviderRunConfig {
  return {
    enabled: id === 'enrichlayer' || id === 'crustdata',
    methods: [...PROVIDER_METHODS[id]],
    fetchProfile: true,
    maxCandidates: 3,
    creditCap: null,
    requestsPerMinute: DEFAULT_RPM[id],
  };
}

export function defaultConfig(): BatchConfig {
  return {
    name: '',
    mode: 'simulacion',
    saveSimulation: false,
    pilot: { kind: 'first', n: 10 },
    providers: { enrichlayer: providerDefaults('enrichlayer'), crustdata: providerDefaults('crustdata'), peopledatalabs: providerDefaults('peopledatalabs'), lusha: providerDefaults('lusha') },
    seed: 20260101,
  };
}

export function pilotCount(total: number, pilot: PilotSize): number {
  if (pilot.kind === 'all') return total;
  return Math.max(0, Math.min(total, Math.floor(pilot.n)));
}

/** The leads a run will process: the first N of the sample, or all of them. */
export function selectPilot<T>(items: T[], pilot: PilotSize): T[] {
  return items.slice(0, pilotCount(items.length, pilot));
}

/** Suggested credit cap of a provider: its balance, at most 50. */
export function defaultCreditCap(balance: number | null): number {
  return balance === null ? 50 : Math.max(0, Math.min(50, Math.floor(balance)));
}

export interface ConfigContext {
  /** Whether a key is available for each provider (the server's or the tester's own). */
  keys: Partial<Record<ProviderCode, boolean>>;
}

/** What is missing or wrong before the run can start; an empty list means it can run. */
export function configProblems(cfg: BatchConfig, ctx: ConfigContext): string[] {
  const problems: string[] = [];
  const enabled = PROVIDER_CODES.filter((id) => cfg.providers[id].enabled);
  if (enabled.length === 0) problems.push('Elige al menos un proveedor.');
  if (cfg.pilot.kind === 'first' && !(Number.isInteger(cfg.pilot.n) && cfg.pilot.n >= 1)) problems.push('El tamaño del piloto debe ser de al menos 1 lead.');

  for (const id of enabled) {
    const p = cfg.providers[id];
    const name = PROVIDER_NAMES[id];
    if (p.methods.filter((m) => LOOKUP_METHODS.includes(m)).length === 0) problems.push(`${name}: elige al menos un método de búsqueda.`);
    if (!(p.requestsPerMinute >= 1)) problems.push(`${name}: las solicitudes por minuto deben ser al menos 1.`);
    if (!(Number.isInteger(p.maxCandidates) && p.maxCandidates >= 1 && p.maxCandidates <= 10)) problems.push(`${name}: los candidatos por búsqueda por nombre deben estar entre 1 y 10.`);
    if (cfg.mode === 'real') {
      if (ctx.keys[id] !== true) problems.push(`${name}: falta la clave de acceso para consultas reales. Agrégala en Configuración.`);
      if (!(p.creditCap !== null && p.creditCap > 0)) problems.push(`${name}: define el tope de créditos.`);
    }
  }
  return problems;
}
