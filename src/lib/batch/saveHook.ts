// How a found profile reaches the test database: through `/__guardar`, the same path as the Explorar area.

import { guardarPerfil } from '../../api/batch';
import type { SaveProfileArgs } from './engine';

/** Request parameters stored with a profile: a LinkedIn lookup keeps no profile link, because that link is what the tester typed. */
export function savedParams(a: Pick<SaveProfileArgs, 'method' | 'params'>): Record<string, unknown> {
  if (a.method !== 'linkedin') return a.params;
  const { profile_url: _link, ...rest } = a.params;
  void _link;
  return rest;
}

export function profileSaveHook(): (a: SaveProfileArgs) => Promise<number | null> {
  return (a) =>
    guardarPerfil({
      tipo: a.saveType,
      preset: null,
      cuerpo: { ...savedParams(a), _operacion: a.operationPath },
      respuesta: a.profile,
      duracionMs: a.durationMs,
      fechaEjecucion: new Date().toISOString(),
    });
}
