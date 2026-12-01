import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultConfig } from './config';
import { runBatch, type RunSummary } from './engine';
import { BATCH_ADAPTERS } from './providers';
import { buildSample, demoSampleText } from './sample';
import { summarizeProfile } from './profile';
import { createSimulatedTransport } from './simulate';
import type { BatchConfig, Lead } from './types';

const leads: Lead[] = buildSample(demoSampleText()).leads;

function simConfig(seed = 7): BatchConfig {
  const c = defaultConfig();
  c.pilot = { kind: 'all' };
  c.seed = seed;
  return c;
}

async function simulate(seed = 7, cfg = simConfig(seed), subset = leads): Promise<RunSummary> {
  const transport = createSimulatedTransport(subset, cfg.seed, { delayMs: [0, 0] });
  return runBatch(subset, cfg, BATCH_ADAPTERS, { transport, now: () => 0, sleep: async () => {} }).promise;
}

afterEach(() => vi.unstubAllGlobals());

describe('simulated transport', () => {
  it('is deterministic: the same seed gives the same outcomes', async () => {
    const a = await simulate(7);
    const b = await simulate(7);
    expect(a.outcomes.map((o) => [o.providerId, o.idOportunidad, o.result, o.method, o.confidence])).toEqual(b.outcomes.map((o) => [o.providerId, o.idOportunidad, o.result, o.method, o.confidence]));
  });

  it('gives a different but plausible mix with another seed', async () => {
    const a = await simulate(7);
    const b = await simulate(8);
    const sig = (r: RunSummary) => r.outcomes.map((o) => `${o.providerId}${o.idOportunidad}${o.result}`).join();
    expect(sig(a)).not.toBe(sig(b));
  });

  it('produces every kind of outcome across the sample, with zero credits', async () => {
    const run = await simulate(7);
    expect(run.outcomes).toHaveLength(leads.length * 2);
    expect(run.outcomes.every((o) => o.credits === 0)).toBe(true);
    expect(run.providers.enrichlayer.credits).toBe(0);
    const results = new Set(run.outcomes.map((o) => o.result));
    expect(results.has('encontrado')).toBe(true);
    expect(results.has('no_encontrado')).toBe(true);
    for (const p of ['enrichlayer', 'crustdata'] as const) {
      const rate = run.outcomes.filter((o) => o.providerId === p && o.result === 'encontrado').length / leads.length;
      expect(rate).toBeGreaterThan(0.1);
      expect(rate).toBeLessThan(0.95);
    }
  });

  it('found profiles carry a name, and nothing in them looks like real contact data', async () => {
    const run = await simulate(7);
    const found = run.outcomes.filter((o) => o.result === 'encontrado' && o.profile !== null);
    expect(found.length).toBeGreaterThan(0);
    const text = JSON.stringify(found.map((o) => o.profile));
    const emails = text.match(/[\w.+-]+@[\w.-]+/g) ?? [];
    expect(emails.every((e) => e.endsWith('.example'))).toBe(true);
    expect(text).not.toMatch(/linkedin\.com/);
  });

  it('never touches the network', async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error('network used');
    });
    vi.stubGlobal('fetch', fetchSpy);
    await simulate(7);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('respects the cascade: Crustdata never runs a phone lookup', async () => {
    const run = await simulate(7);
    expect(run.attempts.filter((a) => a.providerId === 'crustdata' && a.method === 'celular')).toEqual([]);
  });

  it('builds Crustdata profiles with the synthetic generator when the spec is available', async () => {
    const spec = JSON.parse(readFileSync('public/specs/crustdata-2025-11-01.json', 'utf8'));
    const cfg = simConfig(7);
    cfg.providers.enrichlayer.enabled = false;
    const transport = createSimulatedTransport(leads, 7, { delayMs: [0, 0], specs: { crustdata: spec } });
    const run = await runBatch(leads, cfg, BATCH_ADAPTERS, { transport, now: () => 0, sleep: async () => {} }).promise;
    const found = run.outcomes.filter((o) => o.result === 'encontrado' && o.profile !== null);
    expect(found.length).toBeGreaterThan(0);
    for (const o of found) {
      const s = summarizeProfile('crustdata', o.profile);
      expect(s.name).toBeTruthy();
      expect(s.location).toMatch(/Peru|Colombia|Mexico/);
      expect(typeof s.experienceCount).toBe('number');
    }
  });
});
