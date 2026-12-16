// What the Individual area can look up. Each capability is one entry of this registry: the rail lists it and the work area
// renders it. To add one, build its screen from the shared pieces (`shared.tsx`) and replace its `render` here.

import type { ReactNode } from 'react';
import type { ProviderCode } from '../../lib/batch/types';
import type { KeyState } from '../../lib/individual/keys';
import type { LookupProviderId } from '../../lib/individual/lookup';
import { EmpresaScreen } from './EmpresaScreen';
import { OfertasScreen } from './OfertasScreen';
import { PersonaScreen } from './PersonaScreen';

export type CapabilityId = 'persona' | 'empresa' | 'ofertas';

/** What every capability screen receives from the workspace. */
export interface CapabilityContext {
  /** Where the key of each provider comes from. */
  keyStates: Record<ProviderCode, KeyState>;
  /** Where the key of TheirStack comes from (it offers no person data, so it is not in `keyStates`). */
  theirstackKey: KeyState;
  /** Whether the test database is enabled; null while unknown. */
  storageOk: boolean | null;
  onOpenSettings: () => void;
  /** Set when the tester arrives from the provider selector of Explorar. */
  preselect: { provider: ProviderCode; nonce: number } | null;
}

export interface Capability {
  id: CapabilityId;
  label: string;
  /** One line under the name in the rail. */
  summary: string;
  render: (ctx: CapabilityContext) => ReactNode;
}

/** The key state of every provider that the company and job-offer screens can use. */
export const lookupKeyStates = (ctx: Pick<CapabilityContext, 'keyStates' | 'theirstackKey'>): Record<LookupProviderId, KeyState> => ({ ...ctx.keyStates, theirstack: ctx.theirstackKey });

export const CAPABILITIES: Capability[] = [
  {
    id: 'persona',
    label: 'Persona',
    summary: 'Enriquecer el perfil de una persona',
    render: (ctx) => <PersonaScreen keyStates={ctx.keyStates} storageOk={ctx.storageOk} onOpenSettings={ctx.onOpenSettings} preselect={ctx.preselect} />,
  },
  {
    id: 'empresa',
    label: 'Empresa',
    summary: 'Enriquecer los datos de una empresa',
    render: (ctx) => <EmpresaScreen keyStates={lookupKeyStates(ctx)} storageOk={ctx.storageOk} onOpenSettings={ctx.onOpenSettings} />,
  },
  {
    id: 'ofertas',
    label: 'Ofertas de empleo',
    summary: 'Buscar ofertas de empleo de una empresa',
    render: (ctx) => <OfertasScreen keyStates={lookupKeyStates(ctx)} storageOk={ctx.storageOk} onOpenSettings={ctx.onOpenSettings} />,
  },
];

export function isCapabilityId(value: unknown): value is CapabilityId {
  return CAPABILITIES.some((c) => c.id === value);
}
