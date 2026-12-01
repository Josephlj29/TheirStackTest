import { describe, expect, it } from 'vitest';
import { PRICING_PLANS, type PricingPlan } from '../pricing';
import { balanceVerdict, estimateProvider } from './estimate';
import { crustdataAdapter } from './providers/crustdata';
import { enrichlayerAdapter } from './providers/enrichlayer';
import { makeLead, makeLeads } from './testLead';
import type { ProviderRunConfig } from './types';

const cfg = (over: Partial<ProviderRunConfig> = {}): ProviderRunConfig => ({
  enabled: true,
  methods: ['celular', 'email', 'nombre_empresa', 'nombre_pais'],
  fetchProfile: true,
  maxCandidates: 3,
  creditCap: 100,
  requestsPerMinute: 2,
  ...over,
});

const noPrice: PricingPlan = { id: 'x', label: 'x', credits: 1, usd: 0 };
const payg: PricingPlan = { id: 'payg100', label: 'x', credits: 3788, usd: 100 };

describe('estimateProvider: EnrichLayer', () => {
  it('min is the first applicable method hitting plus the profile fetch; max is every method charging', () => {
    const e = estimateProvider(enrichlayerAdapter, [makeLead()], cfg(), noPrice);
    expect(e.creditsMin).toBe(4); // phone 3 + profile 1
    expect(e.creditsMax).toBe(23); // 4 + 4 + 3 + 12
    expect(e.requestsMin).toBe(2);
    expect(e.requestsMax).toBe(5);
  });

  it('skips methods the lead cannot use', () => {
    const e = estimateProvider(enrichlayerAdapter, [makeLead({ phone: null })], cfg(), noPrice);
    expect(e.creditsMin).toBe(4); // email 3 + 1 bundled profile
    expect(e.creditsMax).toBe(19); // 4 + 3 + 12
  });

  it('without the full profile the lookups cost less', () => {
    const e = estimateProvider(enrichlayerAdapter, [makeLead()], cfg({ fetchProfile: false }), noPrice);
    expect(e.creditsMin).toBe(3);
    // name + country is still enriched to be able to score candidates: 4 per result
    expect(e.creditsMax).toBe(3 + 3 + 2 + 12);
  });

  it('only counts the enabled methods and scales with the number of leads', () => {
    const e = estimateProvider(enrichlayerAdapter, makeLeads(10), cfg({ methods: ['email'] }), noPrice);
    expect(e.creditsMin).toBe(40);
    expect(e.creditsMax).toBe(40);
  });

  it('counts leads with nothing to look up', () => {
    const e = estimateProvider(enrichlayerAdapter, [makeLead({ phone: null, email: null, company: '', country: null })], cfg(), noPrice);
    expect(e.creditsMin).toBe(0);
    expect(e.leadsWithoutMethod).toBe(1);
  });

  it('derives the duration from the requests per minute', () => {
    const e = estimateProvider(enrichlayerAdapter, makeLeads(10), cfg({ requestsPerMinute: 2 }), noPrice);
    expect(e.requestsMin).toBe(20);
    expect(e.minutesMin).toBe(10);
    expect(e.requestsMax).toBe(50);
    expect(e.minutesMax).toBe(25);
  });

  it('shows dollars only when the plan has a price', () => {
    const e = estimateProvider(enrichlayerAdapter, [makeLead()], cfg(), payg);
    expect(e.usdMin).toBeCloseTo((4 * 100) / 3788, 6);
    expect(estimateProvider(enrichlayerAdapter, [makeLead()], cfg(), noPrice).usdMin).toBeNull();
    expect(PRICING_PLANS.length).toBeGreaterThan(0);
  });
});

describe('estimateProvider: Crustdata', () => {
  it('batches the email step and the profile fetch in groups of 25', () => {
    const e = estimateProvider(crustdataAdapter, makeLeads(10), cfg({ requestsPerMinute: 5 }), noPrice);
    expect(e.creditsMin).toBe(20); // email 1 + profile 1 per lead
    expect(e.requestsMin).toBe(2); // one identify batch + one enrich batch
    expect(e.requestsMax).toBe(13); // 1 identify + 10 searches + 2 enrich batches
    expect(e.usdMin).toBeNull();
  });

  it('prices a name search per result', () => {
    const e = estimateProvider(crustdataAdapter, [makeLead()], cfg({ requestsPerMinute: 5 }), noPrice);
    expect(e.creditsMin).toBe(2);
    expect(e.creditsMax).toBeCloseTo(1 + 1 + 0.03 * 3 + 1, 6);
  });
});

describe('balanceVerdict', () => {
  const base = { creditsMin: 10, creditsMax: 40 } as const;

  it('says whether the balance covers the worst case', () => {
    expect(balanceVerdict(base, 100)).toBe('alcanza');
    expect(balanceVerdict(base, 20)).toBe('depende');
    expect(balanceVerdict(base, 5)).toBe('no_alcanza');
    expect(balanceVerdict(base, null)).toBe('desconocido');
  });
});
