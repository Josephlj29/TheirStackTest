// SYNTHETIC sample data, shaped like real TheirStack responses.
// Used only when the user explicitly loads the example (e.g. no API key yet).
// Every company and job below is invented; the UI labels it as "Datos de ejemplo".

import type { Company, Job, SearchResponse } from '../api/theirstack';

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

const companies = {
  andina: {
    id: 'sample-andina',
    name: 'Andina Retail S.A.',
    domain: 'andinaretail.example',
    industry: 'Retail',
    country: 'Peru',
    country_code: 'PE',
    city: 'Lima',
    employee_count: 4200,
    employee_count_range: '1001-5000',
    num_jobs_last_30_days: 38,
    founded_year: 1998,
    is_recruiting_agency: false,
    url: 'https://andinaretail.example',
    technology_slugs: ['python', 'sql', 'power-bi', 'sap'],
  },
  pacifico: {
    id: 'sample-pacifico',
    name: 'Banco Pacífico Sur',
    domain: 'pacificosur.example',
    industry: 'Banking',
    country: 'Peru',
    country_code: 'PE',
    city: 'Lima',
    employee_count: 9800,
    employee_count_range: '5001-10000',
    num_jobs_last_30_days: 112,
    founded_year: 1972,
    is_recruiting_agency: false,
    url: 'https://pacificosur.example',
    technology_slugs: ['python', 'aws', 'spark', 'sql', 'tableau'],
  },
  novalog: {
    id: 'sample-novalog',
    name: 'NovaLog Perú',
    domain: 'novalog.example',
    industry: 'Transportation, Logistics, Supply Chain and Storage',
    country: 'Peru',
    country_code: 'PE',
    city: 'Arequipa',
    employee_count: 640,
    employee_count_range: '501-1000',
    num_jobs_last_30_days: 9,
    founded_year: 2011,
    is_recruiting_agency: false,
    technology_slugs: ['power-bi', 'excel', 'sql'],
  },
  lumen: {
    id: 'sample-lumen',
    name: 'Grupo Lumen Salud',
    domain: 'lumensalud.example',
    industry: 'Hospitals and Health Care',
    country: 'Peru',
    country_code: 'PE',
    city: 'Lima',
    employee_count: 2300,
    employee_count_range: '1001-5000',
    num_jobs_last_30_days: 27,
    founded_year: 2004,
    is_recruiting_agency: false,
    technology_slugs: ['python', 'azure', 'databricks'],
  },
  cordillera: {
    id: 'sample-cordillera',
    name: 'Minera Cordillera',
    domain: 'cordillera.example',
    industry: 'Mining',
    country: 'Peru',
    country_code: 'PE',
    city: 'Cajamarca',
    employee_count: 5600,
    employee_count_range: '5001-10000',
    num_jobs_last_30_days: 4,
    founded_year: 1993,
    is_recruiting_agency: false,
    technology_slugs: ['sap', 'power-bi', 'excel'],
  },
} satisfies Record<string, Company>;

type Seed = [string, keyof typeof companies, string, 'remote' | 'hybrid' | 'on_site', string, number, number | null, number | null, string[]];

