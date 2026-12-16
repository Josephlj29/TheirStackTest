import type { LookupProviderId } from '../lookup';
import { crustdataJobs } from './crustdata';
import { enrichlayerJobs } from './enrichlayer';
import { theirstackJobs } from './theirstack';
import { NO_JOBS_REASON, type JobsAdapter } from './types';

/** In the order of the screen. */
export const JOBS_ADAPTERS: JobsAdapter[] = [theirstackJobs, crustdataJobs, enrichlayerJobs];

export const jobsAdapterOf = (id: LookupProviderId): JobsAdapter | undefined => JOBS_ADAPTERS.find((a) => a.id === id);

/** Providers the screen lists but cannot use: they offer no job postings. */
export const JOBS_UNSUPPORTED: { id: LookupProviderId; reason: string }[] = [
  { id: 'peopledatalabs', reason: NO_JOBS_REASON },
  { id: 'lusha', reason: NO_JOBS_REASON },
];
