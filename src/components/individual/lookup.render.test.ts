import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COMPANY_ADAPTERS } from '../../lib/individual/company';
import { DEFAULT_COMPANY_OPTIONS, type CompanyFound } from '../../lib/individual/company/types';
import { JOBS_ADAPTERS } from '../../lib/individual/jobs';
import { DEFAULT_JOBS_OPTIONS, type JobsFound } from '../../lib/individual/jobs/types';
import type { KeyState } from '../../lib/individual/keys';
import { LOOKUP_PROVIDERS, runAll, type LookupProviderId, type ProviderRun } from '../../lib/individual/lookup';
import { createSimulatedCallTransport } from '../../lib/individual/simulation';
import { NOW, companyInput, envOf } from '../../lib/individual/testTransport';
import type { LookupView } from '../../lib/individual/useLookupRun';
import { CallsSourceSheet } from './CallsSourceSheet';
import { EmpresaResults } from './EmpresaResults';
import { EmpresaScreen } from './EmpresaScreen';
import { OfertasResults } from './OfertasResults';
import { OfertasScreen } from './OfertasScreen';

const noop = () => {};
const states = (own: LookupProviderId[] = []): Record<LookupProviderId, KeyState> => Object.fromEntries(LOOKUP_PROVIDERS.map((id) => [id, own.includes(id) ? 'own' : 'none'])) as Record<LookupProviderId, KeyState>;

const INPUT = companyInput({ name: 'Empresa Ejemplo Perú', domain: 'ejemplo.com', linkedinUrl: 'https://www.linkedin.com/company/ejemplo', country: 'PE' });

function viewOf<R>(runs: ProviderRun<R>[], providers: LookupProviderId[], mode: 'simulacion' | 'real' = 'simulacion'): LookupView<R> {
  return { status: 'done', mode, providers, current: null, runs, saves: {}, startedAt: 0, endedAt: 1 };
}

const simulated = () => envOf(createSimulatedCallTransport(11, { delayMs: [0, 0], now: () => NOW }));

describe('the company screen before a search', () => {
  const html = renderToStaticMarkup(createElement(EmpresaScreen, { keyStates: states(['lusha', 'theirstack']), storageOk: true, onOpenSettings: noop }));

  it('shows the heading, the four labelled fields, the five providers with their key state and the estimate', () => {
    expect(html).toContain('Enriquecer una empresa');
    for (const label of ['Nombre de la empresa', 'Dominio web', 'URL de LinkedIn de la empresa', 'País (opcional)']) expect(html).toContain(`>${label}</label>`);
    for (const name of ['EnrichLayer', 'Crustdata', 'TheirStack', 'People Data Labs', 'Lusha']) expect(html).toContain(name);
    expect(html).toContain('Tuya');
    expect(html).toContain('Sin clave');
    expect(html).toContain('Agrega tu clave en Configuración');
    expect(html).toContain('Contar empleados (+1 crédito)');
    expect(html).toContain('Cuadro 1.');
    expect(html).toContain('Buscar empresa');
    expect(html).toContain('Aún no hay resultados');
    expect(html).toContain('No acepta la URL de LinkedIn');
  });

  it('starts in Simulación, and says which inputs each provider can use', () => {
    expect(html).toMatch(/aria-pressed="true"[^>]*>Simulación</);
    expect(html).toContain('Usa uno solo, en este orden: URL de LinkedIn, dominio o nombre exacto.');
    expect(html).toContain('Falta: Necesita');
  });

  it('keeps its ids apart from the other screens, which stay mounted together', () => {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith('emp-') || id.startsWith('cuadro-'))).toBe(true);
  });
});

