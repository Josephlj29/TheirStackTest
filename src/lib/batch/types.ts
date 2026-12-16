// Shared vocabulary of the batch ("Lotes") feature. Pure types and constants, no logic that touches the network.

/** Countries of the Integra leads. */
export type CountryCode = 'PE' | 'CO' | 'MX';

/** Providers that offer person data (TheirStack has none). */
export type ProviderCode = 'enrichlayer' | 'crustdata' | 'peopledatalabs' | 'lusha';

/** Lookup methods of the cascade, in their default order. `perfil` is the full-profile fetch. */
export type MethodCode = 'linkedin' | 'celular' | 'email' | 'nombre_empresa' | 'nombre_pais' | 'perfil';

/** Methods that look a person up (everything except `perfil`). */
export type LookupMethod = Exclude<MethodCode, 'perfil'>;

/** `linkedin` goes first: a profile link is the strongest identifier. */
export const LOOKUP_METHODS: LookupMethod[] = ['linkedin', 'celular', 'email', 'nombre_empresa', 'nombre_pais'];

export type ResultCode = 'encontrado' | 'requiere_revision' | 'no_encontrado' | 'error' | 'omitido';

export type BatchState = 'borrador' | 'en_ejecucion' | 'pausado' | 'completado' | 'cancelado';

/**
 * One lead of the sample, already normalized. Lives only in memory: it holds contact data
 * (mobile, email), so it is never stored in the browser nor sent to the database.
 */
export interface Lead {
  idOportunidad: number;
  idAlumno: number | null;
  /** Given names as displayed (title case). */
  firstName: string;
  /** Paternal surname as displayed. */
  lastName: string;
  /** Maternal surname as displayed; may be empty. */
  secondLastName: string;
  /** E.164 mobile, or null when missing or invalid. */
  phone: string | null;
  email: string | null;
  country: CountryCode | null;
  company: string;
  jobTitle: string;
  segment: string | null;
  /**
   * `https://www.linkedin.com/in/<slug>` of the person, when known. A personal identifier like the phone and the email:
   * it stays in memory and is never sent to the test database nor written to an export.
   */
  linkedinUrl?: string;
}

/** The part of a lead that is safe to keep with the results (no contact data, no name). */
export interface LeadMeta {
  idOportunidad: number;
  country: CountryCode | null;
  segment: string | null;
}

/** A person a provider returned for a lookup. */
export interface Candidate {
  reviewReason?: string;
  profileUrl: string | null;
  /** Provider's own person id (Crustdata), used to fetch the profile when no URL came back. */
  personId: number | null;
  name: string | null;
  /** ISO2 country of the candidate when known. */
  country: CountryCode | string | null;
  /** Current and past employers, when the response carries them. */
  companies: string[];
  headline: string | null;
  /** Similarity scores reported by the provider, 0 to 1. */
  providerScores: { name?: number; company?: number; title?: number; location?: number } | null;
  /** Full profile, when the response included it. */
  profile: unknown | null;
  /** `linkedin` lookups: the answer is the profile of the link that was sent (same slug, or the provider matched by that link). */
  urlMatched?: boolean;
}

/** What one request of a method returned for one lead. */
export interface ParsedLookup {
  candidates: Candidate[];
}

/** HTTP request a provider adapter builds; the transport adds the provider prefix and the credentials. */
export interface ProviderRequest {
  method: 'GET' | 'POST';
  path: string;
  query?: Record<string, string>;
  body?: unknown;
}

/** How one method is charged (credits). */
export interface MethodCost {
  /** Credits when the lookup finds someone. */
  hit: number;
  /** Credits when the lookup finds nobody. */
  miss: number;
  /** Credits per returned result (name searches); replaces `hit` when set. */
  perResult?: number;
  /**
   * Extra credits per hit when the lookup can return the full profile together with the match (only when the tester
   * wants the full profile); null when the full profile always takes a separate request.
   */
  profileBundled: number | null;
}

export interface MethodDefinition {
  code: LookupMethod;
  /** Spanish label for the tester. */
  label: string;
  /** Leads per request (25 for the Crustdata email step). */
  batchSize: number;
  cost: MethodCost;
  applicable: (lead: Lead) => boolean;
  /** Builds one request for up to `batchSize` leads. */
  buildRequest: (leads: Lead[], cfg: MethodRunOptions) => ProviderRequest;
  /** One parsed lookup per lead, in the same order as `leads`. */
  parseCandidates: (response: unknown, leads: Lead[]) => ParsedLookup[];
}

