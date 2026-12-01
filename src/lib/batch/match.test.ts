import { describe, expect, it } from 'vitest';
import { companySimilarity, decide, nameSimilarity, shouldContinueAfterReview } from './match';
import { makeLead } from './testLead';
import type { Candidate } from './types';

const lead = makeLead(); // Juan Carlos Pérez Gómez, PE, Telefónica del Perú

function candidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    profileUrl: 'https://www.linkedin.com/in/x',
    personId: null,
    name: 'Juan Carlos Pérez Gómez',
    country: 'PE',
    companies: [],
    headline: null,
    providerScores: null,
    profile: null,
    ...overrides,
  };
}

describe('nameSimilarity', () => {
  it('is tolerant to a missing second surname', () => {
    expect(nameSimilarity(lead, 'Juan Pérez')).toBeGreaterThanOrEqual(0.9);
  });

  it('ignores case, accents and word order', () => {
    expect(nameSimilarity(lead, 'JUAN CARLOS PEREZ GOMEZ')).toBe(1);
    expect(nameSimilarity(lead, 'Pérez Gómez, Juan Carlos')).toBeGreaterThanOrEqual(0.9);
  });

  it('gives a lower score when only the surname matches', () => {
    expect(nameSimilarity(lead, 'Luis Pérez')).toBeLessThan(0.7);
  });

  it('accepts the maternal surname used as the main one', () => {
    expect(nameSimilarity(lead, 'Juan Gómez')).toBeGreaterThanOrEqual(0.7);
  });

  it('tolerates a one-letter typo and an initial', () => {
    expect(nameSimilarity(lead, 'Juan Peres')).toBeGreaterThanOrEqual(0.7);
    expect(nameSimilarity(lead, 'J. Pérez')).toBeGreaterThanOrEqual(0.7);
  });

  it('is near zero for a different person', () => {
    expect(nameSimilarity(lead, 'María López')).toBeLessThan(0.2);
  });

  it('is null when the candidate has no name or the lead has none', () => {
    expect(nameSimilarity(lead, null)).toBeNull();
    expect(nameSimilarity(makeLead({ firstName: '', lastName: '', secondLastName: '' }), 'Juan Pérez')).toBeNull();
  });
});

describe('companySimilarity', () => {
  it('ignores legal suffixes and accents', () => {
    expect(companySimilarity('Telefónica del Perú S.A.A.', ['Telefonica del Peru'])).toBeGreaterThanOrEqual(0.8);
  });

  it('is low for unrelated companies and null without data', () => {
    expect(companySimilarity('Telefónica del Perú', ['Banco de Crédito'])).toBeLessThan(0.3);
    expect(companySimilarity('', ['Banco de Crédito'])).toBeNull();
    expect(companySimilarity('Telefónica', [])).toBeNull();
  });
});

describe('decide: identifier methods', () => {
  it('a phone hit whose profile name is consistent is found with high confidence', () => {
    const d = decide(lead, 'celular', [candidate({ name: 'Juan Pérez' })]);
    expect(d.result).toBe('encontrado');
    expect(d.confidence).toBeGreaterThanOrEqual(0.85);
  });

  it('an email hit whose profile name does not resemble the lead needs review', () => {
    const d = decide(lead, 'email', [candidate({ name: 'María López' })]);
    expect(d.result).toBe('requiere_revision');
    expect(d.best?.nameSimilarity).toBeLessThan(0.5);
  });

  it('a hit without a profile name is found with the base confidence of the method', () => {
    const d = decide(lead, 'celular', [candidate({ name: null })]);
    expect(d.result).toBe('encontrado');
    expect(d.best?.nameSimilarity).toBeNull();
    expect(d.confidence).toBeGreaterThanOrEqual(0.7);
    expect(d.confidence).toBeLessThan(0.9);
  });

  it('no candidates is not found', () => {
    expect(decide(lead, 'email', []).result).toBe('no_encontrado');
  });
});

describe('decide: name methods', () => {
  it('a single strong candidate from the same country is found', () => {
    const d = decide(lead, 'nombre_pais', [candidate()]);
    expect(d.result).toBe('encontrado');
  });

  it('several strong candidates are ambiguous and need review', () => {
    const d = decide(lead, 'nombre_pais', [candidate({ profileUrl: 'https://x/1' }), candidate({ profileUrl: 'https://x/2' })]);
    expect(d.result).toBe('requiere_revision');
    expect(d.scored).toHaveLength(2);
  });

  it('a candidate from another country needs review', () => {
    expect(decide(lead, 'nombre_pais', [candidate({ country: 'AR' })]).result).toBe('requiere_revision');
  });

  it('a candidate whose country is unknown needs review', () => {
    expect(decide(lead, 'nombre_pais', [candidate({ country: null })]).result).toBe('requiere_revision');
  });

  it('low similarity needs review, and an unrelated candidate is not found', () => {
    expect(decide(lead, 'nombre_pais', [candidate({ name: 'Luis Pérez' })]).result).toBe('requiere_revision');
    expect(decide(lead, 'nombre_pais', [candidate({ name: 'María López' })]).result).toBe('no_encontrado');
  });

  it('name + company is found when the company agrees', () => {
    const d = decide(lead, 'nombre_empresa', [candidate({ companies: ['Telefonica del Peru SAA'] })]);
    expect(d.result).toBe('encontrado');
  });

  it('name + company without any confirmation of name or company needs review', () => {
    const d = decide(lead, 'nombre_empresa', [candidate({ name: null, companies: [], country: null })]);
    expect(d.result).toBe('requiere_revision');
  });

  it('uses the provider name score when there is no profile name', () => {
    const d = decide(lead, 'nombre_empresa', [candidate({ name: null, country: null, providerScores: { name: 0.95, company: 0.9 } })]);
    expect(d.result).toBe('encontrado');
  });
});

describe('shouldContinueAfterReview', () => {
  it('continues only when a stronger identifier method remains', () => {
    expect(shouldContinueAfterReview('nombre_pais', ['email'])).toBe(true);
    expect(shouldContinueAfterReview('email', ['nombre_empresa', 'nombre_pais'])).toBe(false);
    expect(shouldContinueAfterReview('nombre_pais', [])).toBe(false);
  });
});
