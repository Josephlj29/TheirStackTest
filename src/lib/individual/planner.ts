// The Individual run planner: from one person and the tester's choices to the engine runs that will be made.
// Every selected provider gets its own single-provider configuration, so a hit in one never skips the others;
// "Probar cada método por separado" makes one configuration per provider and method. Pure: no network, no clock.

import { DEFAULT_RPM, PROVIDER_CODES, PROVIDER_METHODS, PROVIDER_NAMES, defaultConfig } from '../batch/config';
import { estimateProvider, type ProviderEstimate } from '../batch/estimate';
import { LOOKUP_LABEL } from '../batch/labels';
import { BATCH_ADAPTERS } from '../batch/providers';
import type { BatchConfig, Lead, LookupMethod, ProviderAdapter, ProviderCode, RunMode } from '../batch/types';
import type { PricingPlan } from '../pricing';

export type Strategy = 'first_hit' | 'each_method';

export interface ProviderSelection {
  enabled: boolean;
  /** Methods the tester left checked, in cascade order. */
  methods: LookupMethod[];
  /** "Perfil completo": ask for (and pay) the full profile when the provider needs a separate request. */
  fetchProfile: boolean;
}

export type Selection = Record<ProviderCode, ProviderSelection>;

/** Providers of the Individual person screen, in display order. */
export const PERSON_PROVIDERS: ProviderCode[] = PROVIDER_CODES;

/** Whether the provider offers a separate full-profile request (the one-pass providers bundle what they return). */
export function hasProfileToggle(adapter: ProviderAdapter): boolean {
  return !adapter.bundledOnly;
}

/** All four providers selected with every method, or only `only` when the tester arrives from the provider selector. */
export function defaultSelection(only: ProviderCode | null = null): Selection {
  return Object.fromEntries(PERSON_PROVIDERS.map((id) => [id, { enabled: only === null || only === id, methods: [...PROVIDER_METHODS[id]], fetchProfile: true }])) as Selection;
}

/**
 * Credits an account-priced provider (Lusha: the search price comes from the account) may use in one run. The tariff is read from
 * the account before searching and the run stops without searching when it is higher than this.
 */
export const ACCOUNT_PRICED_CAP = 5;

const UNKNOWN_PLAN: PricingPlan = { id: 'account', label: 'Según el plan', usd: 0, credits: 0 };

export interface RunPlan {
  /** Stable key of the run inside the plan. */
  id: string;
  providerId: ProviderCode;
  /** The only method of the run in "Probar cada método"; null when the run follows the cascade. */
  method: LookupMethod | null;
  /** Methods the run uses, in order. */
  methods: LookupMethod[];
  label: string;
  /** Single-provider configuration for the engine. */
  cfg: BatchConfig;
  estimate: ProviderEstimate;
}

export type ExclusionReason = 'sin_clave' | 'sin_datos';

export interface Exclusion {
  providerId: ProviderCode;
  reason: ExclusionReason;
}

export interface ProviderEstimateRow {
  providerId: ProviderCode;
  creditsMin: number;
  creditsMax: number;
  usdMin: number | null;
  usdMax: number | null;
  /** The provider charges by the tariff of the account: its credits cannot be known before the run. */
  accountPriced: boolean;
  requestsMax: number;
  runs: number;
}

export interface Plan {
  runs: RunPlan[];
  excluded: Exclusion[];
  rows: ProviderEstimateRow[];
  totalMin: number;
  totalMax: number;
  /** Dollars of the providers that publish a price; null when none does. */
  usdMin: number | null;
  usdMax: number | null;
  /** Providers included in the run that have no price per credit. */
  unpriced: ProviderCode[];
  requestsMax: number;
}

export interface PlanInput {
  lead: Lead;
  selection: Selection;
  strategy: Strategy;
  mode: RunMode;
  /** Whether a key is available for each provider (the server's or the tester's). */
  keys: Partial<Record<ProviderCode, boolean>>;
  /** Reference plan of each provider, for the money estimate. */
  plans?: Partial<Record<ProviderCode, PricingPlan>>;
  seed?: number;
}

const adapterOf = (id: ProviderCode): ProviderAdapter => BATCH_ADAPTERS.find((a) => a.id === id)!;

