import { describe, expect, it } from 'vitest';
import { summarizeProfile } from './profile';
import { buildCsv, buildReport, exportRows, EXPORT_HEADERS } from './report';
import type { LeadMeta, LeadOutcome, ProviderCode, ResultCode, MethodCode } from './types';

const EL_FULL = {
  full_name: 'Juan Pérez',
  headline: 'Gerente comercial',
  occupation: 'Gerente comercial en Telefónica',
  city: 'Lima',
  country: 'PE',
  experiences: [
    { company: 'Telefónica del Perú', title: 'Gerente comercial', ends_at: null },
    { company: 'Claro', title: 'Jefe de ventas', ends_at: { year: 2019 } },
  ],
  education: [{ school: 'Universidad de Lima', degree_name: 'Licenciatura' }],
  skills: ['Ventas', 'Negociación'],
};

const CD_FULL = [
  {
    matched_on: '1',
    matches: [
      {
        person_data: {
          crustdata_person_id: 1,
          basic_profile: { name: 'Ana Rojas', headline: 'CEO en Retool', current_title: 'CEO', location: { raw: 'Lima, Peru' } },
          experience: { employment_details: { current: [{ name: 'Retool', title: 'CEO' }], past: [{ name: 'Otra', title: 'Analista' }] } },
          education: { schools: [{ school: 'PUCP', degree: 'Bachelor' }] },
          skills: { professional_network_skills: ['a', 'b', 'c'] },
        },
      },
    ],
  },
];

describe('summarizeProfile', () => {
  it('summarizes an EnrichLayer profile', () => {
    expect(summarizeProfile('enrichlayer', EL_FULL)).toEqual({
      name: 'Juan Pérez',
      headline: 'Gerente comercial',
      currentJob: 'Gerente comercial',
      company: 'Telefónica del Perú',
      location: 'Lima, PE',
      education: 'Universidad de Lima',
      experienceCount: 2,
      skillsCount: 2,
    });
  });

  it('summarizes a Crustdata enrich answer (array of results)', () => {
    expect(summarizeProfile('crustdata', CD_FULL)).toEqual({
      name: 'Ana Rojas',
      headline: 'CEO en Retool',
      currentJob: 'CEO',
      company: 'Retool',
      location: 'Lima, Peru',
      education: 'PUCP',
      experienceCount: 2,
      skillsCount: 3,
    });
  });

  it('is empty for a missing profile', () => {
    expect(summarizeProfile('enrichlayer', null)).toEqual({
      name: null,
      headline: null,
      currentJob: null,
      company: null,
      location: null,
      education: null,
      experienceCount: 0,
      skillsCount: null,
    });
  });
});

const metas: LeadMeta[] = [
  { idOportunidad: 1, country: 'PE', segment: 'Fase IP' },
  { idOportunidad: 2, country: 'PE', segment: 'Nuevo' },
  { idOportunidad: 3, country: 'CO', segment: 'Nuevo' },
  { idOportunidad: 4, country: 'MX', segment: null },
];

function outcome(providerId: ProviderCode, idOportunidad: number, result: ResultCode, extra: Partial<LeadOutcome> = {}): LeadOutcome {
  return {
    providerId,
    idOportunidad,
    result,
    method: null,
    confidence: null,
    credits: 0,
    idConsulta: null,
    profileUrl: null,
    profile: null,
    candidates: [],
    reason: null,
    manuallyReviewed: false,
    ...extra,
  };
}

const m = (c: MethodCode) => c;

const outcomes: LeadOutcome[] = [
  outcome('enrichlayer', 1, 'encontrado', { method: m('celular'), credits: 4, confidence: 0.92, profile: EL_FULL, profileUrl: 'https://www.linkedin.com/in/jcp' }),
  outcome('enrichlayer', 2, 'requiere_revision', { method: m('email'), credits: 4 }),
  outcome('enrichlayer', 3, 'no_encontrado'),
  outcome('enrichlayer', 4, 'encontrado', { method: m('email'), credits: 4, confidence: 0.88, profile: { full_name: 'Luis Soto', headline: 'Analista' } }),
  outcome('crustdata', 1, 'encontrado', { method: m('email'), credits: 2, profile: CD_FULL }),
  outcome('crustdata', 2, 'error'),
  outcome('crustdata', 3, 'omitido'),
  outcome('crustdata', 4, 'no_encontrado'),
];

