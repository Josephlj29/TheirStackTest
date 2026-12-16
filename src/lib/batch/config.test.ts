import { describe, expect, it } from 'vitest';
import { configProblems, defaultConfig, defaultCreditCap, selectPilot } from './config';

describe('defaultConfig', () => {
  it('starts in simulation with the first 10 leads and the documented rate limits', () => {
    const c = defaultConfig();
    expect(c.mode).toBe('simulacion');
    expect(c.saveSimulation).toBe(false);
    expect(c.pilot).toEqual({ kind: 'first', n: 10 });
    expect(c.providers.enrichlayer.requestsPerMinute).toBe(2);
    expect(c.providers.crustdata.requestsPerMinute).toBe(5);
    expect(c.providers.enrichlayer.methods).toEqual(['linkedin', 'celular', 'email', 'nombre_empresa', 'nombre_pais']);
    expect(c.providers.crustdata.methods).toEqual(['linkedin', 'email', 'nombre_pais']);
    expect(c.providers.enrichlayer.fetchProfile).toBe(true);
    expect(c.providers.enrichlayer.maxCandidates).toBe(3);
  });
});

describe('selectPilot', () => {
  const items = Array.from({ length: 25 }, (_, i) => i + 1);

  it('takes the first N, the whole sample, or a custom N capped to the size', () => {
    expect(selectPilot(items, { kind: 'first', n: 10 })).toEqual(items.slice(0, 10));
    expect(selectPilot(items, { kind: 'all' })).toHaveLength(25);
    expect(selectPilot(items, { kind: 'first', n: 100 })).toHaveLength(25);
    expect(selectPilot(items, { kind: 'first', n: 0 })).toHaveLength(0);
  });
});

describe('defaultCreditCap', () => {
  it('is the balance, at most 50; 50 when the balance is unknown', () => {
    expect(defaultCreditCap(1000)).toBe(50);
    expect(defaultCreditCap(12)).toBe(12);
    expect(defaultCreditCap(null)).toBe(50);
  });
});

describe('configProblems', () => {
  const keys = { enrichlayer: true, crustdata: true };

  it('a simulation needs no key and no cap', () => {
    expect(configProblems(defaultConfig(), { keys: {} })).toEqual([]);
  });

  it('a real run needs the key and a credit cap for each enabled provider', () => {
    const real = { ...defaultConfig(), mode: 'real' as const };
    const problems = configProblems(real, { keys: { enrichlayer: true, crustdata: false } });
    expect(problems.join(' ')).toMatch(/tope/i);
    expect(problems.join(' ')).toMatch(/Crustdata/);
    real.providers.enrichlayer.creditCap = 30;
    real.providers.crustdata.enabled = false;
    expect(configProblems(real, { keys })).toEqual([]);
  });

  it('needs at least one provider and one method per enabled provider', () => {
    const c = defaultConfig();
    c.providers.enrichlayer.enabled = false;
    c.providers.crustdata.enabled = false;
    expect(configProblems(c, { keys }).join(' ')).toMatch(/proveedor/i);
    const d = defaultConfig();
    d.providers.enrichlayer.methods = [];
    expect(configProblems(d, { keys }).join(' ')).toMatch(/método/i);
  });

  it('validates the numbers', () => {
    const c = defaultConfig();
    c.providers.enrichlayer.requestsPerMinute = 0;
    c.providers.enrichlayer.maxCandidates = 50;
    c.pilot = { kind: 'first', n: 0 };
    const text = configProblems(c, { keys }).join(' ');
    expect(text).toMatch(/solicitudes por minuto/i);
    expect(text).toMatch(/candidatos/i);
    expect(text).toMatch(/piloto/i);
  });
});
