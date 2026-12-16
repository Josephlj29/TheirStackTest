// Helpers of the tests of the company and job-offer lookups: a fake transport that records what it was asked and answers
// from a table, and a company input with every field empty.

import type { ProviderRequest } from '../batch/types';
import type { CompanyInput } from './companyInput';
import type { CallResult, CallTransport, LookupProviderId, RunEnv } from './lookup';

export interface FakeAnswer {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface FakeCall {
  providerId: LookupProviderId;
  request: ProviderRequest;
}

export function fakeTransport(answer: (providerId: LookupProviderId, request: ProviderRequest, n: number) => FakeAnswer | Error): { transport: CallTransport; calls: FakeCall[] } {
  const calls: FakeCall[] = [];
  const transport: CallTransport = async (providerId, request) => {
    calls.push({ providerId, request });
    const out = answer(providerId, request, calls.length);
    if (out instanceof Error) throw out;
    const headers = Object.fromEntries(Object.entries(out.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    const res: CallResult = { status: out.status ?? 200, body: out.body ?? null, ms: 12, header: (name) => headers[name.toLowerCase()] ?? null };
    return res;
  };
  return { transport, calls };
}

export const NOW = Date.parse('2026-12-14T12:00:00Z');

export function envOf(transport: CallTransport, signal: AbortSignal = new AbortController().signal): RunEnv {
  return { transport, signal, now: () => NOW };
}

export const companyInput = (partial: Partial<CompanyInput> = {}): CompanyInput => ({ name: '', domain: '', linkedinUrl: '', country: '', ...partial });
