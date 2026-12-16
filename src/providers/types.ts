import type { PricingPlan } from '../lib/pricing';

/** Add the id of every new provider here. */
export type ProviderId = 'theirstack' | 'enrichlayer' | 'crustdata';

/**
 * Which workspace renders the provider:
 * - `theirstack`: the hand-built search UI (presets, filters, figures).
 * - `catalog`: the generic UI driven by the provider's OpenAPI spec.
 */
export type WorkspaceKind = 'theirstack' | 'catalog';

/** A navigation group of operations (catalog providers). Paths are OpenAPI paths. */
export interface OperationGroup {
  id: string;
  label: string;
  paths: string[];
  /** Operations of this group return personal data and show the data-protection notice. */
  personalData?: boolean;
}

/** Kinds of consulta the test database stores: TheirStack searches and profile enrichment of the catalog providers. */
export type ConsultaTipo = 'jobs' | 'companies' | 'enrichlayer.persona' | 'enrichlayer.empresa' | 'crustdata.persona' | 'crustdata.empresa' | 'peopledatalabs.persona' | 'lusha.persona';

/** Catalog consulta types (the ones saved from a catalog operation). */
export type CatalogConsultaTipo = Exclude<ConsultaTipo, 'jobs' | 'companies'>;

/** Says that a live (Reales) answer of an operation is saved in the test database. */
export interface PersistenceRule {
  type: CatalogConsultaTipo;
  /** Extra condition on the parameters actually sent; the answer is saved only when it returns true. */
  when?: (params: Record<string, unknown>) => boolean;
}

export interface MethodNoteContent {
  paragraphs: string[];
  /** Bulleted facts shown after the paragraphs, each with a bold label. */
  points?: { label: string; text: string }[];
}

export interface ProviderDefinition {
  id: ProviderId;
  /** Name shown in the provider switcher. */
  name: string;
  /** One Spanish line saying what the provider offers. */
  tagline: string;
  workspace: WorkspaceKind;
  /** Dev-proxy prefix that forwards to the provider (adds the credentials server-side). */
  proxyPrefix: string;
  /** Proxied path of the provider's OpenAPI document. */
  openApiUrl: string;
  /** Reference prices used only to show money estimates. A provider that publishes no USD price lists one plan with usd 0. */
  pricingPlans: PricingPlan[];
  /** One Spanish line shown instead of the reference-price picker when no plan has a USD price. */
  pricingNote?: string;
  defaultPlanId: string;
  /** localStorage key of the chosen reference plan; defaults to one derived from the id. */
  planStorageKey?: string;
  methodNote: MethodNoteContent;
  /** localStorage key of the open/closed state of the note; defaults to one derived from the id. */
  methodNoteStorageKey?: string;
  /** Operation groups for the rail; operations not listed fall into a group built from the spec tags. */
  groups?: OperationGroup[];
  /** Spanish label per OpenAPI path; the spec summary is the fallback. */
  operationLabels?: Record<string, string>;
  /** Spanish one-line description per OpenAPI path; the first sentence of the spec description is the fallback. */
  operationDetails?: Record<string, string>;
  /** Spanish label per named request example (the example key); the spec summary is the fallback. */
  exampleLabels?: Record<string, string>;
  /** Free endpoint that reports the credit balance; `field` may be a dotted path such as `account.credits`. */
  balance?: { path: string; field: string };
  /** Operations whose live answer is saved, by OpenAPI path. Every other operation is not saved. */
  persistence?: Record<string, PersistenceRule>;
  /** Response header that carries the exact credits of each call; when absent the cost is the balance difference. */
  costHeader?: string;
}