export interface MethodRunOptions {
  enabledMethods?: LookupMethod[];
  /** Ask the provider to return the full profile together with the lookup, when it can. */
  fetchProfile: boolean;
  /** Candidates a name search returns at most. */
  maxCandidates: number;
}

/** Kinds of failure a provider answer can be, as the engine must treat them. */
export type ErrorAction = 'miss' | 'retry' | 'throttle' | 'stop_credits' | 'stop_key' | 'disable_method' | 'error';

export interface ProviderAdapter {
  id: ProviderCode;
  name: string;
  methods: MethodDefinition[];
  /** Builds the request that fetches the full profile of the given candidates (batched when the provider allows). */
  profileBatchSize: number;
  buildProfileRequest: (targets: Candidate[]) => ProviderRequest;
  /** One raw profile per target, in order; null when the provider returned none. */
  parseProfiles: (response: unknown, targets: Candidate[]) => (unknown | null)[];
  /** Credits one profile fetch costs per profile. */
  profileCost: number;
  /** Response header with the exact credits of a call, when the provider has one. */
  costHeader: string | null;
  /** One call returns the available professional profile; never retry an ambiguous charge. */
  bundledOnly?: boolean;
  accountQuote?: { request: ProviderRequest; credits: (body: unknown) => number | null };
  billedCredits?: (body: unknown) => number | null;
  validateResponse?: (body: unknown) => ErrorAction | null;
  /** Free call that reads the credit balance, when the provider has one. */
  balanceRequest: ProviderRequest | null;
  readBalance: (response: unknown) => number | null;
  /** Says what the engine must do with a non-2xx answer. */
  classifyError: (status: number, body: unknown) => ErrorAction;
  /** Path stored in the saved request so the profile shows up in the Explorar history. */
  profileOperationPath: string;
  /** Type of consulta the full profile is saved as. */
  profileSaveType: `${ProviderCode}.persona`;
  /** Reference of the proxy, for the real transport. */
  proxyPrefix: string;
}

/** Answer of the transport: the status and body of one HTTP call. */
export interface TransportResponse {
  status: number;
  body: unknown;
  /** Header lookup (case-insensitive). */
  header: (name: string) => string | null;
  ms: number;
}

export type Transport = (providerId: ProviderCode, request: ProviderRequest) => Promise<TransportResponse>;

/** Per-provider settings of a run. */
export interface ProviderRunConfig {
  enabled: boolean;
  /** Methods to run, in cascade order. */
  methods: LookupMethod[];
  fetchProfile: boolean;
  maxCandidates: number;
  /** Most credits the provider may use; null only in simulation. */
  creditCap: number | null;
  requestsPerMinute: number;
}

export type RunMode = 'simulacion' | 'real';

export type PilotSize = { kind: 'first'; n: number } | { kind: 'all' };

export interface BatchConfig {
  name: string;
  mode: RunMode;
  /** Save a simulated run to the test database (default off). */
  saveSimulation: boolean;
  pilot: PilotSize;
  providers: Record<ProviderCode, ProviderRunConfig>;
  /** Seed of the simulation. */
  seed: number;
}

/** One request of the cascade, as it is recorded. */
export interface AttemptRecord {
  providerId: ProviderCode;
  idOportunidad: number;
  method: MethodCode;
  result: ResultCode;
  /** Position of the method in the cascade of this lead (1-based). */
  position: number;
  candidateCount: number;
  confidence: number | null;
  credits: number;
  creditsEstimated: boolean;
  durationMs: number | null;
  httpCode: number | null;
  errorText: string | null;
  idConsulta: number | null;
  profileUrl: string | null;
  at: string;
}

export interface ScoredCandidate {
  candidate: Candidate;
  confidence: number;
  /** Similarity between the lead's name and the candidate's, null when unknown. */
  nameSimilarity: number | null;
  countryAgrees: boolean | null;
  companySimilarity: number | null;
}

/** Final outcome of one lead for one provider. */
export interface LeadOutcome {
  providerId: ProviderCode;
  idOportunidad: number;
  result: ResultCode;
  method: MethodCode | null;
  confidence: number | null;
  credits: number;
  idConsulta: number | null;
  profileUrl: string | null;
  /** Raw full profile, in memory only. */
  profile: unknown | null;
  /** Candidates to compare when the result needs review. */
  candidates: ScoredCandidate[];
  /** Short reason, in Spanish. */
  reason: string | null;
  manuallyReviewed: boolean;
}