describe('buildReport', () => {
  const r = buildReport(metas, outcomes, ['enrichlayer', 'crustdata']);

  it('computes match rate, counts, methods and credits per provider', () => {
    const el = r.providers.find((p) => p.providerId === 'enrichlayer')!;
    expect(el.total).toBe(4);
    expect(el.counts).toEqual({ encontrado: 2, requiere_revision: 1, no_encontrado: 1, error: 0, omitido: 0 });
    expect(el.matchRate).toBe(0.5);
    expect(el.byMethod).toEqual({ linkedin: 0, celular: 1, email: 1, nombre_empresa: 0, nombre_pais: 0 });
    expect(el.credits).toBe(12);
    expect(el.creditsPerFound).toBe(6);
    const cd = r.providers.find((p) => p.providerId === 'crustdata')!;
    expect(cd.matchRate).toBe(0.25);
    expect(cd.creditsPerFound).toBe(2);
  });

  it('measures how complete the found profiles are', () => {
    const el = r.providers.find((p) => p.providerId === 'enrichlayer')!;
    expect(el.profilesWithData).toBe(2);
    expect(el.completeness?.headline).toEqual({ count: 2, rate: 1 });
    expect(el.completeness?.education).toEqual({ count: 1, rate: 0.5 });
    expect(el.completeness?.experience).toEqual({ count: 1, rate: 0.5 });
    expect(el.completeness?.skills).toEqual({ count: 1, rate: 0.5 });
    expect(el.completeness?.location).toEqual({ count: 1, rate: 0.5 });
  });

  it('has no completeness when no found profile is in memory', () => {
    const none = buildReport(metas, [outcome('enrichlayer', 1, 'encontrado')], ['enrichlayer']);
    expect(none.providers[0].completeness).toBeNull();
  });

  it('breaks the rate down by country and segment (found by any provider)', () => {
    const pe = r.byCountry.find((g) => g.key === 'PE')!;
    expect(pe).toMatchObject({ total: 2, found: 1, rate: 0.5 });
    expect(r.byCountry.find((g) => g.key === 'CO')).toMatchObject({ total: 1, found: 0, rate: 0 });
    expect(r.byCountry.find((g) => g.key === 'MX')).toMatchObject({ total: 1, found: 1, rate: 1 });
    expect(r.bySegment.find((g) => g.key === 'Nuevo')).toMatchObject({ total: 2, found: 0 });
    expect(r.bySegment.find((g) => g.label === 'Sin dato')).toMatchObject({ total: 1, found: 1 });
    expect(r.anyFound).toBe(2);
  });
});

describe('CSV export', () => {
  const rows = exportRows(metas, outcomes);
  const csv = buildCsv(rows);

  it('starts with a BOM, uses CRLF and has the expected columns', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split('\r\n').filter(Boolean);
    expect(lines[0]).toBe(EXPORT_HEADERS.join(','));
    expect(lines).toHaveLength(1 + outcomes.length);
  });

  it('never exports mobile or email columns', () => {
    const header = EXPORT_HEADERS.join(',').toLowerCase();
    expect(header).not.toContain('celular');
    expect(header).not.toContain('email');
    expect(header).not.toContain('correo');
    expect(header).not.toContain('nombre,');
  });

  it('writes the result, method, profile link and profile summary of a found lead', () => {
    const line = csv.slice(1).split('\r\n')[1];
    expect(line).toBe('1,PE,Fase IP,EnrichLayer,Encontrado,Celular,0.92,4,https://www.linkedin.com/in/jcp,Gerente comercial,Gerente comercial,Telefónica del Perú,"Lima, PE",Universidad de Lima,2,2');
  });

  it('quotes commas and quotes, and neutralizes spreadsheet formulas', () => {
    const tricky = buildCsv([
      { ...rows[0], headline: '=HYPERLINK("http://x")', company: 'Acme, Inc.' },
    ]);
    const line = tricky.slice(1).split('\r\n')[1];
    expect(line).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(line).toContain('"Acme, Inc."');
  });
});
