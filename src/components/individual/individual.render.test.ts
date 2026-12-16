import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createSimulatedTransport } from '../../lib/batch/simulate';
import { PROVIDER_CODES } from '../../lib/batch/config';
import type { ProviderCode } from '../../lib/batch/types';
import { executePlans } from '../../lib/individual/executor';
import type { KeyState } from '../../lib/individual/keys';
import { EMPTY_PERSON_FORM, buildPersonLead } from '../../lib/individual/person';
import { defaultSelection, planRuns } from '../../lib/individual/planner';
import type { PersonRunView } from '../../lib/individual/usePersonRun';
import { CAPABILITIES } from './capabilities';
import { PersonResults } from './PersonResults';
import { PersonaScreen } from './PersonaScreen';
import { ProviderSourceSheet } from './ProviderSourceSheet';

const noop = () => {};
const states = (own: ProviderCode[] = []): Record<ProviderCode, KeyState> => Object.fromEntries(PROVIDER_CODES.map((id) => [id, own.includes(id) ? 'own' : 'none'])) as Record<ProviderCode, KeyState>;

describe('the capability registry', () => {
  it('lists Persona, Empresa and Ofertas de empleo, each with its own screen', () => {
    expect(CAPABILITIES.map((c) => c.label)).toEqual(['Persona', 'Empresa', 'Ofertas de empleo']);
    const ctx = { keyStates: states(), theirstackKey: 'none' as KeyState, storageOk: false, onOpenSettings: noop, preselect: null };
    const headings = { persona: 'Enriquecer una persona', empresa: 'Enriquecer una empresa', ofertas: 'Ofertas de empleo de una empresa' };
    for (const [id, heading] of Object.entries(headings)) {
      const html = renderToStaticMarkup(CAPABILITIES.find((c) => c.id === id)!.render(ctx) as never);
      expect(html).toContain(heading);
      expect(html).not.toContain('Esta consulta se habilita en la siguiente actualización.');
    }
  });
});

describe('the person screen before a search', () => {
  const html = renderToStaticMarkup(createElement(PersonaScreen, { keyStates: states(['lusha']), storageOk: true, onOpenSettings: noop, preselect: null }));

  it('shows the heading, the nine labelled fields, the providers with their key state and the estimate', () => {
    expect(html).toContain('Enriquecer una persona');
    for (const label of ['Nombres', 'Apellido paterno', 'Apellido materno', 'Celular', 'Email', 'Empresa', 'Cargo', 'País', 'URL de LinkedIn']) expect(html).toContain(`>${label}</label>`);
    expect(html).toContain('Tuya');
    expect(html).toContain('Sin clave');
    expect(html).toContain('Agrega tu clave en Configuración');
    expect(html).toContain('Detenerse en el primer acierto');
    expect(html).toContain('Probar cada método por separado');
    expect(html).toContain('Cuadro 1.');
    expect(html).toContain('Buscar perfil');
    expect(html).toContain('Aún no hay resultados');
  });

  it('starts in Simulación and offers the method of each provider with the reason when it cannot run', () => {
    expect(html).toMatch(/aria-pressed="true"[^>]*>Simulación</);
    expect(html).toContain('Falta: URL de LinkedIn');
    expect(html).toContain('Perfil completo');
  });

  it('arrives with only the provider chosen in Explorar', () => {
    const only = renderToStaticMarkup(createElement(PersonaScreen, { keyStates: states(), storageOk: false, onOpenSettings: noop, preselect: { provider: 'peopledatalabs', nonce: 1 } }));
    const checked = [...only.matchAll(/<input [^>]*aria-describedby="ind-key-(\w+)"[^>]*>/g)].filter((m) => m[0].includes('checked=""')).map((m) => m[1]);
    expect(checked).toEqual(['peopledatalabs']);
  });
});

describe('the results of a simulated search', () => {
  async function view(strategy: 'first_hit' | 'each_method'): Promise<PersonRunView> {
    const { lead } = buildPersonLead({ ...EMPTY_PERSON_FORM, firstName: 'Ana', lastName: 'Quispe', email: 'ana@x.example', company: 'Empresa Ejemplo', country: 'PE', linkedin: 'linkedin.com/in/ana-quispe-ejemplo' });
    const selection = defaultSelection();
    const plan = planRuns({ lead, selection, strategy, mode: 'simulacion', keys: states() as never });
    const records = await executePlans({ lead, plans: plan.runs, transport: createSimulatedTransport([lead], 3, { delayMs: [0, 0] }), simulated: true, signal: new AbortController().signal, now: () => 0, sleep: async () => {} });
    return { status: 'done', mode: 'simulacion', strategy, plans: plan.runs, records, current: null, startedAt: 0, endedAt: 1, saves: {} };
  }

  it('numbers the figure and the tables, stamps the simulation and gives every provider column a scope and a Fuente', async () => {
    const html = renderToStaticMarkup(createElement(PersonResults, { view: await view('first_hit'), storageOk: false, onAccept: async () => {}, onDiscard: noop, onRetrySave: noop }));
    expect(html).toContain('Gráfico 1.');
    expect(html).toContain('Campos encontrados por proveedor');
    expect(html).toContain('Cuadro 2.');
    expect(html).toContain('Respuesta simulada');
    for (const row of ['Resultado', 'Método que acertó', 'Confianza', 'Créditos usados', 'Tiempo', 'Nombre', 'Titular', 'Empresa actual', 'Cargo', 'Ubicación', 'LinkedIn', 'Experiencia (n.º)', 'Educación (n.º)', 'Fuente']) {
      expect(html).toContain(`scope="row" class="row-label">${row}</th>`);
    }
    expect((html.match(/scope="col"/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect((html.match(/Ver solicitudes y JSON/g) ?? []).length).toBe(4);
    expect(html).toMatch(/Cuadro (3|4)\.<\/span> Intentos/);
    expect(html).not.toContain('Métodos por proveedor');
  });

  it('adds the table of methods when each method was tried on its own', async () => {
    const html = renderToStaticMarkup(createElement(PersonResults, { view: await view('each_method'), storageOk: false, onAccept: async () => {}, onDiscard: noop, onRetrySave: noop }));
    expect(html).toContain('Cuadro 3.</span> Métodos por proveedor');
    expect(html).toMatch(/Cuadro (4|5)\.<\/span> Intentos/);
  });

  it('shows the exact request and the raw answer of a provider in its Fuente sheet', async () => {
    const v = await view('first_hit');
    const html = renderToStaticMarkup(createElement(ProviderSourceSheet, { providers: ['enrichlayer'], records: v.records, simulated: true, onClose: noop }));
    expect(html).toContain('Fuente de los datos');
    expect(html).toContain('GET /api/v2/profile');
    expect(html).toContain('Respuesta cruda del servicio');
    expect(html.toLowerCase()).not.toContain('x-integra-clave');
  });
});
