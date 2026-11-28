import { useCallback, useState } from 'react';
import type { ProviderDefinition } from '../providers/types';
import { planOf, type PricingPlan } from './pricing';

function storageKey(provider: ProviderDefinition): string {
  return provider.planStorageKey ?? `integra-scraping-test:plan:${provider.id}`;
}

function read(provider: ProviderDefinition): string {
  try {
    const v = localStorage.getItem(storageKey(provider));
    if (v && provider.pricingPlans.some((p) => p.id === v)) return v;
  } catch {
    /* storage unavailable */
  }
  return provider.defaultPlanId;
}

/** Reference plan of one provider, used only to show money estimates; persisted per browser and per provider. */
export function usePlan(provider: ProviderDefinition): [PricingPlan, (id: string) => void] {
  const [id, setId] = useState(() => read(provider));
  const choose = useCallback(
    (next: string) => {
      setId(next);
      try {
        localStorage.setItem(storageKey(provider), next);
      } catch {
        /* storage unavailable */
      }
    },
    [provider],
  );
  return [planOf(provider.pricingPlans, provider.defaultPlanId, id), choose];
}
