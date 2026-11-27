import type { Company, Job } from '../api/theirstack';
import { COUNTRIES, PLATFORMS, SENIORITY, labelOf } from './options';

export interface Bucket {
  key: string;
  label: string;
  count: number;
}

function tally(values: (string | null | undefined)[], labeler: (k: string) => string = (k) => k): Bucket[] {
  const map = new Map<string, number>();
  for (const v of values) {
    const key = v ?? '__none';
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([key, count]) => ({ key, count, label: key === '__none' ? 'Sin dato' : labeler(key) }))
    .sort((a, b) => b.count - a.count);
}

export function seniorityLabel(s?: string | null): string {
  return s ? labelOf(SENIORITY, s) : 'Sin dato';
}

export function workplaceOf(job: Job): 'remote' | 'hybrid' | 'on_site' | null {
  if (job.remote) return 'remote';
  if (job.hybrid) return 'hybrid';
  if (job.remote === false && job.hybrid === false) return 'on_site';
  return null;
}

export const WORKPLACE_LABEL: Record<string, string> = {
  remote: 'Remoto',
  hybrid: 'Híbrido',
  on_site: 'Presencial',
};

export function countryLabel(code?: string | null): string {
  if (!code) return 'Sin dato';
  return labelOf(COUNTRIES, code.toUpperCase());
}

/** Hostname of the site where TheirStack first found the job, without `www.`. */
export function sourceDomain(job: Job): string | null {
  const raw = job.source_url ?? job.url ?? job.final_url;
  if (!raw) return null;
  try {
    const host = new URL(raw).hostname.replace(/^www\./, '');
    return host || null;
  } catch {
    return null;
  }
}

/** Friendly name for known platforms (matches subdomains such as pe.computrabajo.com); otherwise the domain. */
export function platformLabel(domain: string | null): string | null {
  if (!domain) return null;
  const known = PLATFORMS.find((p) => domain === p.value || domain.endsWith(`.${p.value}`));
  return known ? known.label : domain;
}

export function jobDistributions(jobs: Job[]) {
  return {
    platform: tally(jobs.map((j) => platformLabel(sourceDomain(j)))).slice(0, 8),
    seniority: tally(jobs.map((j) => j.seniority), seniorityLabel),
    workplace: tally(jobs.map(workplaceOf), (k) => WORKPLACE_LABEL[k] ?? k),
    country: tally(jobs.map((j) => j.country_code), countryLabel),
    technologies: tally(jobs.flatMap((j) => j.technology_slugs ?? [])).slice(0, 8),
  };
}

export function companyDistributions(companies: Company[]) {
  return {
    country: tally(companies.map((c) => c.country_code), countryLabel),
    industry: tally(companies.map((c) => c.industry)).slice(0, 6),
    size: tally(companies.map((c) => c.employee_count_range)),
    technologies: tally(companies.flatMap((c) => c.technology_slugs ?? [])).slice(0, 8),
  };
}

/** Fixed magnitude ramp for hiring volume: 1 (low) to 4 (very high). */
export function hiringMagnitude(jobsLast30?: number | null): 1 | 2 | 3 | 4 {
  const n = jobsLast30 ?? 0;
  if (n >= 100) return 4;
  if (n >= 25) return 3;
  if (n >= 5) return 2;
  return 1;
}

export function salaryRange(job: Job): string | null {
  const min = job.min_annual_salary_usd;
  const max = job.max_annual_salary_usd;
  const fmt = (n: number) => Math.round(n).toLocaleString('es-PE');
  if (min && max && min !== max) return `${fmt(min)}–${fmt(max)}`;
  if (min || max) return fmt((min ?? max) as number);
  return null;
}

export function relativeDays(iso?: string | null): string {
  if (!iso) return '—';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  return `hace ${days} días`;
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}
