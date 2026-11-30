// What the "Parámetros de búsqueda" sheet needs to explain TheirStack's request parameters to a
// non-technical tester: thematic groups, a Spanish one-line description per parameter, Spanish
// names for allowed values, and a friendly type. The spec only gives English text and technical
// types, so this file is the Spanish layer on top of it.

import type { ParamSpec } from './openapi';
import {
  COMPANY_TYPE,
  COUNTRIES,
  EMPLOYMENT,
  FUNDING_STAGES,
  PLATFORMS,
  SENIORITY,
  WORKPLACE,
  type Option,
} from './options';

// ---------- Groups ----------

export const SENT_GROUP_ID = 'solicitud';

export interface ParamGroup {
  id: string;
  label: string;
}

/** "En esta solicitud" comes first; the thematic groups follow in this order. */
export const PARAM_GROUPS: ParamGroup[] = [
  { id: SENT_GROUP_ID, label: 'En esta solicitud' },
  { id: 'fechas', label: 'Fechas' },
  { id: 'ubicacion', label: 'Ubicación' },
  { id: 'puesto', label: 'Puesto y descripción' },
  { id: 'nivel', label: 'Nivel, modalidad y tipo de empleo' },
  { id: 'salario', label: 'Salario' },
  { id: 'tecnologias', label: 'Tecnologías y palabras clave' },
  { id: 'plataforma', label: 'Plataforma de origen' },
  { id: 'empresa-id', label: 'Empresa · identificación' },
  { id: 'empresa-tamano', label: 'Empresa · tamaño, ingresos y financiamiento' },
  { id: 'empresa-industria', label: 'Empresa · industria y etiquetas' },
  { id: 'empresa-tech', label: 'Empresa · tecnologías' },
  { id: 'listas', label: 'Listas y CRM' },
  { id: 'orden', label: 'Orden y paginación' },
  { id: 'otros', label: 'Otros' },
];

/** The parameters people reach for most: assigned by name, whatever the rules below would say. */
const EXPLICIT_GROUP: Record<string, string> = {
  posted_at_max_age_days: 'fechas',
  posted_at_min_age_days: 'fechas',
  posted_at_gte: 'fechas',
  posted_at_lte: 'fechas',
  job_country_code_or: 'ubicacion',
  job_country_code_not: 'ubicacion',
  company_country_code_or: 'ubicacion',
  job_title_or: 'puesto',
  job_description_pattern_or: 'puesto',
  job_filters: 'puesto',
  min_num_jobs_found: 'puesto',
  job_seniority_or: 'nivel',
  workplace_types_or: 'nivel',
  remote: 'nivel',
  employment_statuses_or: 'nivel',
  min_salary_usd: 'salario',
  max_salary_usd: 'salario',
  url_domain_or: 'plataforma',
  url_domain_not: 'plataforma',
  company_name_or: 'empresa-id',
  company_domain_or: 'empresa-id',
  min_employee_count: 'empresa-tamano',
  max_employee_count: 'empresa-tamano',
  funding_stage_or: 'empresa-tamano',
  industry_or: 'empresa-industria',
  company_type: 'empresa-industria',
  order_by: 'orden',
  limit: 'orden',
  page: 'orden',
  include_total_results: 'orden',
};

const GROUP_RULES: [RegExp, string][] = [
  [/^(posted|discovered|closed)_at|^is_closed$/, 'fechas'],
  [/^(job|company)_(country|location)/, 'ubicacion'],
  [/^job_(title|description)/, 'puesto'],
  [/seniority|workplace|^remote$|employment|easy_apply|reports_to|hiring_manager/, 'nivel'],
  [/salary/, 'salario'],
  [/^job_(technology|keyword)/, 'tecnologias'],
  [/^(url_domain|scraper_name|final_url)/, 'plataforma'],
  [/^company_(technology|keyword)|^tech_filters|^expand_technology/, 'empresa-tech'],
  [/^company_(list|crm|revealed|not_revealed)|^revealed_/, 'listas'],
  [/^company_(name|id|domain|linkedin|description)/, 'empresa-id'],
  [/employee_count|revenue|funding|investor/, 'empresa-tamano'],
  [/^industry|^company_(tags|type)|yc_/, 'empresa-industria'],
  [/^(order_by|offset|page|limit|cursor|include_total)/, 'orden'],
];

