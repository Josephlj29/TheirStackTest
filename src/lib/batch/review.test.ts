import { describe, expect, it } from 'vitest';
import { acceptReview, discardReview } from './review';
import { crustdataAdapter } from './providers/crustdata';
import { enrichlayerAdapter } from './providers/enrichlayer';
import type { Candidate, LeadOutcome, ProviderRequest, Transport } from './types';

const cand = (over: Partial<Candidate> = {}): Candidate => ({
  profileUrl: null,
  personId: 7,
  name: 'Juan Pérez',
  country: 'PE',
  companies: [],
  headline: null,
  providerScores: null,
  profile: null,
  ...over,
});

const review = (candidates: Candidate[]): LeadOutcome => ({
  providerId: 'crustdata',
  idOportunidad: 5,
  result: 'requiere_revision',
  method: 'nombre_pais',
  confidence: 0.6,
  credits: 0.06,
  idConsulta: null,
  profileUrl: null,
  profile: null,
  candidates: candidates.map((c) => ({ candidate: c, confidence: 0.6, nameSimilarity: 1, countryAgrees: true, companySimilarity: null })),
  reason: 'Hay varios candidatos con un nombre parecido.',
  manuallyReviewed: false,
});

const profileAnswer = [{ matched_on: '7', match_status: 'matched', matches: [{ person_data: { crustdata_person_id: 7, basic_profile: { name: 'Juan Pérez' }, social_handles: { professional_network_identifier: { profile_url: 'https://example.com/in/jp' } } } }] }];

function transportWith(body: unknown, calls: ProviderRequest[] = [], status = 200): Transport {
  return async (_id, req) => {
    calls.push(req);
    return { status, body, header: (n) => (n.toLowerCase() === 'x-credits-used' ? '1' : null), ms: 5 };
  };
}

describe('acceptReview', () => {
  it('accepting fetches the full profile, saves it and marks the lead as reviewed by hand', async () => {
    const calls: ProviderRequest[] = [];
    const saved: unknown[] = [];
    const { outcome, attempts } = await acceptReview(review([cand(), cand({ personId: 8 })]), 0, {
      adapter: crustdataAdapter,
      fetchProfile: true,
      simulated: false,
      transport: transportWith(profileAnswer, calls),
      saveProfile: async (a) => {
        saved.push(a.profile);
        return 91;
      },
      nextPosition: 3,
      now: () => 0,
    });
    expect(calls).toHaveLength(1);
    expect(outcome).toMatchObject({ result: 'encontrado', method: 'nombre_pais', manuallyReviewed: true, idConsulta: 91, profileUrl: 'https://example.com/in/jp' });
    expect(outcome.credits).toBe(1.06);
    expect(saved).toHaveLength(1);
    expect(attempts).toEqual([expect.objectContaining({ method: 'perfil', position: 3, result: 'encontrado', credits: 1, creditsEstimated: false, idConsulta: 91 })]);
  });

  it('does not fetch again when the candidate already carries its profile', async () => {
    const calls: ProviderRequest[] = [];
    const out = review([cand({ profile: { full_name: 'Juan Pérez' }, profileUrl: 'https://example.com/in/a', personId: null })]);
    const { outcome, attempts } = await acceptReview({ ...out, providerId: 'enrichlayer' }, 0, {
      adapter: enrichlayerAdapter,
      fetchProfile: true,
      simulated: false,
      transport: transportWith({}, calls),
      nextPosition: 2,
      now: () => 0,
    });
    expect(calls).toHaveLength(0);
    expect(attempts).toEqual([]);
    expect(outcome).toMatchObject({ result: 'encontrado', manuallyReviewed: true, profile: { full_name: 'Juan Pérez' } });
  });

  it('a simulation spends nothing and saves nothing', async () => {
    const saved: unknown[] = [];
    const { outcome } = await acceptReview(review([cand()]), 0, {
      adapter: crustdataAdapter,
      fetchProfile: true,
      simulated: true,
      transport: transportWith(profileAnswer),
      saveProfile: async (a) => {
        saved.push(a);
        return 1;
      },
      nextPosition: 1,
      now: () => 0,
    });
    expect(outcome.credits).toBe(0.06);
    expect(saved).toEqual([]);
    expect(outcome.idConsulta).toBeNull();
  });

  it('still accepts the candidate when the profile cannot be fetched', async () => {
    const { outcome, attempts } = await acceptReview(review([cand()]), 0, {
      adapter: crustdataAdapter,
      fetchProfile: true,
      simulated: false,
      transport: transportWith({ error: { type: 'service_unavailable' } }, [], 500),
      nextPosition: 1,
      now: () => 0,
    });
    expect(outcome.result).toBe('encontrado');
    expect(outcome.profile).toBeNull();
    expect(attempts[0]).toMatchObject({ method: 'perfil', result: 'error' });
  });
});

describe('discardReview', () => {
  it('turns the lead into not found, reviewed by hand, and drops the candidates', () => {
    const out = discardReview(review([cand()]));
    expect(out).toMatchObject({ result: 'no_encontrado', manuallyReviewed: true, candidates: [], reason: 'Descartado en la revisión.' });
  });
});