describe('the job-offer screen before a search', () => {
  const html = renderToStaticMarkup(createElement(OfertasScreen, { keyStates: states(['theirstack']), storageOk: false, onOpenSettings: noop }));

  it('shows the heading, the fields, the periods and the quantities', () => {
    expect(html).toContain('Ofertas de empleo de una empresa');
    for (const label of ['Nombre de la empresa', 'Dominio web', 'URL de LinkedIn de la empresa', 'País de las ofertas (opcional)', 'Publicadas en', 'Máximo de ofertas por proveedor']) expect(html).toContain(`>${label}</label>`);
    for (const days of [7, 15, 30, 60, 90]) expect(html).toContain(`Los últimos ${days} días`);
    for (const max of [5, 10, 25]) expect(html).toContain(`${max} ofertas</option>`);
    expect(html).toContain('Buscar ofertas');
    expect(html).toContain('Buscar primero la empresa (+2 créditos)');
  });

  it('lists People Data Labs and Lusha disabled with the reason', () => {
    expect(html.match(/No ofrece ofertas de empleo\./g)?.length).toBe(2);
    for (const id of ['peopledatalabs', 'lusha']) expect(html).toMatch(new RegExp(`<input type="checkbox"[^>]*disabled=""[^>]*aria-describedby="ofe-key-${id}"`));
    for (const id of ['theirstack', 'crustdata', 'enrichlayer']) expect(html).not.toMatch(new RegExp(`<input type="checkbox"[^>]*disabled=""[^>]*aria-describedby="ofe-key-${id}"`));
  });

  it('keeps its ids apart from the other screens', () => {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith('ofe-') || id.startsWith('cuadro-'))).toBe(true);
  });
});

describe('the results of a simulated company search', () => {
  it('numbers the figure and the tables, stamps the simulation, and gives every column a scope and a Fuente', async () => {
    const runs = await runAll(COMPANY_ADAPTERS, INPUT, DEFAULT_COMPANY_OPTIONS, simulated());
    const view = viewOf<CompanyFound>(runs, runs.map((r) => r.providerId));
    const html = renderToStaticMarkup(createElement(EmpresaResults, { view, storageOk: false, onRetrySave: noop, onOpenSettings: noop }));
    expect(html).toContain('Gráfico 1.');
    expect(html).toContain('Campos encontrados por proveedor');
    expect(html).toContain('Cuadro 2.');
    expect(html).toContain('Comparación por proveedor');
    expect(html).toContain('Cuadro 3.</span> Solicitudes');
    expect(html).toContain('Respuesta simulada');
    for (const row of ['Resultado', 'Créditos usados', 'Tiempo', 'Nombre', 'Dominio', 'Industria', 'Empleados', 'Sede / país', 'Fundación', 'LinkedIn', 'Descripción', 'Fuente']) {
      expect(html).toContain(`scope="row" class="row-label">${row}</th>`);
    }
    expect(html.match(/scope="col"/g)?.length).toBeGreaterThanOrEqual(6);
    expect(html.match(/Ver solicitudes y JSON/g)?.length).toBe(5);
    expect(html).toContain('Ver más');
    expect(html).toContain('Simulación: no se guarda nada en la base de pruebas.');
    expect(html).toContain('No se gastaron créditos.');
  });

  it('says what is saved in a real run and what is not, and why', async () => {
    const runs = await runAll(COMPANY_ADAPTERS, INPUT, DEFAULT_COMPANY_OPTIONS, simulated());
    const view = viewOf<CompanyFound>(runs, runs.map((r) => r.providerId), 'real');
    const html = renderToStaticMarkup(createElement(EmpresaResults, { view, storageOk: true, onRetrySave: noop, onOpenSettings: noop }));
    expect(html).not.toContain('Respuesta simulada');
    expect(html.match(/Este resultado no se guarda: el proveedor no tiene registro en la base\./g)?.length).toBe(2);
    expect(html.match(/Pendiente de guardar\./g)?.length).toBe(3);
    const off = renderToStaticMarkup(createElement(EmpresaResults, { view, storageOk: false, onRetrySave: noop, onOpenSettings: noop }));
    expect(off).toContain('La base de pruebas no está habilitada');
  });

  it('tells a provider that failed what to do, with the way to Configuración for a key', () => {
    const failed: ProviderRun<CompanyFound> = { providerId: 'crustdata', status: 'error', data: null, reason: null, failure: { kind: 'key', status: 401, message: 'Crustdata rechazó la clave.', fix: 'Revísala en Configuración.', settings: true }, calls: [], credits: 0, creditsEstimated: false, ms: null, save: null };
    const html = renderToStaticMarkup(createElement(EmpresaResults, { view: viewOf([failed], ['crustdata'], 'real'), storageOk: true, onRetrySave: noop, onOpenSettings: noop }));
    expect(html).toContain('Crustdata rechazó la clave.');
    expect(html).toContain('Ir a Configuración');
    expect(html).toContain('No se hizo ninguna solicitud');
  });

  it('shows the exact request and the raw answer of a provider in its Fuente sheet', async () => {
    const runs = await runAll(COMPANY_ADAPTERS, INPUT, DEFAULT_COMPANY_OPTIONS, simulated());
    const html = renderToStaticMarkup(createElement(CallsSourceSheet, { providers: ['crustdata'], runs, simulated: true, onClose: noop }));
    expect(html).toContain('Fuente de los datos');
    expect(html).toContain('POST /company/enrich');
    expect(html).toContain('Respuesta cruda del servicio');
    expect(html).toContain('professional_network_profile_urls');
    expect(html.toLowerCase()).not.toContain('x-integra-clave');
  });
});

