// Cost and time estimate of a batch, per provider, before anything runs.

import { hasUsdPrice, usdPerCredit, type PricingPlan } from '../pricing';
import { methodCreditsWithProfile, needsSeparateProfile, round3 } from './cost';
import type { Lead, MethodDefinition, ProviderAdapter, ProviderCode, ProviderRunConfig } from './types';

export interface ProviderEstimate {
  providerId: ProviderCode;
  leads: number;
  /** Leads that no enabled method can look up (no data for any of them). */
  leadsWithoutMethod: number;
  /** Every lead is found by the first method that applies to it. */
  creditsMin: number;
  /** Every method runs and charges, for every lead (an upper bound). */
  creditsMax: number;
  usdMin: number | null;
  usdMax: number | null;
  requestsMin: number;
  requestsMax: number;
  minutesMin: number;
  minutesMax: number;
}

const ceilDiv = (n: number, size: number) => (n <= 0 ? 0 : Math.ceil(n / size));
const round1 = (n: number) => Math.round(n * 10) / 10;

export function estimateProvider(adapter: ProviderAdapter, leads: Lead[], cfg: ProviderRunConfig, plan: PricingPlan): ProviderEstimate {
  const methods = adapter.methods.filter((m) => cfg.methods.includes(m.code));
  const rpm = Math.max(1, cfg.requestsPerMinute);

  let creditsMin = 0;
  let creditsMax = 0;
  let without = 0;
  const firstCount = new Map<MethodDefinition['code'], number>();
  const applicableCount = new Map<MethodDefinition['code'], number>();

  for (const lead of leads) {
    const applicable = methods.filter((m) => m.applicable(lead));
    const usable = adapter.bundledOnly ? applicable.slice(0, 1) : applicable;
    if (usable.length === 0) {
      without++;
      continue;
    }
    creditsMin += methodCreditsWithProfile(adapter, usable[0], 1, cfg.fetchProfile);
    firstCount.set(usable[0].code, (firstCount.get(usable[0].code) ?? 0) + 1);
    for (const m of usable) {
      creditsMax += methodCreditsWithProfile(adapter, m, m.cost.perResult !== undefined ? cfg.maxCandidates : 1, cfg.fetchProfile);
      applicableCount.set(m.code, (applicableCount.get(m.code) ?? 0) + 1);
    }
  }

  let requestsMin = 0;
  let requestsMax = 0;
  for (const m of methods) {
    const first = firstCount.get(m.code) ?? 0;
    const all = applicableCount.get(m.code) ?? 0;
    requestsMin += ceilDiv(first, m.batchSize);
    requestsMax += ceilDiv(all, m.batchSize);
    if (needsSeparateProfile(m, cfg.fetchProfile)) {
      requestsMin += ceilDiv(first, adapter.profileBatchSize);
      requestsMax += ceilDiv(all, adapter.profileBatchSize);
    }
  }

  creditsMin = round3(creditsMin);
  creditsMax = round3(creditsMax);
  const usd = (credits: number) => (hasUsdPrice(plan) ? credits * usdPerCredit(plan) : null);
  return {
    providerId: adapter.id,
    leads: leads.length,
    leadsWithoutMethod: without,
    creditsMin,
    creditsMax,
    usdMin: usd(creditsMin),
    usdMax: usd(creditsMax),
    requestsMin,
    requestsMax,
    minutesMin: round1(requestsMin / rpm),
    minutesMax: round1(requestsMax / rpm),
  };
}

export type BalanceVerdict = 'alcanza' | 'depende' | 'no_alcanza' | 'desconocido';

/** Whether the live balance covers the worst case, only the best case, or not even that. */
export function balanceVerdict(est: Pick<ProviderEstimate, 'creditsMin' | 'creditsMax'>, balance: number | null): BalanceVerdict {
  if (balance === null) return 'desconocido';
  if (est.creditsMax <= balance) return 'alcanza';
  if (est.creditsMin > balance) return 'no_alcanza';
  return 'depende';
}

/** "10 min", "1 h 5 min", "menos de 1 min". */
export function formatMinutes(minutes: number): string {
  if (minutes < 1) return minutes === 0 ? '0 min' : 'menos de 1 min';
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Credits with thousands separators and up to 2 decimals (costs can be fractions such as 0.03). */
export function formatCredits(n: number): string {
  if (n > 0 && n < 0.005) return '< 0,01';
  return n.toLocaleString('es-PE', { maximumFractionDigits: 2 });
}

export function creditsRange(est: Pick<ProviderEstimate, 'creditsMin' | 'creditsMax'>): string {
  return est.creditsMin === est.creditsMax ? `${formatCredits(est.creditsMin)}` : `${formatCredits(est.creditsMin)} a ${formatCredits(est.creditsMax)}`;
}
