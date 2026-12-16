import type { CompanyInput } from '../companyInput';
import type { LookupAdapter } from '../lookup';

export const JOB_DAYS = [7, 15, 30, 60, 90];
export const JOB_MAX = [5, 10, 25];
/** TheirStack allows 25 results per page on the free plan: a larger limit is never sent. */
export const THEIRSTACK_MAX_LIMIT = 25;

export interface JobsOptions {
  /** Offers posted in the last N days. */
  days: number;
  /** Most offers each provider returns. */
  max: number;
  /** EnrichLayer only: find the company page first (+2 credits) when only the name or the domain is known. */
  resolveFirst: boolean;
}

export const DEFAULT_JOBS_OPTIONS: JobsOptions = { days: 30, max: 10, resolveFirst: false };

export interface JobPosting {
  title: string;
  location: string | null;
  /** Date of the posting, `YYYY-MM-DD` when the provider gave a date. */
  postedAt: string | null;
  /** "Remoto", "Híbrido", "Presencial"; null when the provider did not say. */
  modality: string | null;
  url: string | null;
}

export interface JobsFound {
  jobs: JobPosting[];
  /** Offers the provider says match in total; null when it does not say. */
  total: number | null;
  notes: string[];
}

export type JobsAdapter = LookupAdapter<CompanyInput, JobsOptions, JobsFound>;

/** `YYYY-MM-DD` of the date `days` before `now`. */
export function sinceDate(now: number, days: number): string {
  return new Date(now - days * 86_400_000).toISOString().slice(0, 10);
}

export const dateOnly = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return m ? m[1] : null;
};

/** What the screens say about a provider that offers no job postings. */
export const NO_JOBS_REASON = 'No ofrece ofertas de empleo.';