describe('the results of a simulated job-offer search', () => {
  it('has two figures, the merged table with a tab per provider, safe links and the requests', async () => {
    const runs = await runAll(JOBS_ADAPTERS, INPUT, { ...DEFAULT_JOBS_OPTIONS, max: 25 }, simulated());
    const view = viewOf<JobsFound>(runs, runs.map((r) => r.providerId));
    const html = renderToStaticMarkup(createElement(OfertasResults, { view, storageOk: false, onRetrySave: noop, onOpenSettings: noop }));
    expect(html).toContain('Gráfico 1.');
    expect(html).toContain('Ofertas encontradas por proveedor');
    expect(html).toContain('Gráfico 2.');
    expect(html).toContain('Ofertas por ubicación');
    expect(html).toContain('Cuadro 3.</span> Ofertas');
    expect(html).toContain('Cuadro 4.</span> Solicitudes');
    expect(html).toContain('Respuesta simulada');
    expect(html.match(/role="tab"/g)?.length).toBe(4);
    for (const h of ['Proveedor', 'Título', 'Ubicación', 'Publicada', 'Modalidad', 'Enlace']) expect(html).toContain(`<span class="th">${h}</span>`);
    expect(html).toContain('target="_blank" rel="noopener noreferrer"');
    expect(html).not.toMatch(/<a [^>]*href="(?!https?:)/);
    expect(html.match(/Ver solicitudes y JSON/g)?.length).toBe(3);
    expect(html).toContain('Simulación: no se guarda nada en la base de pruebas.');
  });

  it('marks an offer another provider also returned, and notes which providers had none', () => {
    const run = (providerId: LookupProviderId, title: string): ProviderRun<JobsFound> => ({
      providerId,
      status: 'found',
      data: { jobs: [{ title, location: 'Lima, Perú', postedAt: '2026-12-10', modality: 'Remoto', url: 'https://example.com/1' }], total: 1, notes: [] },
      reason: null,
      failure: null,
      calls: [],
      credits: 1,
      creditsEstimated: false,
      ms: 5,
      save: null,
    });
    const miss: ProviderRun<JobsFound> = { providerId: 'enrichlayer', status: 'not_found', data: null, reason: 'EnrichLayer no tiene ofertas de esa empresa en ese período.', failure: null, calls: [], credits: 0, creditsEstimated: false, ms: null, save: null };
    const view = viewOf([run('theirstack', 'Analista de datos'), run('crustdata', 'ANALISTA DE DATOS'), miss], ['theirstack', 'crustdata', 'enrichlayer'], 'real');
    const html = renderToStaticMarkup(createElement(OfertasResults, { view, storageOk: true, onRetrySave: noop, onOpenSettings: noop }));
    expect(html).toContain('También en Crustdata');
    expect(html).toContain('También en TheirStack');
    expect(html).toContain('10/12/2026');
    expect(html).toContain('Sin ofertas');
    expect(html).toContain('EnrichLayer no tiene ofertas de esa empresa en ese período.');
    expect(html).not.toContain('Respuesta simulada');
  });
});
