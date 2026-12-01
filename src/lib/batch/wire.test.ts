import { describe, expect, it } from 'vitest';
import { defaultConfig } from './config';
import { makeLead } from './testLead';
import { buildRegistrarPayload, containsContactData, sanitizeRegistros, scrubText, toIntentoRpc, toResultadoRpc, sanitizeIntento, sanitizeResultado } from './wire';

describe('buildRegistrarPayload', () => {
  const secret = makeLead({
    idOportunidad: 501,
    idAlumno: 9,
    firstName: 'Zacarías',
    lastName: 'Quispe',
    phone: '+51987654321',
    email: 'zacarias.quispe@empresa.example',
    company: 'Telefónica del Perú',
    jobTitle: 'Gerente comercial',
    segment: 'Fase IP',
  });

  it('carries only the Integra key, flags and country/segment: no contact data, name or company', () => {
    const payload = buildRegistrarPayload('Piloto', defaultConfig(), [secret]);
    const json = JSON.stringify(payload);
    for (const forbidden of ['987654321', 'zacarias', 'Zacar', 'Quispe', 'empresa.example', 'Telefónica', 'Gerente']) {
      expect(json).not.toContain(forbidden);
    }
    expect(payload.registros).toEqual([
      { idOportunidad: 501, idAlumno: 9, pais: 'PE', segmento: 'Fase IP', posicion: 1, tieneCelular: true, tieneEmail: true, tieneNombre: true, tieneEmpresa: true },
    ]);
    expect(payload.esSimulacion).toBe(true);
    expect(payload.nombre).toBe('Piloto');
  });

  it('describes the configuration without any lead data', () => {
    const cfg = defaultConfig();
    const p = buildRegistrarPayload('x', cfg, [secret]);
    expect(p.configuracion).toMatchObject({ modo: 'simulacion', piloto: { tipo: 'primeros', n: 10 } });
    expect(JSON.stringify(p.configuracion)).toContain('enrichlayer');
    expect(containsContactData(p)).toBe(false);
  });

  it('drops a segment that looks like contact data and truncates long ones', () => {
    const odd = makeLead({ segment: 'juan@empresa.example' });
    const long = makeLead({ idOportunidad: 2, segment: 'x'.repeat(200) });
    const p = buildRegistrarPayload('x', defaultConfig(), [odd, long]);
    expect(p.registros[0].segmento).toBeNull();
    expect(p.registros[1].segmento).toHaveLength(60);
  });
});

describe('containsContactData', () => {
  it('detects emails and long digit runs, however they are formatted', () => {
    expect(containsContactData({ a: ['x', { b: 'mail me: a@b.co' }] })).toBe(true);
    expect(containsContactData({ a: '+51 987-654-321' })).toBe(true);
    expect(containsContactData({ a: '(300) 123 4567' })).toBe(true);
    expect(containsContactData({ id: 123456789, nombre: 'Lote 12' })).toBe(false);
  });
});

describe('sanitizeRegistros', () => {
  it('keeps only the allowed keys and coerces the types', () => {
    const out = sanitizeRegistros([{ idOportunidad: 5, idAlumno: null, pais: 'PE', segmento: 'x', posicion: 1, tieneCelular: true, tieneEmail: 'yes', tieneNombre: false, tieneEmpresa: true, celular: '+51987654321' }]);
    expect(out).toEqual([{ idOportunidad: 5, idAlumno: null, pais: 'PE', segmento: 'x', posicion: 1, tieneCelular: true, tieneEmail: false, tieneNombre: false, tieneEmpresa: true }]);
  });

  it('rejects malformed input and any contact data', () => {
    expect(sanitizeRegistros('nope')).toBeNull();
    expect(sanitizeRegistros([{ idOportunidad: 'abc' }])).toBeNull();
    expect(sanitizeRegistros([{ idOportunidad: 1, segmento: 'a@b.co' }])).toBeNull();
    expect(sanitizeRegistros(Array.from({ length: 5001 }, (_, i) => ({ idOportunidad: i + 1 })))).toBeNull();
  });
});

describe('scrubText', () => {
  it('removes emails and phone numbers that a provider error may echo', () => {
    const text = scrubText('No match for juan@x.com or +51 987 654 321, try again');
    expect(text).not.toContain('juan@x.com');
    expect(text).not.toMatch(/\d{7}/);
    expect(text).toContain('try again');
  });

  it('truncates long texts', () => {
    expect(scrubText('x'.repeat(1000)).length).toBeLessThanOrEqual(300);
  });
});

describe('attempt and result payloads', () => {
  it('maps an attempt to the lowercase RPC parameters', () => {
    const clean = sanitizeIntento({
      idRegistro: 3,
      proveedor: 'enrichlayer',
      metodo: 'email',
      resultado: 'no_encontrado',
      posicion: 2,
      candidatos: 0,
      confianza: null,
      credito: 0,
      esCreditoEstimado: true,
      duracionMs: 410,
      codigoHttp: 404,
      errorTexto: 'sin coincidencias de juan@x.com',
      idConsulta: null,
      urlPerfil: null,
    });
    expect(clean).not.toBeNull();
    const rpc = toIntentoRpc(clean!, 'scraping.test');
    expect(rpc).toEqual({
      p_idloteenriquecimientoregistro: 3,
      p_codigoproveedor: 'enrichlayer',
      p_codigometodo: 'email',
      p_codigoresultado: 'no_encontrado',
      p_posicion: 2,
      p_candidatocantidad: 0,
      p_confianza: null,
      p_creditousado: 0,
      p_escreditoestimado: true,
      p_duracionms: 410,
      p_codigohttp: 404,
      p_errortexto: expect.not.stringContaining('juan@x.com'),
      p_idconsulta: null,
      p_urlperfil: null,
      p_usuario: 'scraping.test',
    });
  });

  it('rejects unknown codes', () => {
    expect(sanitizeIntento({ idRegistro: 1, proveedor: 'otro', metodo: 'email', resultado: 'encontrado', posicion: 1 })).toBeNull();
    expect(sanitizeIntento({ idRegistro: 1, proveedor: 'enrichlayer', metodo: 'celular', resultado: 'magia', posicion: 1 })).toBeNull();
    expect(sanitizeResultado({ idRegistro: 1, proveedor: 'enrichlayer', resultado: 'encontrado', metodo: 'nada' })).toBeNull();
  });

  it('maps a final result to the RPC parameters', () => {
    const clean = sanitizeResultado({ idRegistro: 3, proveedor: 'crustdata', resultado: 'encontrado', metodo: 'email', confianza: 0.9, credito: 2, idConsulta: 55, urlPerfil: 'https://www.linkedin.com/in/x', esRevisadoManual: true });
    expect(toResultadoRpc(clean!, 'u')).toEqual({
      p_idloteenriquecimientoregistro: 3,
      p_codigoproveedor: 'crustdata',
      p_codigoresultado: 'encontrado',
      p_codigometodo: 'email',
      p_confianza: 0.9,
      p_creditousado: 2,
      p_idconsulta: 55,
      p_urlperfil: 'https://www.linkedin.com/in/x',
      p_esrevisadomanual: true,
      p_usuario: 'u',
    });
  });
});
