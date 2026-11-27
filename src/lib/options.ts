// Predefined values for every filter combo. Labels are UI copy (Spanish);
// values are the exact tokens the TheirStack API expects.

export interface Option<T extends string | number = string> {
  value: T;
  label: string;
}

export const COUNTRIES: Option[] = [
  { value: 'PE', label: 'Perú' },
  { value: 'MX', label: 'México' },
  { value: 'CO', label: 'Colombia' },
  { value: 'CL', label: 'Chile' },
  { value: 'AR', label: 'Argentina' },
  { value: 'EC', label: 'Ecuador' },
  { value: 'BO', label: 'Bolivia' },
  { value: 'UY', label: 'Uruguay' },
  { value: 'PY', label: 'Paraguay' },
  { value: 'CR', label: 'Costa Rica' },
  { value: 'PA', label: 'Panamá' },
  { value: 'DO', label: 'República Dominicana' },
  { value: 'BR', label: 'Brasil' },
  { value: 'ES', label: 'España' },
  { value: 'US', label: 'Estados Unidos' },
];

export const LATAM = ['PE', 'MX', 'CO', 'CL', 'AR', 'EC', 'BO', 'UY', 'PY', 'CR', 'PA', 'DO'];

export const MAX_AGE_DAYS: Option<number>[] = [
  { value: 1, label: 'Último día' },
  { value: 7, label: 'Última semana' },
  { value: 15, label: 'Últimos 15 días' },
  { value: 30, label: 'Últimos 30 días' },
  { value: 60, label: 'Últimos 60 días' },
  { value: 90, label: 'Últimos 90 días' },
  { value: 180, label: 'Últimos 6 meses' },
];

export const SENIORITY: Option[] = [
  { value: 'junior', label: 'Junior' },
  { value: 'mid_level', label: 'Semi senior' },
  { value: 'senior', label: 'Senior' },
  { value: 'staff', label: 'Staff / Líder' },
  { value: 'c_level', label: 'Gerencia (C-level)' },
];

export const WORKPLACE: Option[] = [
  { value: 'remote', label: 'Remoto' },
  { value: 'hybrid', label: 'Híbrido' },
  { value: 'on_site', label: 'Presencial' },
];

export const EMPLOYMENT: Option[] = [
  { value: 'full_time', label: 'Tiempo completo' },
  { value: 'part_time', label: 'Medio tiempo' },
  { value: 'contract', label: 'Contrato' },
  { value: 'temporary', label: 'Temporal' },
  { value: 'internship', label: 'Prácticas' },
  { value: 'freelance', label: 'Freelance' },
];

/** Role families: each expands to several keyword patterns for `job_title_or` (no commas allowed). */
export const ROLE_FAMILIES: (Option & { titles: string[] })[] = [
  {
    value: 'data',
    label: 'Datos y analítica',
    titles: ['data analyst', 'analista de datos', 'data engineer', 'ingeniero de datos', 'data scientist', 'cientifico de datos', 'business intelligence', 'bi analyst'],
  },
  {
    value: 'software',
    label: 'Desarrollo de software',
    titles: ['software engineer', 'developer', 'desarrollador', 'programador', 'full stack', 'backend', 'frontend'],
  },
  {
    value: 'projects',
    label: 'Gestión de proyectos',
    titles: ['project manager', 'jefe de proyectos', 'gestor de proyectos', 'scrum master', 'pmo', 'product owner'],
  },
  {
    value: 'security',
    label: 'Ciberseguridad',
    titles: ['ciberseguridad', 'cybersecurity', 'security analyst', 'seguridad de la informacion', 'pentester', 'soc analyst'],
  },
  {
    value: 'education',
    label: 'Docencia y e-learning',
    titles: ['docente', 'instructor', 'diseñador instruccional', 'instructional designer', 'e-learning', 'capacitador'],
  },
  {
    value: 'finance',
    label: 'Finanzas y contabilidad',
    titles: ['analista financiero', 'financial analyst', 'contador', 'accountant', 'controller', 'tesoreria'],
  },
  {
    value: 'mining',
    label: 'Minería e ingeniería',
    titles: ['ingeniero de minas', 'mining engineer', 'geologo', 'ingeniero de procesos', 'ingeniero de mantenimiento'],
  },
  {
    value: 'hr',
    label: 'Recursos humanos',
    titles: ['recursos humanos', 'human resources', 'reclutador', 'recruiter', 'talent acquisition', 'gestion humana'],
  },
  {
    value: 'marketing',
    label: 'Marketing digital',
    titles: ['marketing digital', 'digital marketing', 'growth', 'seo', 'community manager', 'performance marketing'],
  },
  {
    value: 'logistics',
    label: 'Logística y cadena de suministro',
    titles: ['logistica', 'logistics', 'supply chain', 'cadena de suministro', 'compras', 'procurement'],
  },
];

