// Response scenarios for the simulated mode: what each provider's documentation says an operation
// returns in each documented situation (success variants, no results, out of credits, invalid
// parameters, rate limit...). Pure functions over the provider's OpenAPI document, so they can be
// checked without a browser.

import type { ProviderDefinition } from '../../providers/types';
import type { Mode } from '../filters';
import { SAMPLE_COMPANIES, SAMPLE_JOBS } from '../sample';
import { exampleFromSchema } from './exampleFromSchema';

type Schema = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type ScenarioSource = 'documentacion' | 'valores-ejemplo' | 'esquema' | 'guia-errores' | 'sintetico' | 'generado';

export interface MockScenario {
  /** Unique within one operation. */
  id: string;
  /** Spanish name shown in the selector. */
  label: string;
  /** HTTP status the simulated call answers with. */
  status: number;
  body: unknown;
  source: ScenarioSource;
  /** Spanish description of where the body comes from. */
  sourceLabel: string;
  /** Optional Spanish sentence shown under the selector. */
  note?: string;
  /** A success with no records ("Sin resultados"); listed after the other successes. */
  empty?: boolean;
}

/** What to list scenarios for: one operation of a catalog provider, or one search mode of TheirStack. */
export type ScenarioTarget = { kind: 'catalog'; path: string; method: 'get' | 'post' } | { kind: 'theirstack'; mode: Mode };

const THEIRSTACK_ENDPOINT: Record<Mode, string> = { jobs: '/v1/jobs/search', companies: '/v1/companies/search' };

// ---------- Spec helpers ----------

