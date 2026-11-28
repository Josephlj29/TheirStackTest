import type { Mode } from './filters';

/** TheirStack charges per record returned: 1 credit per job, 3 per company. A search with no records costs 0. */
export const CREDITS_PER_RECORD: Record<Mode, number> = { jobs: 1, companies: 3 };

export function estimateCredits(mode: Mode, limit: number): number {
  return Math.max(0, Math.round(limit)) * CREDITS_PER_RECORD[mode];
}

export interface PricingPlan {
  id: string;
  label: string;
  /** Credits the plan or pack includes (per month, per year or one-time, depending on the provider). */
  credits: number;
  /** Price of the plan or pack in US dollars. */
  usd: number;
}

export const PRICING_PLANS: PricingPlan[] = [
  { id: 'free', label: 'Plan gratuito (350/mes)', credits: 350, usd: 0 },
  { id: 'p1500', label: '1.500 créditos · US$19', credits: 1500, usd: 19 },
  { id: 'p5000', label: '5.000 créditos · US$45', credits: 5000, usd: 45 },
  { id: 'p10000', label: '10.000 créditos · US$69', credits: 10000, usd: 69 },
  { id: 'p20000', label: '20.000 créditos · US$85', credits: 20000, usd: 85 },
  { id: 'p50000', label: '50.000 créditos · US$155', credits: 50000, usd: 155 },
  { id: 'p100000', label: '100.000 créditos · US$225', credits: 100000, usd: 225 },
];

export const DEFAULT_PLAN_ID = 'p1500';

export function planById(id: string): PricingPlan {
  return planOf(PRICING_PLANS, DEFAULT_PLAN_ID, id);
}

/** Plan of any provider's list; falls back to its default plan. */
export function planOf(plans: PricingPlan[], defaultId: string, id: string): PricingPlan {
  return plans.find((p) => p.id === id) ?? plans.find((p) => p.id === defaultId) ?? plans[0];
}

/** Whether a plan has a dollar price; providers that do not publish one list a single plan with usd 0. */
export function hasUsdPrice(plan: PricingPlan): boolean {
  return plan.usd > 0 && plan.credits > 0;
}

/** Dollar price of one credit on a plan; the free plan has no money cost. */
export function usdPerCredit(plan: PricingPlan): number {
  return hasUsdPrice(plan) ? plan.usd / plan.credits : 0;
}

export function formatUsd(n: number): string {
  if (n > 0 && n < 0.005) return '< US$ 0.01';
  return `US$ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
