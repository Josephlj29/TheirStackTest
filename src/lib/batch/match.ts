// Matching: how well a person a provider returned resembles the lead, and what to do about it.
// Pure functions; the thresholds are explained next to each constant.

import { countryFromInput, nameTokens } from './normalize';
import type { Candidate, Lead, LookupMethod, ScoredCandidate } from './types';

/** A name similarity from this value up means first name and surname were both found. */
export const CONSISTENT = 0.7;
/** From this value up a name counts as the same person's. */
export const STRONG = 0.85;
/** Below this value a name search candidate is unrelated and the lookup is "not found". */
export const LOW = 0.4;

type NameSource = Pick<Lead, 'firstName' | 'lastName' | 'secondLastName'>;

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

/** 1 exact, 0.85 one typo (words of 5+ letters), 0.6 initial, 0 otherwise. */
function tokenScore(token: string, candidates: string[]): number {
  let best = 0;
  for (const c of candidates) {
    if (c === token) return 1;
    if (token.length >= 5 && c.length >= 5 && levenshtein(token, c) <= 1) best = Math.max(best, 0.85);
    else if ((c.length === 1 && token[0] === c) || (token.length === 1 && c[0] === token)) best = Math.max(best, 0.6);
  }
  return best;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Similarity (0..1) between the lead's name and a full name from a profile. Accent and case insensitive, tolerant
 * to word order and to a missing second surname. First name weighs 0.45 and surname 0.55, so only one of them
 * matching never reaches the "consistent" level. Null when there is nothing to compare.
 */
export function nameSimilarity(lead: NameSource, candidateName: string | null | undefined): number | null {
  if (!candidateName) return null;
  const cand = nameTokens(candidateName);
  if (cand.length === 0) return null;
  const first = nameTokens(lead.firstName);
  const last = nameTokens(lead.lastName);
  const second = nameTokens(lead.secondLastName);
  if (first.length === 0 && last.length === 0 && second.length === 0) return null;

  const firstScore = first.length > 0 ? Math.max(...first.map((t) => tokenScore(t, cand))) : null;
  const lastScore =
    last.length > 0 || second.length > 0
      ? Math.max(last.length > 0 ? Math.max(...last.map((t) => tokenScore(t, cand))) : 0, second.length > 0 ? 0.8 * Math.max(...second.map((t) => tokenScore(t, cand))) : 0)
      : null;

  const parts: [number, number][] = [];
  if (firstScore !== null) parts.push([0.45, firstScore]);
  if (lastScore !== null) parts.push([0.55, lastScore]);
  const weight = parts.reduce((s, [w]) => s + w, 0);
  return round3(parts.reduce((s, [w, v]) => s + w * v, 0) / weight);
}

/** Corporate suffixes that say nothing about which company it is. */
const COMPANY_NOISE = new Set(['sa', 'saa', 'sac', 'sas', 'srl', 'ltda', 'ltd', 'inc', 'llc', 'cv', 'rl', 'sab', 'corp', 'co', 'the']);

function companyTokens(text: string): string[] {
  // "S.A.A." must read as "SAA", not as three one-letter words.
  const joined = text.replace(/\b(?:[A-Za-z]\.){2,}/g, (m) => m.replace(/\./g, ''));
  return nameTokens(joined).filter((t) => t.length > 1 && !COMPANY_NOISE.has(t));
}

/** Overlap between the lead's company and the employers of a candidate; null when either side is unknown. */
export function companySimilarity(company: string | null | undefined, candidateCompanies: string[]): number | null {
  const mine = company ? companyTokens(company) : [];
  if (mine.length === 0 || candidateCompanies.length === 0) return null;
  let best = 0;
  for (const other of candidateCompanies) {
    const theirs = companyTokens(other);
    if (theirs.length === 0) continue;
    const shared = mine.filter((t) => theirs.includes(t)).length;
    best = Math.max(best, shared / Math.min(mine.length, theirs.length));
  }
  return round3(best);
}

// ---------- Scoring and decision ----------

const BASE: Record<LookupMethod, number> = { linkedin: 0.9, celular: 0.8, email: 0.85, nombre_empresa: 0.5, nombre_pais: 0.4 };
const CAP: Record<LookupMethod, number> = { linkedin: 1, celular: 1, email: 1, nombre_empresa: 0.95, nombre_pais: 0.85 };
const IDENTIFIER: ReadonlySet<LookupMethod> = new Set<LookupMethod>(['linkedin', 'celular', 'email']);

/** How reliable a method is as an identifier; a stronger one is worth trying after a doubtful hit. */
const STRENGTH: Record<LookupMethod, number> = { linkedin: 5, celular: 4, email: 3, nombre_empresa: 2, nombre_pais: 1 };

function countryOf(c: Candidate): string | null {
  if (typeof c.country !== 'string' || c.country.trim() === '') return null;
  return countryFromInput(c.country) ?? c.country.trim().toUpperCase();
}

export function scoreCandidate(lead: Lead, method: LookupMethod, c: Candidate): ScoredCandidate {
  const nameSim = nameSimilarity(lead, c.name) ?? c.providerScores?.name ?? null;
  const cc = countryOf(c);
  const countryAgrees = lead.country && cc ? cc === lead.country : null;
  const companySim = companySimilarity(lead.company, c.companies) ?? c.providerScores?.company ?? null;

  let confidence: number;
  if (IDENTIFIER.has(method)) {
    confidence = nameSim === null ? BASE[method] : BASE[method] * 0.5 + nameSim * 0.5 + (countryAgrees === true ? 0.03 : 0);
  } else if (nameSim === null) {
    confidence = 0.3;
  } else {
    const parts: [number, number][] = [[0.6, nameSim]];
    if (countryAgrees !== null) parts.push([0.2, countryAgrees ? 1 : 0]);
    if (companySim !== null) parts.push([0.2, companySim]);
    const weight = parts.reduce((s, [w]) => s + w, 0);
    confidence = parts.reduce((s, [w, v]) => s + w * v, 0) / weight;
  }
  return { candidate: c, confidence: round3(Math.min(CAP[method], Math.max(0, confidence))), nameSimilarity: nameSim, countryAgrees, companySimilarity: companySim };
}

export interface Decision {
  result: 'encontrado' | 'requiere_revision' | 'no_encontrado';
  /** Best candidate, or null when there were none. */
  best: ScoredCandidate | null;
  /** Every candidate, best first. */
  scored: ScoredCandidate[];
  confidence: number | null;
  /** Short reason in Spanish. */
  reason: string | null;
}

/**
 * Decides what one method's candidates mean:
 * - LinkedIn link: the returned profile must be the one of that link (same username, or the provider matched by it);
 * - phone or email: the profile name must be consistent with the lead (or unknown, then the identifier is trusted);
 * - name + company: one strong name, and the company (or, when the company is unknown, the country) agrees;
 * - name + country: exactly one strong name from the lead's country; several, a low similarity or an unconfirmed
 *   country need a person to review; candidates that do not resemble the lead at all are "not found".
 */
export function decide(lead: Lead, method: LookupMethod, candidates: Candidate[]): Decision {
  const scored = candidates.map((c) => scoreCandidate(lead, method, c)).sort((a, b) => b.confidence - a.confidence);
  const best = scored[0] ?? null;
  if (!best) return { result: 'no_encontrado', best: null, scored, confidence: null, reason: null };

  const done = (result: Decision['result'], reason: string | null, confidence = best.confidence): Decision => ({ result, best, scored, confidence, reason });
  const sim = best.nameSimilarity;

  // A profile link is trusted when the answer is the profile of that link, whatever the name says (the tester may not know it).
  if (method === 'linkedin') {
    return best.candidate.urlMatched === true ? done('encontrado', null) : done('requiere_revision', 'El perfil devuelto no coincide con el enlace de LinkedIn.');
  }

  if (IDENTIFIER.has(method)) {
    if (sim === null || sim >= CONSISTENT) return done('encontrado', sim === null ? 'No se pudo comparar el nombre del perfil.' : null);
    return done('requiere_revision', 'El nombre del perfil no se parece al del lead.');
  }

  if (sim === null) return done('requiere_revision', 'No se pudo comparar el nombre del perfil con el del lead.');
  if (sim < LOW) return done('no_encontrado', 'Ningún candidato se parece al lead.');
  const strong = scored.filter((s) => s.nameSimilarity !== null && s.nameSimilarity >= STRONG);
  const single = strong.length === 1 && best.nameSimilarity !== null && best.nameSimilarity >= STRONG;
  if (!single) {
    return strong.length > 1
      ? done('requiere_revision', 'Hay varios candidatos con un nombre parecido.', Math.min(best.confidence, 0.6))
      : done('requiere_revision', 'El nombre es poco parecido al del lead.');
  }
  if (method === 'nombre_pais') {
    return best.countryAgrees === true ? done('encontrado', null) : done('requiere_revision', 'No se pudo confirmar el país del candidato.');
  }
  // nombre_empresa
  const companyOk = best.companySimilarity !== null ? best.companySimilarity >= 0.5 : best.countryAgrees === true;
  return companyOk ? done('encontrado', null) : done('requiere_revision', 'No se pudo confirmar la empresa del candidato.');
}

/** After a doubtful hit, keep going only if a stronger identifier method is still to run. */
export function shouldContinueAfterReview(method: LookupMethod, remaining: LookupMethod[]): boolean {
  return remaining.some((r) => STRENGTH[r] > STRENGTH[method]);
}