const seeds: Seed[] = [
  ['Analista de Datos Jr.', 'andina', 'junior', 'hybrid', 'Lima, Lima, Peru', 2, 14400, 18000, ['sql', 'excel', 'power-bi']],
  ['Data Engineer', 'pacifico', 'mid_level', 'remote', 'Lima, Lima, Peru', 3, 30000, 38000, ['python', 'spark', 'aws', 'sql']],
  ['BI Developer (Power BI)', 'novalog', 'mid_level', 'hybrid', 'Arequipa, Arequipa, Peru', 5, null, null, ['power-bi', 'sql', 'dax']],
  ['Científico de Datos', 'lumen', 'senior', 'remote', 'Lima, Lima, Peru', 6, 42000, 55000, ['python', 'azure', 'databricks']],
  ['Analista de Inteligencia Comercial', 'cordillera', 'junior', 'on_site', 'Cajamarca, Cajamarca, Peru', 8, 16800, 21600, ['excel', 'power-bi', 'sap']],
  ['Ingeniero de Datos Senior', 'pacifico', 'senior', 'hybrid', 'Lima, Lima, Peru', 9, 48000, 60000, ['python', 'aws', 'airflow']],
  ['Analista de Datos de Marketing', 'andina', 'mid_level', 'hybrid', 'Lima, Lima, Peru', 11, 21000, 26000, ['sql', 'google-analytics', 'python']],
  ['Practicante de Analítica', 'lumen', 'junior', 'on_site', 'Lima, Lima, Peru', 14, 6000, 7200, ['excel', 'sql']],
];

// Synthetic source URLs: real platform hostnames, invented paths that resolve to nothing.
const SAMPLE_SOURCES = ['www.linkedin.com', 'pe.computrabajo.com', 'pe.indeed.com', 'boards.greenhouse.io'];
const SAMPLE_PATHS = ['jobs/view', 'oferta-trabajo', 'viewjob', 'ejemplo/jobs'];

export const SAMPLE_JOBS: SearchResponse<Job> = {
  metadata: { total_results: null, total_companies: null, truncated_results: 0, truncated_companies: 0 },
  data: seeds.map(([title, key, seniority, place, location, days, min, max, tech], i) => {
    const c = companies[key];
    return {
      id: 900000 + i,
      job_title: title,
      normalized_title: null,
      url: `https://jobs.example/${900000 + i}`,
      source_url: `https://${SAMPLE_SOURCES[i % SAMPLE_SOURCES.length]}/${SAMPLE_PATHS[i % SAMPLE_SOURCES.length]}/${900000 + i}`,
      date_posted: daysAgo(days).slice(0, 10),
      discovered_at: daysAgo(days),
      company: c.name,
      company_domain: c.domain,
      company_object: c,
      location,
      short_location: location.split(',')[0],
      long_location: location,
      country: 'Peru',
      country_code: 'PE',
      remote: place === 'remote',
      hybrid: place === 'hybrid',
      seniority,
      employment_statuses: [i === 7 ? 'internship' : 'full_time'],
      salary_string: min ? `S/ ${Math.round(min / 12 / 0.27).toLocaleString('es-PE')} - ${Math.round((max ?? min) / 12 / 0.27).toLocaleString('es-PE')} mensuales` : null,
      min_annual_salary_usd: min,
      max_annual_salary_usd: max,
      avg_annual_salary_usd: min && max ? (min + max) / 2 : min,
      technology_slugs: tech,
      keyword_slugs: ['analisis-de-datos', 'reporting'],
      description:
        'Ejemplo sintético. Buscamos un profesional para construir reportes y modelos de datos que apoyen la toma de decisiones del negocio.\n\nResponsabilidades:\n- Diseñar y mantener tableros.\n- Modelar datos desde diversas fuentes.\n- Presentar hallazgos a las áreas usuarias.\n\nRequisitos:\n- Formación en ingeniería, estadística o afines.\n- Manejo de ' +
        tech.join(', ') +
        '.',
      easy_apply: i % 2 === 0,
      has_blurred_data: false,
    };
  }),
};

export const SAMPLE_COMPANIES: SearchResponse<Company> = {
  metadata: { total_results: null, total_companies: null },
  data: Object.values(companies).map((c) => {
    const jobs = SAMPLE_JOBS.data.filter((j) => j.company === c.name);
    return {
      ...c,
      num_jobs: c.num_jobs_last_30_days * 4,
      num_jobs_found: jobs.length,
      long_description: `Ejemplo sintético. ${c.name} es una empresa del sector ${c.industry.toLowerCase()} con sede en ${c.city}.`,
      jobs_found: jobs,
      has_blurred_data: false,
    };
  }),
};
