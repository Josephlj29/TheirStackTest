// Credit arithmetic shared by the estimate (before a run) and the engine (during it).

import type { MethodDefinition, ProviderAdapter } from './types';

export const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Credits charged for a lookup that returned `candidateCount` people (an estimate where the provider reports no cost). */
export function lookupCredits(m: MethodDefinition, candidateCount: number, fetchProfile: boolean): number {
  const c = m.cost;
  if (candidateCount <= 0) return c.miss;
  if (c.perResult !== undefined) return round3(c.perResult * candidateCount);
  return round3(c.hit + (fetchProfile && c.profileBundled !== null ? c.profileBundled : 0));
}

/** Most credits one lookup request of `leads` leads can charge. */
export function maxRequestCredits(m: MethodDefinition, leads: number, maxCandidates: number, fetchProfile: boolean): number {
  const perLead = m.cost.perResult !== undefined ? m.cost.perResult * maxCandidates : lookupCredits(m, 1, fetchProfile);
  return round3(perLead * leads);
}

/** Whether a hit of this method needs a separate request to get the full profile. */
export function needsSeparateProfile(m: MethodDefinition, fetchProfile: boolean): boolean {
  return fetchProfile && m.cost.profileBundled === null;
}

/** Credits of one lead running one method that finds `candidates` people, including the full profile. */
export function methodCreditsWithProfile(adapter: ProviderAdapter, m: MethodDefinition, candidates: number, fetchProfile: boolean): number {
  return round3(lookupCredits(m, candidates, fetchProfile) + (needsSeparateProfile(m, fetchProfile) ? adapter.profileCost : 0));
}
