// Manual review of the leads the cascade could not settle: accept one candidate (fetching its full profile when
// wanted) or discard them all. Pure apart from the injected transport and save hook.

import { round3 } from './cost';
import type { SaveProfileArgs } from './engine';
import { profileUrlFromProfile } from './profile';
import type { AttemptRecord, LeadOutcome, ProviderAdapter, Transport } from './types';

export interface AcceptContext {
  adapter: ProviderAdapter;
  fetchProfile: boolean;
  simulated: boolean;
  transport: Transport;
  saveProfile?: (args: SaveProfileArgs) => Promise<number | null>;
  /** Position the new attempt takes in the lead's cascade. */
  nextPosition: number;
  now: () => number;
}

export interface AcceptResult {
  outcome: LeadOutcome;
  /** New attempts the acceptance made (the profile fetch), to record. */
  attempts: AttemptRecord[];
}

/** Accepts one candidate of a review item: the lead becomes "found" and is marked as reviewed by hand. */
export async function acceptReview(outcome: LeadOutcome, index: number, ctx: AcceptContext): Promise<AcceptResult> {
  const picked = outcome.candidates[index];
  if (!picked) return { outcome, attempts: [] };
  const cand = picked.candidate;
  const attempts: AttemptRecord[] = [];
  let profile = cand.profile;
  let credits = outcome.credits;
  let idConsulta: number | null = null;
  let profileUrl = cand.profileUrl;

  if (profile === null && ctx.fetchProfile && (cand.profileUrl || cand.personId !== null)) {
    const base: AttemptRecord = {
      providerId: outcome.providerId,
      idOportunidad: outcome.idOportunidad,
      method: 'perfil',
      result: 'error',
      position: ctx.nextPosition,
      candidateCount: 0,
      confidence: null,
      credits: 0,
      creditsEstimated: false,
      durationMs: null,
      httpCode: null,
      errorText: 'No se pudo traer el perfil completo.',
      idConsulta: null,
      profileUrl: cand.profileUrl,
      at: new Date(ctx.now()).toISOString(),
    };
    try {
      const resp = await ctx.transport(ctx.adapter.id, ctx.adapter.buildProfileRequest([cand]));
      base.durationMs = resp.ms;
      if (resp.status >= 200 && resp.status < 300) {
        profile = ctx.adapter.parseProfiles(resp.body, [cand])[0] ?? null;
        const raw = ctx.adapter.costHeader ? resp.header(ctx.adapter.costHeader) : null;
        const header = raw === null ? NaN : Number(raw);
        base.creditsEstimated = !Number.isFinite(header);
        base.credits = ctx.simulated ? 0 : Number.isFinite(header) ? header : profile ? ctx.adapter.profileCost : 0;
        base.result = profile ? 'encontrado' : 'no_encontrado';
        base.errorText = null;
        base.candidateCount = profile ? 1 : 0;
        profileUrl = profileUrl ?? (profile ? profileUrlFromProfile(ctx.adapter.id, profile) : null);
        base.profileUrl = profileUrl;
      } else {
        base.httpCode = resp.status;
      }
    } catch {
      /* the candidate is accepted anyway; the attempt says the profile failed */
    }
    credits = round3(credits + base.credits);
    attempts.push(base);

  }

  if (profile && !ctx.simulated && ctx.saveProfile) {
      const req = ctx.adapter.buildProfileRequest([cand]);
      idConsulta = await ctx.saveProfile({
        providerId: outcome.providerId,
        idOportunidad: outcome.idOportunidad,
        method: outcome.method && outcome.method !== 'perfil' ? outcome.method : 'nombre_pais',
        operationPath: ctx.adapter.profileOperationPath,
        saveType: ctx.adapter.profileSaveType,
        params: (req.method === 'GET' ? req.query : (req.body as Record<string, unknown>)) ?? {},
        profile,
        durationMs: attempts[0]?.durationMs ?? null,
      });
      if(attempts[0]) attempts[0].idConsulta=idConsulta;
  }

  return {
    outcome: {
      ...outcome,
      result: 'encontrado',
      confidence: picked.confidence,
      credits,
      idConsulta,
      profileUrl,
      profile,
      candidates: [],
      reason: null,
      manuallyReviewed: true,
    },
    attempts,
  };
}

/** Rejects every candidate of a review item: the lead is "not found", decided by hand. */
export function discardReview(outcome: LeadOutcome): LeadOutcome {
  return { ...outcome, result: 'no_encontrado', candidates: [], profile: null, profileUrl: null, idConsulta: null, reason: 'Descartado en la revisión.', manuallyReviewed: true };
}
