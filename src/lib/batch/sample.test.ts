import { describe, expect, it } from 'vitest';
import { buildSample, demoSampleText, detectDelimiter, parseDelimited, templateCsv } from './sample';

describe('detectDelimiter', () => {
  it('prefers tab, then semicolon, then comma', () => {
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',');
  });

  it('ignores delimiters inside quotes', () => {
    expect(detectDelimiter('"a,b,c";d\n1;2')).toBe(';');
  });
});

describe('parseDelimited', () => {
  it('handles BOM, CRLF, quotes, escaped quotes and embedded newlines', () => {
    const text = '﻿a,b\r\n"x,1","say ""hi"""\r\n"line1\nline2",z\r\n';
    expect(parseDelimited(text, ',')).toEqual([
      ['a', 'b'],
      ['x,1', 'say "hi"'],
      ['line1\nline2', 'z'],
    ]);
  });

  it('skips fully empty lines', () => {
    expect(parseDelimited('a,b\n\n1,2\n   \n', ',')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

const HEADER = 'IdOportunidad,IdAlumno,Nombres,ApellidoPaterno,ApellidoMaterno,Celular,Email,Pais,Empresa,Cargo,Segmento';

describe('buildSample', () => {
  it('reads and normalizes a complete row', () => {
    const r = buildSample(`${HEADER}\n101,5,juan CARLOS,pérez,GÓMEZ,987 654 321, Juan.Perez@Dominio.com ,PE,Telefónica,Gerente,Fase IP`);
    expect(r.rejected).toEqual([]);
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0]).toMatchObject({
      idOportunidad: 101,
      idAlumno: 5,
      firstName: 'Juan Carlos',
      lastName: 'Pérez',
      secondLastName: 'Gómez',
      phone: '+51987654321',
      email: 'juan.perez@dominio.com',
      country: 'PE',
      company: 'Telefónica',
      jobTitle: 'Gerente',
      segment: 'Fase IP',
    });
  });

  it('matches headers regardless of case and accents, and accepts aliases', () => {
    const csv = 'idoportunidad;NOMBRE1;nombre2;APELLIDO PATERNO;Apellido Materno;Email1;IdCodigoPais\n7;ana;lucía;Rojas;Díaz;ana@x.example;57';
    const r = buildSample(csv);
    expect(r.leads[0]).toMatchObject({ idOportunidad: 7, firstName: 'Ana Lucía', lastName: 'Rojas', secondLastName: 'Díaz', email: 'ana@x.example', country: 'CO' });
  });

  it('splits a single Apellidos column into paternal and maternal', () => {
    const r = buildSample('IdOportunidad,Nombres,Apellidos,Pais,Email\n1,Luis,De la Cruz Gómez,México,l@x.example\n2,Eva,Soto,Perú,e@x.example');
    expect(r.leads[0]).toMatchObject({ lastName: 'De la Cruz', secondLastName: 'Gómez', country: 'MX' });
    expect(r.leads[1]).toMatchObject({ lastName: 'Soto', secondLastName: '' });
  });

  it('rejects rows without a key or without any usable identifier, with reasons', () => {
    const csv = [HEADER, ',,Ana,Rojas,,,,PE,,,', 'abc,,Ana,Rojas,,,,PE,,,', '5,,,,,,,PE,Empresa,Cargo,', '6,,Ana,Rojas,,,,PE,,,'].join('\n');
    const r = buildSample(csv);
    expect(r.leads.map((l) => l.idOportunidad)).toEqual([6]);
    expect(r.rejected.map((x) => x.reason)).toEqual([
      expect.stringMatching(/IdOportunidad/),
      expect.stringMatching(/IdOportunidad.*entero/),
      expect.stringMatching(/celular, email, nombre completo ni enlace/i),
    ]);
  });

  it('keeps the first row of a duplicated IdOportunidad and reports the rest', () => {
    const csv = [HEADER, '1,,Ana,Rojas,,,a@x.example,PE,,,', '1,,Otra,Persona,,,b@x.example,PE,,,'].join('\n');
    const r = buildSample(csv);
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0].firstName).toBe('Ana');
    expect(r.duplicates).toEqual([{ line: 3, idOportunidad: 1 }]);
  });

  it('keeps a lead whose phone is invalid when it still has another identifier, and warns', () => {
    const r = buildSample([HEADER, '9,,Ana,Rojas,,12345,a@x.example,PE,,,'].join('\n'));
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0].phone).toBeNull();
    expect(r.warnings).toEqual([expect.objectContaining({ idOportunidad: 9, field: 'celular' })]);
  });

  it('computes coverage and distributions', () => {
    const csv = [
      HEADER,
      '1,,Ana,Rojas,,987654321,a@x.example,PE,Acme,,Fase IP',
      '2,,Luis,Soto,,,l@x.example,CO,,,Fase IP',
      '3,,Eva,Paz,,3001234567,,MX,Beta,,Nuevo',
      '4,,Oscar,Gil,,,o@x.example,PE,,,',
    ].join('\n');
    const r = buildSample(csv);
    expect(r.coverage).toEqual({ phone: 0.5, email: 0.75, name: 1, company: 0.5, linkedin: 0 });
    expect(r.byCountry.map((b) => [b.label, b.count])).toEqual([
      ['Perú', 2],
      ['Colombia', 1],
      ['México', 1],
    ]);
    expect(r.bySegment.map((b) => [b.label, b.count])).toEqual([
      ['Fase IP', 2],
      ['Nuevo', 1],
      ['Sin dato', 1],
    ]);
    expect(r.totalRows).toBe(4);
  });

  it('reports a missing IdOportunidad column instead of guessing', () => {
    const r = buildSample('Nombres,Celular\nAna,987654321');
    expect(r.leads).toEqual([]);
    expect(r.problems[0]).toMatch(/IdOportunidad/);
  });

  it('reads a tab-separated paste from Excel (bad phone and duplicate included)', () => {
    const paste = [
      'IdOportunidad\tNombres\tApellidoPaterno\tCelular\tEmail\tPais',
      '10\tAna\tRojas\t987654321\ta@x.example\tPE',
      '11\tLuis\tSoto\t123\tl@x.example\tCO',
      '10\tAna\tRojas\t987654321\ta@x.example\tPE',
    ].join('\r\n');
    const r = buildSample(paste);
    expect(r.leads.map((l) => l.idOportunidad)).toEqual([10, 11]);
    expect(r.leads[1].phone).toBeNull();
    expect(r.duplicates).toHaveLength(1);
    expect(r.warnings).toHaveLength(1);
  });
});

describe('templates', () => {
  it('the template has the headers and one fictional row that parses', () => {
    const csv = templateCsv();
    expect(csv.split('\n')[0]).toContain('IdOportunidad');
    const r = buildSample(csv);
    expect(r.rejected).toEqual([]);
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0].email).toMatch(/\.example$/);
  });

  it('the demo sample has 20 valid fictional leads across 3 countries and 3 segments, deterministically', () => {
    const text = demoSampleText();
    expect(demoSampleText()).toBe(text);
    const r = buildSample(text);
    expect(r.rejected).toEqual([]);
    expect(r.duplicates).toEqual([]);
    expect(r.leads).toHaveLength(20);
    expect(new Set(r.leads.map((l) => l.country))).toEqual(new Set(['PE', 'CO', 'MX']));
    expect(new Set(r.leads.map((l) => l.segment)).size).toBe(3);
    for (const l of r.leads) {
      if (l.email) expect(l.email).toMatch(/\.example$/);
      if (l.country === 'PE' && l.phone) expect(l.phone).toMatch(/^\+51900000\d{3}$/);
    }
    expect(r.leads.some((l) => !l.phone)).toBe(true);
    expect(r.leads.some((l) => !l.email)).toBe(true);
  });
});
