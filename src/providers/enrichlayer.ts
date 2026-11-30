import type { PricingPlan } from '../lib/pricing';
import type { OperationGroup, ProviderDefinition } from './types';

// Public pricing (USD): pay-as-you-go packs are one-time; annual plans are charged per year.
const PLANS: PricingPlan[] = [
  { id: 'payg10', label: '$10 · 100 créditos (pago único)', credits: 100, usd: 10 },
  { id: 'payg50', label: '$50 · 834 créditos (pago único)', credits: 834, usd: 50 },
  { id: 'payg100', label: '$100 · 3.788 créditos (pago único)', credits: 3788, usd: 100 },
  { id: 'payg500', label: '$500 · 20.834 créditos (pago único)', credits: 20834, usd: 500 },
  { id: 'payg1000', label: '$1.000 · 46.297 créditos (pago único)', credits: 46297, usd: 1000 },
  { id: 'starter', label: 'Starter · $588/año · 35.000 créditos', credits: 35000, usd: 588 },
  { id: 'growth', label: 'Growth · $3.588/año · 350.000 créditos', credits: 350000, usd: 3588 },
  { id: 'pro', label: 'Pro · $10.788/año · 1.258.600 créditos', credits: 1258600, usd: 10788 },
  { id: 'ultra', label: 'Ultra · $22.788/año · 2.954.000 créditos', credits: 2954000, usd: 22788 },
];

const GROUPS: OperationGroup[] = [
  {
    id: 'empresas',
    label: 'Empresas',
    paths: [
      '/api/v2/company',
      '/api/v2/company/resolve',
      '/api/v2/company/resolve-id',
      '/api/v2/company/profile-picture',
      '/api/v2/company/employees/',
      '/api/v2/company/employees/count',
      '/api/v2/company/employee/search/',
    ],
  },
  {
    id: 'personas',
    label: 'Personas',
    paths: ['/api/v2/profile', '/api/v2/profile/resolve', '/api/v2/person/profile-picture', '/api/v2/find/company/role/'],
  },
  {
    id: 'contacto',
    label: 'Contacto (datos personales)',
    personalData: true,
    paths: [
      '/api/v2/profile/resolve/email',
      '/api/v2/resolve/phone',
      '/api/v2/profile/email',
      '/api/v2/contact-api/personal-contact',
      '/api/v2/contact-api/personal-email',
      '/api/v2/disposable-email',
    ],
  },
  { id: 'empleo', label: 'Ofertas de empleo', paths: ['/api/v2/job', '/api/v2/company/job', '/api/v2/company/job/count'] },
  { id: 'busquedas', label: 'Búsquedas', paths: ['/api/v2/search/company', '/api/v2/search/person'] },
  { id: 'instituciones', label: 'Instituciones educativas', paths: ['/api/v2/school'] },
  { id: 'cuenta', label: 'Cuenta', paths: ['/api/v2/credit-balance'] },
];

const LABELS: Record<string, string> = {
  '/api/v2/company': 'Perfil de empresa',
  '/api/v2/company/resolve': 'Buscar empresa por nombre o dominio',
  '/api/v2/company/resolve-id': 'Buscar empresa por su número de identificación',
  '/api/v2/company/profile-picture': 'Logo de una empresa',
  '/api/v2/company/employees/': 'Listar empleados de una empresa',
  '/api/v2/company/employees/count': 'Contar empleados',
  '/api/v2/company/employee/search/': 'Buscar empleados por cargo',
  '/api/v2/profile': 'Perfil de persona',
  '/api/v2/profile/resolve': 'Buscar persona por nombre y empresa',
  '/api/v2/person/profile-picture': 'Foto de perfil de una persona',
  '/api/v2/find/company/role/': 'Buscar quién ocupa un cargo en una empresa',
  '/api/v2/profile/resolve/email': 'Buscar perfil a partir de un email',
  '/api/v2/resolve/phone': 'Buscar perfil a partir de un teléfono',
  '/api/v2/profile/email': 'Email laboral de una persona',
  '/api/v2/contact-api/personal-contact': 'Teléfonos personales de una persona',
  '/api/v2/contact-api/personal-email': 'Emails personales de una persona',
  '/api/v2/disposable-email': 'Verificar si un email es desechable',
  '/api/v2/job': 'Detalle de una oferta de empleo',
  '/api/v2/company/job': 'Ofertas publicadas por una empresa',
  '/api/v2/company/job/count': 'Contar ofertas de una empresa',
  '/api/v2/search/company': 'Buscar empresas',
  '/api/v2/search/person': 'Buscar personas',
  '/api/v2/school': 'Perfil de institución educativa',
  '/api/v2/credit-balance': 'Saldo de créditos',
};

export const enrichlayer: ProviderDefinition = {
  id: 'enrichlayer',
  name: 'EnrichLayer',
  tagline: 'Datos de empresas, personas, ofertas e instituciones educativas a partir de perfiles profesionales.',
  workspace: 'catalog',
  proxyPrefix: '/api-enrichlayer',
  openApiUrl: '/api-enrichlayer/docs/api/v2/openapi.json',
  pricingPlans: PLANS,
  defaultPlanId: 'payg100',
  groups: GROUPS,
  operationLabels: LABELS,
  balance: { path: '/api/v2/credit-balance', field: 'credit_balance' },
  // Only profile enrichment is saved. The resolve operations return a profile only with enrich_profile=enrich.
  persistence: {
    '/api/v2/profile': { type: 'enrichlayer.persona' },
    '/api/v2/profile/resolve': { type: 'enrichlayer.persona', when: (p) => p.enrich_profile === 'enrich' },
    '/api/v2/company': { type: 'enrichlayer.empresa' },
    '/api/v2/company/resolve': { type: 'enrichlayer.empresa', when: (p) => p.enrich_profile === 'enrich' },
  },
  methodNote: {
    paragraphs: [
      'EnrichLayer enriquece datos de empresas, personas, ofertas de empleo e instituciones educativas a partir de perfiles de una red profesional. Este módulo consulta su servicio de datos; no rastrea sitios directamente.',
      'Cada operación del menú se prueba por separado: completas los datos que pide, ves cuántos créditos va a usar y, al terminar, cuántos usó en realidad.',
    ],
    points: [
      {
        label: 'Costo:',
        text: 'cada operación consume créditos por consulta o por resultado, según su tipo. Las consultas que fallan no se cobran; algunas búsquedas sí cobran aunque no encuentren coincidencias, y la propia operación lo avisa.',
      },
      {
        label: 'Datos personales:',
        text: 'los emails y teléfonos personales solo deben usarse con fines autorizados y conforme a la Ley N.° 29733 de Protección de Datos Personales del Perú.',
      },
      { label: 'Reproducibilidad:', text: 'cada resultado tiene su nota «Fuente» con la solicitud exacta y el JSON crudo.' },
      {
        label: 'Guardado:',
        text: 'solo se guardan en la base de pruebas los perfiles de personas y empresas que consultas en «Reales», sin emails ni teléfonos personales. Las demás consultas no se guardan.',
      },
    ],
  },
};