/** Group of a parameter (never the "En esta solicitud" one, which depends on the request). */
export function groupOfParam(name: string): string {
  if (EXPLICIT_GROUP[name]) return EXPLICIT_GROUP[name];
  return GROUP_RULES.find(([re]) => re.test(name))?.[1] ?? 'otros';
}

// ---------- Spanish descriptions ----------

/** One line per parameter, in the tester's words. Parameters missing here show the spec's English text, marked as original. */
export const PARAM_DESCRIPTIONS_ES: Record<string, string> = {
  // Fechas
  posted_at_max_age_days: 'Solo ofertas publicadas dentro de los últimos N días. La búsqueda de ofertas exige un filtro de fecha como este.',
  posted_at_min_age_days: 'Solo ofertas publicadas hace N días o más.',
  posted_at_gte: 'Solo ofertas publicadas desde esta fecha (formato AAAA-MM-DD).',
  posted_at_lte: 'Solo ofertas publicadas hasta esta fecha (formato AAAA-MM-DD).',
  discovered_at_max_age_days: 'Como la fecha de publicación, pero según cuándo TheirStack encontró la oferta: dentro de los últimos N días.',
  discovered_at_min_age_days: 'Ofertas que TheirStack encontró hace N días o más.',
  discovered_at_gte: 'Ofertas que TheirStack encontró desde esta fecha (AAAA-MM-DD).',
  discovered_at_lte: 'Ofertas que TheirStack encontró hasta esta fecha (AAAA-MM-DD).',
  closed_at_gte: 'Ofertas cerradas desde esta fecha (AAAA-MM-DD).',
  closed_at_lte: 'Ofertas cerradas hasta esta fecha (AAAA-MM-DD).',
  is_closed: 'Sí: solo ofertas ya cerradas. No: solo ofertas abiertas.',
  // Ubicación
  job_country_code_or: 'Países donde está la oferta, con el código de dos letras (PE, MX, CO…). Basta con que coincida uno.',
  job_country_code_not: 'Deja fuera las ofertas de estos países.',
  job_location_pattern_or: 'Ofertas cuya ubicación contiene alguno de estos textos (una ciudad o una región).',
  company_country_code_or: 'Países donde está la sede de la empresa, con el código de dos letras.',
  company_country_code_not: 'Deja fuera las empresas de estos países.',
  // Puesto y descripción
  job_title_or: 'Ofertas cuyo puesto contiene alguna de estas palabras (por ejemplo «data analyst»).',
  job_title_not: 'Deja fuera las ofertas cuyo puesto contiene estas palabras.',
  job_title_pattern_or: 'Ofertas cuyo puesto coincide con algún patrón (expresión regular).',
  job_title_pattern_not: 'Deja fuera las ofertas cuyo puesto coincide con el patrón.',
  job_description_pattern_or: 'Ofertas cuya descripción menciona alguna de estas palabras (por ejemplo «power bi»).',
  job_description_pattern_and: 'Ofertas cuya descripción menciona todas estas palabras.',
  job_description_pattern_not: 'Deja fuera las ofertas cuya descripción menciona estas palabras.',
  job_description_contains_or: 'Ofertas cuya descripción contiene exactamente alguno de estos textos.',
  job_filters: 'Para la búsqueda de empresas: filtros de las ofertas que publican (misma forma que en la búsqueda de ofertas). Exige un filtro de fecha.',
  min_num_jobs_found: 'Solo empresas con al menos esta cantidad de ofertas que cumplen los filtros de ofertas.',
  // Nivel, modalidad, tipo de empleo
  job_seniority_or: 'Nivel que pide la oferta: junior, semi senior, senior, líder o gerencia.',
  workplace_types_or: 'Modalidad de trabajo: remoto, híbrido o presencial.',
  remote: 'Sí: solo ofertas remotas. No: solo ofertas no remotas.',
  employment_statuses_or: 'Tipo de contrato: tiempo completo, medio tiempo, contrato, prácticas…',
  easy_apply: 'Sí: solo ofertas con postulación rápida en el portal.',
  // Salario
  min_salary_usd: 'Salario anual mínimo en dólares. Solo entran ofertas que informan su salario.',
  max_salary_usd: 'Salario anual máximo en dólares. Solo entran ofertas que informan su salario.',
  // Tecnologías
  job_technology_slug_or: 'Ofertas que mencionan alguna de estas tecnologías, con su código de TheirStack (por ejemplo python, power-bi).',
  job_keyword_slug_or: 'Ofertas con alguna de estas palabras clave, con su código de TheirStack.',
  // Plataforma
  url_domain_or: 'Solo ofertas cuya fuente es alguno de estos sitios (por ejemplo linkedin.com). TheirStack guarda la primera fuente donde vio la oferta.',
  url_domain_not: 'Deja fuera las ofertas cuya fuente es alguno de estos sitios.',
  // Empresa
  company_name_or: 'Ofertas o empresas con exactamente este nombre de empresa.',
  company_name_partial_match_or: 'Empresas cuyo nombre contiene alguno de estos textos.',
  company_domain_or: 'Empresas con este dominio web (por ejemplo empresa.com).',
  company_linkedin_url_or: 'Empresas con este enlace de perfil profesional.',
  company_description_pattern_or: 'Empresas cuya descripción menciona alguna de estas palabras.',
  min_employee_count: 'Empresas con al menos esta cantidad de empleados.',
  max_employee_count: 'Empresas con como máximo esta cantidad de empleados.',
  min_revenue_usd: 'Empresas con ingresos anuales de al menos este monto, en dólares.',
  max_revenue_usd: 'Empresas con ingresos anuales de como máximo este monto, en dólares.',
  min_funding_usd: 'Empresas que recibieron al menos este monto de inversión, en dólares.',
  max_funding_usd: 'Empresas que recibieron como máximo este monto de inversión, en dólares.',
  funding_stage_or: 'Etapa de financiamiento de la empresa: seed, serie A, serie B…',
  industry_or: 'Empresas de estas industrias (en inglés, como las usa TheirStack).',
  company_type: 'Empleador directo o agencia de reclutamiento.',
  company_technology_slug_or: 'Empresas que usan alguna de estas tecnologías, con su código de TheirStack.',
  // Orden y paginación
  order_by: 'Cómo se ordenan los resultados: una lista de campo y sentido (por ejemplo, las más recientes primero).',
  limit: 'Cuántos registros devuelve la búsqueda. Cada registro consume créditos: 1 por oferta y 3 por empresa.',
  page: 'Número de la página de resultados (empieza en 0).',
  offset: 'Cuántos registros se saltan antes de empezar a devolver resultados.',
  include_total_results: 'Calcula cuántos resultados hay en total. Es más lento.',
};

