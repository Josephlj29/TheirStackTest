// Results of a batch: match rates, methods, credits, completeness of the profiles, and the CSV export.
// Pure. The export never carries mobile or email (the leads' contact data is not even an input here).

import { PROVIDER_CODES } from './config';
import { COUNTRY_LABEL } from './normalize';
import { LOOKUP_LABEL, METHOD_LABEL, PROVIDER_LABEL, RESULT_LABEL } from './labels';
import { summarizeProfile, type ProfileSummary } from './profile';
import { round3 } from './cost';
import { urlPerfilOf } from './wire';
import type { CountryCode, LeadMeta, LeadOutcome, LookupMethod, MethodCode, ProviderCode, ResultCode } from './types';
import { LOOKUP_METHODS } from './types';

const COMPLETENESS_FIELDS = ['headline', 'currentJob', 'experience', 'education', 'skills', 'location'] as const;
export type CompletenessField = (typeof COMPLETENESS_FIELDS)[number];
export type Completeness = Record<CompletenessField, { count: number; rate: number } | null>;

export interface ProviderReport {
  providerId: ProviderCode;
  /** Leads this provider processed. */
  total: number;
  counts: Record<ResultCode, number>;
  /** Found leads over processed leads. */
  matchRate: number;
  /** Found leads by the method that found them. */
  byMethod: Record<LookupMethod, number>;
  credits: number;
  creditsPerFound: number | null;
  /** Found leads whose full profile is in memory. */
  profilesWithData: number;
  completeness: Completeness | null;
}

export interface GroupRate {
  key: string;
  label: string;
  total: number;
  /** Leads found by at least one provider. */
  found: number;
  rate: number;
  byProvider: Partial<Record<ProviderCode, { found: number; total: number; rate: number }>>;
}

export interface Report {
  total: number;
  anyFound: number;
  providers: ProviderReport[];
  byCountry: GroupRate[];
  bySegment: GroupRate[];
}

const share = (n: number, total: number) => (total === 0 ? 0 : n / total);

const emptyCounts = (): Record<ResultCode, number> => ({ encontrado: 0, requiere_revision: 0, no_encontrado: 0, error: 0, omitido: 0 });

function completenessOf(summaries: ProfileSummary[]): Completeness | null {
  const n = summaries.length;
  if (n === 0) return null;
  const rule: Record<CompletenessField, (s: ProfileSummary) => boolean> = {
    headline: (s) => s.headline !== null,
    currentJob: (s) => s.currentJob !== null,
    experience: (s) => s.experienceCount > 0,
    education: (s) => s.education !== null,
    skills: (s) => (s.skillsCount ?? 0) > 0,
    location: (s) => s.location !== null,
  };
  const out = {} as Completeness;
  for (const f of COMPLETENESS_FIELDS) {
    // Skills that were never asked for (null everywhere) are "no disponible", not "0 %".
    if (f === 'skills' && summaries.every((s) => s.skillsCount === null)) {
      out[f] = null;
      continue;
    }
    const count = summaries.filter(rule[f]).length;
    out[f] = { count, rate: count / n };
  }
  return out;
}

function groupRates(metas: LeadMeta[], outcomes: LeadOutcome[], providerIds: ProviderCode[], keyOf: (m: LeadMeta) => string, labelOf: (key: string) => string): GroupRate[] {
  const byLead = new Map<number, LeadOutcome[]>();
  for (const o of outcomes) byLead.set(o.idOportunidad, [...(byLead.get(o.idOportunidad) ?? []), o]);
  const groups = new Map<string, GroupRate>();
  for (const m of metas) {
    const mine = byLead.get(m.idOportunidad);
    if (!mine) continue;
    const key = keyOf(m);
    const g = groups.get(key) ?? { key, label: key === '__none' ? 'Sin dato' : labelOf(key), total: 0, found: 0, rate: 0, byProvider: {} };
    g.total++;
    if (mine.some((o) => o.result === 'encontrado')) g.found++;
    for (const id of providerIds) {
      const o = mine.find((x) => x.providerId === id);
      if (!o) continue;
      const p = g.byProvider[id] ?? { found: 0, total: 0, rate: 0 };
      p.total++;
      if (o.result === 'encontrado') p.found++;
      g.byProvider[id] = p;
    }
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => {
      for (const p of Object.values(g.byProvider)) p.rate = share(p.found, p.total);
      return { ...g, rate: share(g.found, g.total) };
    })
    .sort((a, b) => b.total - a.total);
}