function deref(spec: Schema | null, node: Schema | undefined): Schema {
  let cur = node ?? {};
  for (let i = 0; i < 12 && typeof cur.$ref === 'string'; i++) {
    const path = cur.$ref.replace(/^#\//, '').split('/');
    cur = path.reduce<Schema>((acc, key) => acc?.[key], spec ?? {}) ?? {};
  }
  return cur;
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

// ---------- Spanish labels ----------

/** Tail of the label of a documented success example, by example id. */
const SUCCESS_LABELS: Record<string, string> = {
  search_by_domain_response: 'búsqueda por dominio',
  high_growth_mid_size_response: 'empresas medianas con alto crecimiento',
  recently_funded_response: 'empresas con financiamiento reciente',
  title_suggestions: 'sugerencias de títulos',
  category_suggestions: 'sugerencias de categorías',
  enrich_by_profile_url_response: 'enriquecimiento por enlace de perfil',
  enrich_by_email_response: 'contacto por email laboral',
  verified_response: 'solo emails laborales verificados',
  verified_no_email_response: 'verificación sin ningún email laboral válido',
  default_fields_response: 'datos básicos',
  research_profiles_response: 'perfiles académicos',
  selected_fields_response: 'empleo y estudios',
  total: 'un total',
  by_day: 'una fila por día',
  by_component: 'en qué se gastaron los créditos',
  by_hour_and_product: 'por hora y producto',
  by_platform_and_surface: 'por herramienta que hizo las consultas',
  no_recurring_grant: 'cuenta sin recarga mensual',
  standard_account: 'cuenta con recarga mensual',
  wallet_enabled_account: 'cuenta con monederos de créditos',
  api_key_with_monthly_limit: 'clave con límite mensual',
  industry_suggestions: 'sugerencias de industrias',
  title_query: 'sugerencias de cargos',
  top_titles_empty_query: 'cargos más frecuentes',
  city_query: 'sugerencias de ciudades',
  company_name_query: 'sugerencias de empleadores',
  country_query: 'sugerencias de países',
  school_query: 'sugerencias de instituciones',
  skills_query: 'sugerencias de habilidades',
  top_seniority_levels: 'niveles de seniority más frecuentes',
  function_category_query: 'sugerencias de áreas funcionales',
  open_to_cards_values: 'opciones «abierto a»',
  employment_type_top: 'tipos de empleo más frecuentes',
  filtered_titles_at_company: 'cargos «VP» en una empresa',
  filtered_engineers_at_google_in_us: 'cargos de ingeniería en una empresa y país',
  enrich_by_domain_response: 'empresa por dominio',
  enrich_by_name_response: 'varias coincidencias por nombre',
  enrich_multiple_company_ids_response: 'varias empresas en una consulta',
  exact_domain_multiple_matches: 'un dominio con varios registros',
  identify_by_domain_response: 'una coincidencia por dominio',
  identify_by_name_response: 'varias coincidencias por nombre',
  identify_by_profile_url_response: 'una coincidencia por enlace de perfil',
  identify_by_email_response: 'un email encontrado y otro desconocido',
  single_endpoint: 'detalle de una consulta',
  single_endpoint_large: 'detalle de una consulta con muchos campos',
  single_endpoint_search: 'detalle con precios de filtros y campos',
  all_endpoints: 'todas las consultas de la cuenta',
  filtered_by_category: 'filtradas por categoría',
  filtered_by_status_enabled: 'solo las habilitadas',
  combined_filters: 'categoría y estado combinados',
  search_by_title_response: 'personas por cargo',
  search_cto_midsize_response: 'directores de tecnología en empresas medianas',
  search_by_person_id_response: 'una persona por su número',
  search_by_research_citations_response: 'investigadores más citados',
  search_by_graduation_year_response: 'egresados por año de graduación',
  engineering_jobs_response: 'ofertas de ingeniería de una empresa',
  geo_distance_response: 'ofertas cerca de una ciudad',
  count_response: 'solo un conteo',
  group_by_response: 'empresas que más contratan',
  company_page_posts_response: 'publicaciones de una página de empresa',
  founders_announcing_a_raise_response: 'fundadores que anuncian una ronda',
  posts_mentioning_a_company_response: 'publicaciones que mencionan una empresa',
  count_only_response: 'solo un conteo',
  single_url_success: 'una página leída',
  multiple_urls_success: 'varias páginas leídas',
  partial_failure: 'lectura parcial: algunas páginas fallan',
  basic_search_response: 'búsqueda básica',
  linkedin_search_response: 'perfil profesional de una empresa',
  news_search_response: 'solo noticias',
  scholar_articles_response: 'artículos académicos',
  scholar_author_response: 'perfil de autor académico',
  deep_research_response: 'resumen generado',
};

/** Examples that show a successful call with nothing found; they label as "Sin coincidencias". */
const EMPTY_LABELS: Record<string, string> = {
  no_match_response: 'Sin coincidencias',
  no_match_found: 'Sin coincidencias',
  no_matches: 'Sin coincidencias (lista vacía)',
};

/** Tail of the label of a documented error example, by example id. */
const ERROR_LABELS: Record<string, string> = {
  // 400
  malformed_cursor: 'código de página inválido',
  invalid_cursor: 'código de página inválido',
  changed_query: 'el código de página es de otra búsqueda',
  cursor_query_mismatch: 'el código de página es de otra búsqueda',
  ranked_sorts: 'no se puede ordenar una búsqueda por descripción',
  ranked_limit: 'cantidad de resultados superior al máximo',
  invalid_field: 'filtro no soportado',
  invalid_fields: 'datos pedidos inválidos',
  missing_sort_field: 'falta el campo en el orden',
  role_object_operator: 'operador no permitido en el cargo',
  unsupported_field: 'campo no soportado',
  missing_query: 'falta la consulta',
  empty_query: 'consulta vacía',
  limit_out_of_range: 'cantidad fuera del rango permitido',
  missing_identifier: 'falta un identificador',
  both_identifiers: 'se enviaron dos tipos de identificador',
  mixed_identifiers: 'más de un identificador',
  business_emails_rejected: 'identificador no permitido',
  invalid_email: 'email inválido',
  invalid_research_profile_url: 'enlace de perfil académico inválido',
  preview_not_enabled: 'la vista previa no está habilitada',
  needs_hourly_group_by: 'agrupación que los totales diarios no resuelven',
  needs_hourly_filter: 'filtro que los totales diarios no resuelven',
  too_many_rows: 'más de 20.000 filas',
  unknown_dimension: 'agrupación desconocida',
  repeated_dimension: 'agrupación repetida',
  unknown_bucket: 'tamaño de intervalo no soportado',
  missing_api_version_header: 'falta la versión de la API',
  unsupported_api_version: 'versión de la API no soportada',
  invalid_status_filter: 'estado del filtro no reconocido',
  count_limit_conflict: 'conteo y límite a la vez',
  invalid_education_year: 'año de estudios inválido',
  geo_polygon_too_few_points: 'el área tiene menos de 3 puntos',
  aggregation_missing_field: 'agrupación mal escrita',
  unknown_top_level_key: 'dato no aceptado en la solicitud',
  unrecognized_parameter: 'dato no aceptado en la solicitud',
  unsupported_filter_field: 'filtro por un campo no indexado',
  geo_filter_missing_distance: 'falta la distancia',
  geo_filter_invalid_unit: 'unidad de distancia no soportada',
  geo_filter_unsupported_field: 'filtro geográfico sobre un campo sin ubicación',
  geo_location_not_geocodable: 'ubicación que no se pudo ubicar',
  unsupported_aggregation_field: 'agrupación por un campo no soportado',
  empty_condition_group: 'grupo de condiciones vacío',
  unsupported_content_type: 'tipo de contenido no soportado',
  unknown_field_in_fields: 'campo pedido que no existe',
  missing_urls: 'faltan las direcciones',
  empty_urls_array: 'lista de direcciones vacía',
  invalid_sources: 'fuente inválida',
  // 401
  missing_api_key: 'falta la clave',
  invalid_api_key: 'clave inválida',
  // 403
  endpoint_not_enabled: 'consulta no incluida en el plan',
  fields_denied: 'datos no incluidos en el plan',
  not_enabled: 'función no habilitada en la cuenta',
  emails_not_enabled: 'emails no habilitados en cuentas de autoservicio',
  // 503
  geocoding_failed: 'falló la ubicación geográfica',
  ranked_unavailable: 'la búsqueda por descripción no está disponible',
};

/** Tail of the label of an error example that has no name (the spec gives one example for the status). */
const STATUS_TAILS: Record<number, string> = {
  400: 'datos inválidos',
  401: 'clave inválida',
  402: 'sin créditos',
  403: 'sin permiso',
  404: 'no encontrado',
  429: 'demasiadas consultas',
  500: 'error interno del servicio',
  503: 'servicio no disponible',
};

function lcFirst(text: string): string {
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function humanizeId(id: string): string {
  const words = id.replace(/_(response|success)$/, '').replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function successLabel(provider: ProviderDefinition, id: string, summary: string | undefined): string {
  const named = SUCCESS_LABELS[id];
  if (named) return `Éxito · ${named}`;
  // The request examples share their name with the response (`search_by_domain` ↔ `search_by_domain_response`).
  const request = provider.exampleLabels?.[id.replace(/_(response|success)$/, '')];
  if (request) return `Éxito · ${lcFirst(request)}`;
  return `Éxito · ${summary ?? humanizeId(id)}`;
}

function errorLabel(status: number, id: string | null, summary: string | undefined): string {
  const tail = (id ? ERROR_LABELS[id] : undefined) ?? (id === null ? STATUS_TAILS[status] : undefined) ?? summary ?? (id ? humanizeId(id) : `código ${status}`);
  return `Error ${status} · ${tail}`;
}

// ---------- Catalog providers ----------

const EMPTY_ID = /^(no_match|no_matches|no_results|empty)/;

function sourceLabelOf(provider: ProviderDefinition): string {
  return `Ejemplos oficiales de ${provider.name}`;
}

/** Scenarios documented in the spec's `responses`: named examples, a single example, or (as a last resort) the schema. */
function specScenarios(provider: ProviderDefinition, spec: Schema, op: Schema): MockScenario[] {
  const out: MockScenario[] = [];
  const responses: Schema = op.responses ?? {};
  const statuses = Object.keys(responses)
    .filter((s) => /^\d{3}$/.test(s))
    .sort();
  const firstSuccess = statuses.find((s) => s.startsWith('2'));

  for (const key of statuses) {
    const status = Number(key);
    const content: Schema | undefined = deref(spec, responses[key])?.content?.['application/json'];
    if (!content) continue;
    const success = status >= 200 && status < 300;
    const named: Schema = content.examples ?? {};
    const entries = Object.entries<Schema>(named);

    if (entries.length > 0) {
      for (const [id, raw] of entries) {
        const ex = deref(spec, raw);
        if (ex.value === undefined) continue;
        const empty = success && EMPTY_ID.test(id);
        out.push({
          id: `${status}:${id}`,
          label: empty ? (EMPTY_LABELS[id] ?? 'Sin coincidencias') : success ? successLabel(provider, id, ex.summary) : errorLabel(status, id, ex.summary),
          status,
          body: clone(ex.value),
          source: 'documentacion',
          sourceLabel: sourceLabelOf(provider),
          empty: empty || undefined,
        });
      }
    } else if (content.example !== undefined) {
      out.push({
        id: String(status),
        label: success ? (key === firstSuccess ? 'Éxito · respuesta de ejemplo' : `Éxito · respuesta ${status}`) : errorLabel(status, null, undefined),
        status,
        body: clone(content.example),
        source: 'documentacion',
        sourceLabel: sourceLabelOf(provider),
      });
    } else if (content.schema && success && key === firstSuccess) {
      // Operations without any example: build the body from the response schema.
      out.push({
        id: `${status}:schema`,
        label: 'Éxito · respuesta armada desde el esquema',
        status,
        body: exampleFromSchema(spec, content.schema),
        source: 'esquema',
        sourceLabel: `Armada desde el esquema de la documentación de ${provider.name}`,
        note: 'Cada campo toma su valor de ejemplo de la documentación; los que no tienen ejemplo van vacíos.',
      });
    }
  }
  return out;
}

/** Errors EnrichLayer describes in its errors guide (its OpenAPI lists the statuses but no bodies). */
const ENRICHLAYER_ERRORS: { status: number; label: string; description: string; note?: string }[] = [
  { status: 400, label: 'Error 400 · datos inválidos', description: 'Invalid parameters provided' },
  { status: 401, label: 'Error 401 · clave inválida', description: 'Invalid API Key' },
  { status: 403, label: 'Error 403 · sin créditos', description: 'You have run out of credits', note: 'No se cobra.' },
  {
    status: 404,
    label: 'Error 404 · no encontrado',
    description: 'The requested resource (e.g: user profile, company) could not be found.',
    note: 'No se cobra.',
  },
  { status: 429, label: 'Error 429 · demasiadas consultas', description: 'Rate limited', note: 'Las cuentas de prueba permiten 2 consultas por minuto.' },
  { status: 503, label: 'Error 503 · falló el enriquecimiento', description: 'Enrichment failed, please retry', note: 'Conviene reintentar.' },
];

function enrichlayerErrors(provider: ProviderDefinition, op: Schema): MockScenario[] {
  const declared = new Set(Object.keys(op.responses ?? {}).map(Number));
  return ENRICHLAYER_ERRORS.filter((e) => declared.has(e.status)).map((e) => ({
    id: `${e.status}:guia`,
    label: e.label,
    status: e.status,
    body: { code: e.status, description: e.description },
    source: 'guia-errores' as const,
    sourceLabel: `Guía de errores de ${provider.name}`,
    note: e.note,
  }));
}

function catalogScenarios(provider: ProviderDefinition, spec: Schema | null, path: string, method: 'get' | 'post'): MockScenario[] {
  const op: Schema | undefined = spec?.paths?.[path]?.[method];
  if (!spec || !op) return [];
  const found = specScenarios(provider, spec, op);
  if (provider.id === 'enrichlayer') found.push(...enrichlayerErrors(provider, op));
  // An operation whose response the documentation does not describe still gets one scenario to run.
  if (!found.some((s) => s.status < 400)) {
    found.unshift({
      id: 'vacia',
      label: 'Éxito · respuesta vacía',
      status: 200,
      body: {},
      source: 'esquema',
      sourceLabel: `Armada desde el esquema de la documentación de ${provider.name}`,
      note: 'La documentación no describe la respuesta de esta operación.',
    });
  }
  return sortScenarios(found);
}

// ---------- TheirStack ----------

function errorBody(title: string, description: string): unknown {
  return { request_id: null, error: { code: null, title, description } };
}

function theirstackScenarios(provider: ProviderDefinition, spec: Schema | null, mode: Mode): MockScenario[] {
  const endpoint = THEIRSTACK_ENDPOINT[mode];
  const out: MockScenario[] = [];

  const schema = spec ? deref(spec, spec.paths?.[endpoint]?.post?.responses?.['200'])?.content?.['application/json']?.schema : undefined;
  if (spec && schema) {
    out.push({
      id: 'valores-ejemplo',
      label: 'Éxito · respuesta armada con los valores de ejemplo de la documentación',
      status: 200,
      body: exampleFromSchema(spec, schema),
      source: 'valores-ejemplo',
      sourceLabel: `Valores de ejemplo de la documentación de ${provider.name}`,
      note: 'Un registro armado con el primer valor de ejemplo de cada campo; los campos sin ejemplo van vacíos.',
    });
  }

  const sample = mode === 'jobs' ? SAMPLE_JOBS : SAMPLE_COMPANIES;
  out.push({
    id: 'sintetico',
    label: `Éxito · muestra sintética para probar la interfaz (${sample.data.length} ${mode === 'jobs' ? 'ofertas' : 'empresas'})`,
    status: 200,
    body: clone(sample),
    source: 'sintetico',
    sourceLabel: 'Datos sintéticos creados para la prueba',
    note: 'Las empresas y ofertas son inventadas: sirven para recorrer tablas, gráficos y fichas con datos variados.',
  });

  out.push({
    id: 'sin-resultados',
    label: 'Sin resultados',
    status: 200,
    body: { metadata: { total_results: 0, ...(mode === 'companies' ? { total_companies: 0 } : {}) }, data: [] },
    source: 'esquema',
    sourceLabel: `Armada desde el esquema de la documentación de ${provider.name}`,
    note: 'Una búsqueda sin coincidencias responde con la lista vacía y no consume créditos.',
    empty: true,
  });

  const filterName = mode === 'jobs' ? 'job_country_code_or' : 'company_country_code_or';
  const fromSchema = {
    source: 'esquema' as const,
    sourceLabel: `Armada desde el esquema de la documentación de ${provider.name}`,
  };
  out.push(
    {
      id: '401',
      label: 'Error 401 · clave inválida',
      status: 401,
      body: errorBody('Not allowed exception', 'Invalid or missing API key.'),
      ...fromSchema,
      note: 'La forma sale del esquema de errores; el texto del mensaje es ilustrativo.',
    },
    {
      id: '402',
      label: 'Error 402 · sin créditos',
      status: 402,
      body: errorBody('Payment required', 'Not enough credits to return the requested results. Add credits or lower the limit.'),
      ...fromSchema,
      note: 'La forma sale del esquema de errores; el texto del mensaje es ilustrativo.',
    },
    {
      id: '422',
      label: 'Error 422 · filtros inválidos',
      status: 422,
      body: errorBody('Validation error', `Invalid value in \`${filterName}\`: expected a two-letter country code such as "PE".`),
      ...fromSchema,
      note: 'La forma sale del esquema de errores; el texto del mensaje es ilustrativo.',
    },
    {
      id: '429',
      label: 'Error 429 · demasiadas búsquedas seguidas',
      status: 429,
      body: errorBody('Too many requests exception', 'Rate limit exceeded. The free plan allows 10 requests per minute.'),
      source: 'documentacion',
      sourceLabel: `Límites de uso de la documentación de ${provider.name}`,
      note: 'Este código no figura entre las respuestas del esquema; el límite sale de la documentación de uso.',
    },
  );
  return sortScenarios(out);
}

// ---------- Public ----------

/** Successes first, then "Sin resultados", then errors by status. The sort is stable, so documentation order is kept inside each group. */
function sortScenarios(list: MockScenario[]): MockScenario[] {
  const rank = (s: MockScenario) => (s.status >= 400 ? 2 : s.empty ? 1 : 0);
  return list
    .map((s, i) => ({ s, i }))
    .sort((a, b) => rank(a.s) - rank(b.s) || (rank(a.s) === 2 ? a.s.status - b.s.status : 0) || a.i - b.i)
    .map(({ s }) => s);
}

/**
 * Scenarios of one operation, ordered. `spec` is the provider's OpenAPI document; without it
 * (it could not be loaded) only the scenarios that do not depend on it are listed.
 */
export function listScenarios(provider: ProviderDefinition, spec: Schema | null, target: ScenarioTarget): MockScenario[] {
  return target.kind === 'theirstack' ? theirstackScenarios(provider, spec, target.mode) : catalogScenarios(provider, spec, target.path, target.method);
}

/** The scenario preselected for an operation: its first success. */
export function defaultScenario(list: MockScenario[]): MockScenario | null {
  return list.find((s) => s.status < 400) ?? list[0] ?? null;
}
