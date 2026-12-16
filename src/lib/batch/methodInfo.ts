// What a lookup method costs, in the tester's words. Shared by the batch configuration and the Individual area.

import { formatCredits } from './estimate';
import { needsSeparateProfile } from './cost';
import type { MethodDefinition, ProviderAdapter } from './types';

/** "1 cr. si acierta + 1 del perfil completo; sin cargo si no encuentra". Providers that bill by account tariff say so. */
export function methodCostText(adapter: ProviderAdapter, method: MethodDefinition, fetchProfile = true): string {
  if (adapter.accountQuote) return 'según la tarifa de tu cuenta';
  const c = method.cost;
  const base = c.perResult !== undefined ? `${formatCredits(c.perResult)} cr. por resultado` : `${formatCredits(c.hit + (fetchProfile && c.profileBundled ? c.profileBundled : 0))} cr. si acierta`;
  const profile = needsSeparateProfile(method, fetchProfile) && adapter.profileCost > 0 ? ` + ${formatCredits(adapter.profileCost)} del perfil completo` : '';
  const miss = c.miss === 0 ? 'sin cargo si no encuentra' : `${formatCredits(c.miss)} cr. si no encuentra`;
  return `${base}${profile}; ${miss}`;
}

/** What the lead needs for a method, to explain why a method cannot run. */
export const METHOD_NEEDS: Record<MethodDefinition['code'], string> = {
  linkedin: 'la URL de LinkedIn',
  celular: 'el celular',
  email: 'el email',
  nombre_empresa: 'los nombres, el apellido paterno y la empresa',
  nombre_pais: 'los nombres, el apellido paterno y el país',
};
