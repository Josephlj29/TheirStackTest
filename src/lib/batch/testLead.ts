// Fictional lead factory shared by the unit tests. Not imported by the app.

import type { Lead } from './types';

export function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    idOportunidad: 1,
    idAlumno: null,
    firstName: 'Juan Carlos',
    lastName: 'Pérez',
    secondLastName: 'Gómez',
    phone: '+51900000001',
    email: 'juan.perez@empresa.example',
    country: 'PE',
    company: 'Telefónica del Perú',
    jobTitle: 'Gerente comercial',
    segment: 'Fase IP',
    ...overrides,
  };
}

/** Leads 1..n with distinct, fictional contact data. */
export function makeLeads(n: number, overrides: Partial<Lead> | ((i: number) => Partial<Lead>) = {}): Lead[] {
  return Array.from({ length: n }, (_, k) => {
    const i = k + 1;
    const extra = typeof overrides === 'function' ? overrides(i) : overrides;
    return makeLead({
      idOportunidad: i,
      phone: `+51900000${String(i).padStart(3, '0')}`,
      email: `persona${i}@empresa.example`,
      ...extra,
    });
  });
}