function singleProviderConfig(id: ProviderCode, methods: LookupMethod[], fetchProfile: boolean, mode: RunMode, seed: number, cap: number | null): BatchConfig {
  const cfg = defaultConfig();
  cfg.name = 'Consulta individual';
  cfg.mode = mode;
  cfg.pilot = { kind: 'all' };
  cfg.saveSimulation = false;
  cfg.seed = seed;
  for (const code of PROVIDER_CODES) cfg.providers[code].enabled = code === id;
  const p = cfg.providers[id];
  p.methods = methods;
  p.fetchProfile = fetchProfile;
  p.requestsPerMinute = DEFAULT_RPM[id];
  p.creditCap = mode === 'real' ? cap : null;
  return cfg;
}

/** The cap of a real run: the estimated maximum, rounded up (an account-priced provider gets the fixed cap). */
export function creditCapOf(adapter: ProviderAdapter, estimate: Pick<ProviderEstimate, 'creditsMax'>): number {
  return adapter.accountQuote ? ACCOUNT_PRICED_CAP : Math.max(1, Math.ceil(estimate.creditsMax - 1e-9));
}

const sum = (values: number[]) => Math.round(values.reduce((s, v) => s + v, 0) * 1000) / 1000;

export function planRuns(input: PlanInput): Plan {
  const { lead, selection, strategy, mode, keys } = input;
  const seed = input.seed ?? 20260101;
  const runs: RunPlan[] = [];
  const excluded: Exclusion[] = [];

  for (const id of PERSON_PROVIDERS) {
    const choice = selection[id];
    if (!choice.enabled) continue;
    if (mode === 'real' && keys[id] !== true) {
      excluded.push({ providerId: id, reason: 'sin_clave' });
      continue;
    }
    const adapter = adapterOf(id);
    const usable = adapter.methods.filter((m) => choice.methods.includes(m.code) && PROVIDER_METHODS[id].includes(m.code) && m.applicable(lead)).map((m) => m.code);
    if (usable.length === 0) {
      excluded.push({ providerId: id, reason: 'sin_datos' });
      continue;
    }
    const groups: { method: LookupMethod | null; methods: LookupMethod[] }[] = strategy === 'each_method' ? usable.map((m) => ({ method: m, methods: [m] })) : [{ method: null, methods: usable }];
    for (const g of groups) {
      // The cap of a configuration comes from its estimate, and the estimate needs a configuration: build it twice.
      const draft = singleProviderConfig(id, g.methods, choice.fetchProfile, mode, seed, null);
      const estimate = estimateProvider(adapter, [lead], draft.providers[id], input.plans?.[id] ?? UNKNOWN_PLAN);
      const cfg = singleProviderConfig(id, g.methods, choice.fetchProfile, mode, seed, creditCapOf(adapter, estimate));
      runs.push({
        id: `${id}:${g.method ?? 'cascada'}`,
        providerId: id,
        method: g.method,
        methods: g.methods,
        label: g.method ? `${PROVIDER_NAMES[id]} · ${LOOKUP_LABEL[g.method]}` : PROVIDER_NAMES[id],
        cfg,
        estimate,
      });
    }
  }

  const rows: ProviderEstimateRow[] = [];
  for (const id of PERSON_PROVIDERS) {
    const mine = runs.filter((r) => r.providerId === id);
    if (mine.length === 0) continue;
    const priced = mine.every((r) => r.estimate.usdMin !== null);
    rows.push({
      providerId: id,
      creditsMin: sum(mine.map((r) => r.estimate.creditsMin)),
      creditsMax: sum(mine.map((r) => r.estimate.creditsMax)),
      usdMin: priced ? sum(mine.map((r) => r.estimate.usdMin ?? 0)) : null,
      usdMax: priced ? sum(mine.map((r) => r.estimate.usdMax ?? 0)) : null,
      accountPriced: !!adapterOf(id).accountQuote,
      requestsMax: mine.reduce((n, r) => n + r.estimate.requestsMax, 0),
      runs: mine.length,
    });
  }
  const pricedRows = rows.filter((r) => r.usdMin !== null);
  return {
    runs,
    excluded,
    rows,
    totalMin: sum(rows.map((r) => r.creditsMin)),
    totalMax: sum(rows.map((r) => r.creditsMax)),
    usdMin: pricedRows.length > 0 ? sum(pricedRows.map((r) => r.usdMin ?? 0)) : null,
    usdMax: pricedRows.length > 0 ? sum(pricedRows.map((r) => r.usdMax ?? 0)) : null,
    unpriced: rows.filter((r) => r.usdMin === null).map((r) => r.providerId),
    requestsMax: rows.reduce((n, r) => n + r.requestsMax, 0),
  };
}
