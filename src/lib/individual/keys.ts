// Where the key of a provider comes from, for the "Tuya / Del administrador / Sin clave" label of the Individual area.

import type { ProviderCode } from '../batch/types';
import { PROVIDER_CODES } from '../batch/config';
import type { KeyProviderId } from '../keys/constants';

export type KeyState = 'own' | 'server' | 'none';

export const KEY_STATE_LABEL: Record<KeyState, string> = { own: 'Tuya', server: 'Del administrador', none: 'Sin clave' };

/** The tester's own key wins over the server's, exactly as the local server resolves it. */
export function keyStateOf(id: KeyProviderId, browserKeys: Partial<Record<string, { value: string } | null>>, serverProviders: Partial<Record<string, boolean>>): KeyState {
  if (browserKeys[id]?.value) return 'own';
  return serverProviders[id] === true ? 'server' : 'none';
}

export function keyStates(browserKeys: Partial<Record<string, { value: string } | null>>, serverProviders: Partial<Record<string, boolean>>): Record<ProviderCode, KeyState> {
  return Object.fromEntries(PROVIDER_CODES.map((id) => [id, keyStateOf(id, browserKeys, serverProviders)])) as Record<ProviderCode, KeyState>;
}

/** Whether a key is available for each provider (own or the administrator's). */
export function keyAvailability(states: Record<ProviderCode, KeyState>): Record<ProviderCode, boolean> {
  return Object.fromEntries(PROVIDER_CODES.map((id) => [id, states[id] !== 'none'])) as Record<ProviderCode, boolean>;
}
