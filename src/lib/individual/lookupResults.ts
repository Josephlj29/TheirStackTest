// Reading the runs of the company and job-offer lookups for the screens: the counts of the figures and the merged table of
// offers. Pure.

import { normalizeText } from '../batch/normalize';
import type { Bucket } from '../classify';
import { LOOKUP_PROVIDER_LABEL, type LookupProviderId, type ProviderRun } from './lookup';
import { countFields, type CompanyFound } from './company/types';
import type { JobPosting, JobsFound } from './jobs/types';

/** Fields with data per provider, for "Campos encontrados por proveedor". */
export function companyBuckets(runs: ProviderRun<CompanyFound>[]): Bucket[] {
  return runs.map((r) => ({ key: r.providerId, label: LOOKUP_PROVIDER_LABEL[r.providerId], count: countFields(r.data?.record ?? null) }));
}

/** Offers per provider, for "Ofertas encontradas por proveedor". */
export function jobsBuckets(runs: ProviderRun<JobsFound>[]): Bucket[] {
  return runs.map((r) => ({ key: r.providerId, label: LOOKUP_PROVIDER_LABEL[r.providerId], count: r.data?.jobs.length ?? 0 }));
}

export interface MergedJob {
  key: string;
  providerId: LookupProviderId;
  job: JobPosting;
  /** The other providers that returned the same offer (same title and place). */
  alsoIn: LookupProviderId[];
}

/** The same offer in two providers: equal title and equal place, ignoring case, accents and punctuation. */
export function jobKey(job: Pick<JobPosting, 'title' | 'location'>): string {
  const clean = (s: string | null) => normalizeText(s ?? '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `${clean(job.title)}|${clean(job.location)}`;
}

/** Every offer of every provider in one list; an offer another provider also returned says so. */
export function mergeJobs(runs: ProviderRun<JobsFound>[]): MergedJob[] {
  const rows: MergedJob[] = runs.flatMap((r) => (r.data?.jobs ?? []).map((job, i) => ({ key: `${r.providerId}-${i}`, providerId: r.providerId, job, alsoIn: [] as LookupProviderId[] })));
  const byKey = new Map<string, Set<LookupProviderId>>();
  for (const row of rows) {
    const k = jobKey(row.job);
    byKey.set(k, (byKey.get(k) ?? new Set()).add(row.providerId));
  }
  for (const row of rows) row.alsoIn = [...(byKey.get(jobKey(row.job)) ?? [])].filter((id) => id !== row.providerId);
  return rows;
}

/** The places with the most offers across every provider, for "Ofertas por ubicación". */
export function locationBuckets(rows: MergedJob[], top = 5): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const row of rows) {
    const label = row.job.location ?? 'Sin ubicación';
    const key = normalizeText(label);
    const bucket = map.get(key) ?? { key, label, count: 0 };
    bucket.count += 1;
    map.set(key, bucket);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, top);
}

export const totalCredits = (runs: ProviderRun<unknown>[]): number => Math.round(runs.reduce((s, r) => s + r.credits, 0) * 1000) / 1000;
