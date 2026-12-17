import { DEFAULT_PLAN_ID, PRICING_PLANS } from '../lib/pricing';
import type { ProviderDefinition } from './types';

export const theirstack: ProviderDefinition = {
  id: 'theirstack',
  name: 'TheirStack',
  tagline: 'Ofertas de empleo y empresas según lo que publican.',
  workspace: 'theirstack',
  proxyPrefix: '/api-theirstack',
  openApiUrl: '/api-theirstack/openapi.json',
  pricingPlans: PRICING_PLANS,
  defaultPlanId: DEFAULT_PLAN_ID,
  // Keys kept from before the module became multi-provider, so saved choices survive.
  planStorageKey: 'theirstack-explorer.reference-plan',
  methodNoteStorageKey: 'integra-scraping-test:nota-metodologica',
  methodNote: {
    paragraphs: [
      'Submódulo de prueba de Integra para evaluar la extracción de ofertas y empresas en la investigación del mercado laboral de BSG Institute.',
      'Los datos vienen de TheirStack, que reúne ofertas de portales (LinkedIn, Indeed, Computrabajo, Glassdoor, entre otros) y de sitios de carrera de empresas (ATS como Greenhouse o Lever). Este módulo consulta su servicio de datos; no rastrea sitios directamente.',
    ],
    points: [
      {
        label: 'Plataforma:',
        text: 'TheirStack guarda cada oferta con la primera fuente donde la encontró; filtrar por plataforma puede dejar fuera ofertas vistas antes en otro sitio.',
      },
      { label: 'Costo:', text: 'cada registro devuelto consume 1 crédito; el medidor lo muestra antes de ejecutar.' },
      { label: 'Reproducibilidad:', text: 'cada bloque tiene su nota «Fuente» con la solicitud exacta y el JSON crudo.' },
    ],
  },
};