/** Skills searched in the job description (patterns, not catalog slugs, so no lookup is needed). */
export const SKILLS: Option[] = [
  { value: 'python', label: 'Python' },
  { value: 'sql', label: 'SQL' },
  { value: 'power bi', label: 'Power BI' },
  { value: 'excel', label: 'Excel' },
  { value: 'tableau', label: 'Tableau' },
  { value: 'aws', label: 'AWS' },
  { value: 'azure', label: 'Azure' },
  { value: 'sap', label: 'SAP' },
  { value: 'scrum', label: 'Scrum' },
  { value: 'pmp', label: 'PMP' },
  { value: 'java', label: 'Java' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'ingles', label: 'Inglés' },
];

export const COMPANY_SIZE: (Option & { min?: number; max?: number })[] = [
  { value: 'any', label: 'Cualquier tamaño' },
  { value: 'micro', label: '1–50 empleados', min: 1, max: 50 },
  { value: 'small', label: '51–200 empleados', min: 51, max: 200 },
  { value: 'medium', label: '201–1 000 empleados', min: 201, max: 1000 },
  { value: 'large', label: '1 001–5 000 empleados', min: 1001, max: 5000 },
  { value: 'xlarge', label: 'Más de 5 000 empleados', min: 5001 },
];

export const COMPANY_TYPE: Option[] = [
  { value: 'all', label: 'Todas' },
  { value: 'direct_employer', label: 'Empleador directo' },
  { value: 'recruiting_agency', label: 'Agencia de reclutamiento' },
];

export const MIN_SALARY: Option<number>[] = [
  { value: 0, label: 'Sin mínimo' },
  { value: 12000, label: 'USD 12 000 / año' },
  { value: 24000, label: 'USD 24 000 / año' },
  { value: 36000, label: 'USD 36 000 / año' },
  { value: 60000, label: 'USD 60 000 / año' },
];

export const FUNDING_STAGES: Option[] = [
  { value: 'pre_seed', label: 'Pre-seed' },
  { value: 'seed', label: 'Seed' },
  { value: 'series_a', label: 'Serie A' },
  { value: 'series_b', label: 'Serie B' },
  { value: 'series_c', label: 'Serie C' },
  { value: 'private_equity', label: 'Private equity' },
];

export const JOB_ORDER: Option[] = [
  { value: 'date_posted', label: 'Más recientes' },
  { value: 'discovered_at', label: 'Descubiertas hace poco' },
  { value: 'salary', label: 'Mayor salario' },
];

export const COMPANY_ORDER: Option[] = [
  { value: 'num_jobs_found', label: 'Más ofertas que coinciden' },
  { value: 'num_jobs_last_30_days', label: 'Más ofertas en 30 días' },
  { value: 'employee_count', label: 'Más empleados' },
  { value: 'relevance', label: 'Relevancia' },
];

/** Job sources, as the domains TheirStack matches in `url_domain_or` / `url_domain_not`. */
export const PLATFORMS: Option[] = [
  { value: 'linkedin.com', label: 'LinkedIn' },
  { value: 'indeed.com', label: 'Indeed' },
  { value: 'computrabajo.com', label: 'Computrabajo' },
  { value: 'glassdoor.com', label: 'Glassdoor' },
  { value: 'occ.com.mx', label: 'OCCMundial' },
  { value: 'infojobs.net', label: 'InfoJobs' },
  { value: 'greenhouse.io', label: 'Greenhouse (ATS)' },
  { value: 'lever.co', label: 'Lever (ATS)' },
  { value: 'workable.com', label: 'Workable (ATS)' },
  { value: 'ashbyhq.com', label: 'Ashby (ATS)' },
];

export const PLATFORM_MODE: Option<'include' | 'exclude'>[] = [
  { value: 'include', label: 'Solo estas plataformas' },
  { value: 'exclude', label: 'Excluir estas plataformas' },
];

export const LIMITS: Option<number>[] = [
  { value: 5, label: '5' },
  { value: 10, label: '10' },
  { value: 25, label: '25' },
  // The API caps `limit` at 25 on the free plan and 500 on paid plans.
  { value: 50, label: '50 (plan pagado)' },
];

export function labelOf<T extends string | number>(options: Option<T>[], value: T): string {
  return options.find((o) => o.value === value)?.label ?? String(value);
}