export function paramDescriptionEs(name: string): string | undefined {
  return PARAM_DESCRIPTIONS_ES[name];
}

// ---------- Values ----------

/** Spanish names for the allowed or current values of the parameters that have a closed list. */
const VALUE_OPTIONS: Record<string, Option[]> = {
  job_seniority_or: SENIORITY,
  workplace_types_or: WORKPLACE,
  employment_statuses_or: EMPLOYMENT,
  funding_stage_or: FUNDING_STAGES,
  company_type: COMPANY_TYPE,
  job_country_code_or: COUNTRIES,
  job_country_code_not: COUNTRIES,
  company_country_code_or: COUNTRIES,
  company_country_code_not: COUNTRIES,
  url_domain_or: PLATFORMS,
  url_domain_not: PLATFORMS,
};

/** Spanish name of one value of a parameter, or the value itself when there is none. */
export function valueLabel(name: string, raw: string): string {
  return VALUE_OPTIONS[name]?.find((o) => o.value === raw)?.label ?? raw;
}

/** Friendly type, in words a tester knows ("Lista de textos", "Sí/No"…). */
export function friendlyType(spec: ParamSpec): string {
  switch (spec.kind) {
    case 'boolean':
      return 'Sí/No';
    case 'number':
      return spec.type === 'integer' ? 'Número entero' : 'Número';
    case 'enum':
      return 'Una opción';
    case 'array-enum':
      return 'Lista de opciones';
    case 'array':
      return spec.itemType === 'integer' ? 'Lista de números enteros' : spec.itemType === 'number' ? 'Lista de números' : 'Lista de textos';
    case 'json':
      return spec.type.startsWith('array') ? 'Lista de objetos (JSON)' : 'Objeto (JSON)';
    case 'string':
      return isDateParam(spec.name) ? 'Fecha' : 'Texto';
  }
}

export function isDateParam(name: string): boolean {
  return /(posted_at|discovered_at|closed_at|revealed_at|round_date)_(gte|lte)$|^last_funding_round_date/.test(name);
}