export function buildReport(metas: LeadMeta[], outcomes: LeadOutcome[], providerIds: ProviderCode[]): Report {
  const providers: ProviderReport[] = providerIds.map((providerId) => {
    const mine = outcomes.filter((o) => o.providerId === providerId);
    const counts = emptyCounts();
    const byMethod = Object.fromEntries(LOOKUP_METHODS.map((m) => [m, 0])) as Record<LookupMethod, number>;
    for (const o of mine) {
      counts[o.result]++;
      if (o.result === 'encontrado' && o.method && o.method !== 'perfil') byMethod[o.method]++;
    }
    const credits = round3(mine.reduce((s, o) => s + o.credits, 0));
    const withProfile = mine.filter((o) => o.result === 'encontrado' && o.profile !== null);
    return {
      providerId,
      total: mine.length,
      counts,
      matchRate: share(counts.encontrado, mine.length),
      byMethod,
      credits,
      creditsPerFound: counts.encontrado > 0 ? round3(credits / counts.encontrado) : null,
      profilesWithData: withProfile.length,
      completeness: completenessOf(withProfile.map((o) => summarizeProfile(providerId, o.profile))),
    };
  });

  const found = new Set(outcomes.filter((o) => o.result === 'encontrado').map((o) => o.idOportunidad));
  return {
    total: new Set(outcomes.map((o) => o.idOportunidad)).size,
    anyFound: found.size,
    providers,
    byCountry: groupRates(metas, outcomes, providerIds, (m) => m.country ?? '__none', (k) => COUNTRY_LABEL[k as CountryCode] ?? k),
    bySegment: groupRates(metas, outcomes, providerIds, (m) => m.segment ?? '__none', (k) => k),
  };
}

// ---------- CSV ----------

export const EXPORT_HEADERS = [
  'IdOportunidad',
  'País',
  'Segmento',
  'Proveedor',
  'Resultado',
  'Método',
  'Confianza',
  'Créditos',
  'UrlPerfil',
  'Titular',
  'CargoActual',
  'EmpresaActual',
  'Ubicación',
  'EducaciónPrincipal',
  'NExperiencias',
  'NHabilidades',
];

export interface ExportRow {
  idOportunidad: number;
  country: string | null;
  segment: string | null;
  providerId: ProviderCode;
  result: ResultCode;
  method: MethodCode | null;
  confidence: number | null;
  credits: number;
  profileUrl: string | null;
  headline: string | null;
  currentJob: string | null;
  company: string | null;
  location: string | null;
  education: string | null;
  experienceCount: number | null;
  skillsCount: number | null;
}

/** One row per lead and provider, in the order of the sample. */
export function exportRows(metas: LeadMeta[], outcomes: LeadOutcome[]): ExportRow[] {
  const rows: ExportRow[] = [];
  const providerOrder: ProviderCode[] = PROVIDER_CODES.filter((id) => outcomes.some((o) => o.providerId === id));
  for (const m of metas) {
    for (const providerId of providerOrder) {
      const o = outcomes.find((x) => x.idOportunidad === m.idOportunidad && x.providerId === providerId);
      if (!o) continue;
      const found = o.result === 'encontrado' && o.profile !== null;
      const s = found ? summarizeProfile(providerId, o.profile) : null;
      rows.push({
        idOportunidad: m.idOportunidad,
        country: m.country,
        segment: m.segment,
        providerId,
        result: o.result,
        method: o.method,
        confidence: o.confidence,
        credits: o.credits,
        // The link of a LinkedIn lookup is the lead's own identifier: it never goes into an export.
        profileUrl: urlPerfilOf(o.method, o.profileUrl),
        headline: s?.headline ?? null,
        currentJob: s?.currentJob ?? null,
        company: s?.company ?? null,
        location: s?.location ?? null,
        education: s?.education ?? null,
        experienceCount: s ? s.experienceCount : null,
        skillsCount: s ? s.skillsCount : null,
      });
    }
  }
  return rows;
}

/** Cells that a spreadsheet would run as a formula get an apostrophe in front. */
function cell(value: string | number | null): string {
  if (value === null || value === '') return '';
  let text = typeof value === 'number' ? String(value) : value;
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** UTF-8 with BOM and CRLF so Excel opens it with the right accents. */
export function buildCsv(rows: ExportRow[]): string {
  const lines = rows.map((r) =>
    [
      r.idOportunidad,
      r.country,
      r.segment,
      PROVIDER_LABEL[r.providerId],
      RESULT_LABEL[r.result],
      r.method ? (r.method in LOOKUP_LABEL ? LOOKUP_LABEL[r.method as LookupMethod] : METHOD_LABEL[r.method]) : null,
      r.confidence === null ? null : r.confidence.toFixed(2),
      r.credits,
      r.profileUrl,
      r.headline,
      r.currentJob,
      r.company,
      r.location,
      r.education,
      r.experienceCount,
      r.skillsCount,
    ]
      .map(cell)
      .join(','),
  );
  return `﻿${[EXPORT_HEADERS.join(','), ...lines].join('\r\n')}\r\n`;
}
