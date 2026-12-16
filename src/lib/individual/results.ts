// Reading the runs of the Individual area: one result per provider, the facts of its profile and the matrix of methods.
// Pure.

import { crustdataPerson, profileUrlFromProfile, summarizeProfile } from '../batch/profile';
import { isSingleProvider } from '../batch/profileOnePass';
import type { AttemptRecord, LeadOutcome, LookupMethod, MethodCode, ProviderCode, ResultCode, ScoredCandidate } from '../batch/types';
import type { RunRecord } from './executor';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export interface ProfileFacts {
  name: string | null;
  headline: string | null;
  role: string | null;
  company: string | null;
  location: string | null;
  linkedin: string | null;
  /** Null when the provider does not return the list at all (People Data Labs and Lusha return a reduced card). */
  experience: number | null;
  education: number | null;
}

/** Rows of the comparison table that count as "a field found", in order. */
export const FACT_FIELDS = ['name', 'role', 'company', 'headline', 'location', 'linkedin', 'experience', 'education'] as const;

const EMPTY_FACTS: ProfileFacts = { name: null, headline: null, role: null, company: null, location: null, linkedin: null, experience: null, education: null };

/** What a raw profile says about the person, whatever the provider. */
export function profileFacts(providerId: ProviderCode, raw: unknown, profileUrl: string | null = null): ProfileFacts {
  if (raw === null || raw === undefined) return EMPTY_FACTS;
  const s = summarizeProfile(providerId, raw);
  const link = profileUrl ?? profileUrlFromProfile(providerId, raw);
  const base = { name: s.name, headline: s.headline, role: s.currentJob, company: s.company, location: s.location, linkedin: link };
  if (isSingleProvider(providerId)) return { ...base, experience: null, education: null };
  if (providerId === 'enrichlayer') {
    const p = isRec(raw) ? raw : {};
    return { ...base, experience: list(p.experiences).length, education: list(p.education).length };
  }
  const person = crustdataPerson(raw);
  const schools = person && isRec(person.education) ? list(person.education.schools).length : 0;
  return { ...base, experience: s.experienceCount, education: schools };
}

/** How many of the comparison fields the profile fills (a list counts when it has at least one entry). */
export function fieldsFound(facts: ProfileFacts): number {
  return FACT_FIELDS.filter((f) => {
    const v = facts[f];
    return typeof v === 'number' ? v > 0 : v !== null && v !== '';
  }).length;
}

const RANK: Record<ResultCode, number> = { encontrado: 0, requiere_revision: 1, no_encontrado: 2, error: 3, omitido: 4 };

export interface ProviderResult {
  providerId: ProviderCode;
  records: RunRecord[];
  /** The outcome that speaks for the provider: the best one among its runs (the first, when equal). */
  outcome: LeadOutcome | null;
  result: ResultCode;
  /** Run that produced `outcome`. */
  record: RunRecord | null;
  method: MethodCode | null;
  confidence: number | null;
  /** Credits of every run of the provider. */
  credits: number;
  /** Time the provider took to answer, summed over its requests. */
  ms: number | null;
  /** Credits are an estimate where the provider reports none. */
  creditsEstimated: boolean;
  facts: ProfileFacts;
  attempts: AttemptRecord[];
}

const sumOrNull = (values: (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length === 0 ? null : known.reduce((s, v) => s + v, 0);
};

/** One result per provider that had at least one run, in the order of `providers`. */
export function summarizeProviders(records: RunRecord[], providers: ProviderCode[]): ProviderResult[] {
  const out: ProviderResult[] = [];
  for (const providerId of providers) {
    const mine = records.filter((r) => r.plan.providerId === providerId);
    if (mine.length === 0) continue;
    const withOutcome = mine.flatMap((record) => record.summary.outcomes.filter((o) => o.providerId === providerId).map((outcome) => ({ record, outcome })));
    const best = withOutcome.reduce<(typeof withOutcome)[number] | null>((acc, cur) => (acc === null || RANK[cur.outcome.result] < RANK[acc.outcome.result] ? cur : acc), null);
    const attempts = mine.flatMap((r) => r.summary.attempts);
    const outcome = best?.outcome ?? null;
    out.push({
      providerId,
      records: mine,
      outcome,
      result: outcome?.result ?? 'omitido',
      record: best?.record ?? null,
      method: outcome?.method ?? null,
      confidence: outcome?.confidence ?? null,
      credits: Math.round(withOutcome.reduce((s, x) => s + x.outcome.credits, 0) * 1000) / 1000,
      ms: sumOrNull(attempts.map((a) => a.durationMs)),
      creditsEstimated: attempts.some((a) => a.creditsEstimated && a.credits > 0),
      facts: outcome && outcome.result === 'encontrado' ? profileFacts(providerId, outcome.profile, outcome.profileUrl) : EMPTY_FACTS,
      attempts,
    });
  }
  return out;
}

/** The outcome of one provider × method run, for "Cuadro 3"; null when that run did not happen. */
export function methodCell(records: RunRecord[], providerId: ProviderCode, method: LookupMethod): { result: ResultCode; credits: number } | null {
  const record = records.find((r) => r.plan.providerId === providerId && r.plan.method === method);
  const outcome = record?.summary.outcomes.find((o) => o.providerId === providerId);
  return outcome ? { result: outcome.result, credits: outcome.credits } : null;
}

/** Why a candidate is in the review list, in the tester's words. */
export function candidateReasons(outcome: LeadOutcome, scored: ScoredCandidate): string[] {
  const reasons: string[] = [];
  if (outcome.reason) reasons.push(outcome.reason);
  if (scored.candidate.reviewReason && scored.candidate.reviewReason !== outcome.reason) reasons.push(scored.candidate.reviewReason);
  if (scored.nameSimilarity !== null) reasons.push(`El nombre se parece en un ${Math.round(scored.nameSimilarity * 100)} %.`);
  if (scored.countryAgrees === false) reasons.push('El país no coincide.');
  if (scored.companySimilarity !== null && scored.companySimilarity < 0.5) reasons.push('La empresa no coincide.');
  return reasons;
}
