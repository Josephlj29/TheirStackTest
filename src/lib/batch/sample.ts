// The sample of leads: parsing a CSV file or a paste from Excel, header matching, normalization, validation
// summary, and the template / demo sample. Pure and deterministic.

import type { Bucket } from '../classify';
import { mulberry32 } from '../mock/synthetic';
import { COUNTRY_LABEL, countryFromInput, isParticle, normalizeEmail, normalizeLinkedinUrl, normalizePhone, normalizeText, titleCase } from './normalize';
import type { CountryCode, Lead } from './types';

// ---------- Delimited text ----------

export type Delimiter = ',' | ';' | '\t';

/** Tab (Excel paste), then semicolon, then comma: whichever appears most in the first line outside quotes. */
export function detectDelimiter(text: string): Delimiter {
  const first = text.replace(/^﻿/, '').split(/\r\n|\n|\r/)[0] ?? '';
  const counts: Record<Delimiter, number> = { '\t': 0, ';': 0, ',': 0 };
  let quoted = false;
  for (const ch of first) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\t' || ch === ';' || ch === ',')) counts[ch]++;
  }
  if (counts['\t'] > 0 && counts['\t'] >= counts[';'] && counts['\t'] >= counts[',']) return '\t';
  if (counts[';'] > counts[',']) return ';';
  return ',';
}

/** RFC 4180-style parser: quotes, escaped quotes, embedded newlines, BOM, CRLF. Fully empty lines are skipped. */
export function parseDelimited(text: string, delimiter: Delimiter): string[][] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) endField();
    else if (ch === '\r') {
      if (src[i + 1] === '\n') i++;
      endRow();
    } else if (ch === '\n') endRow();
    else field += ch;
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

// ---------- Headers ----------

type Field =
  | 'idOportunidad'
  | 'idAlumno'
  | 'nombres'
  | 'nombre1'
  | 'nombre2'
  | 'apellidoPaterno'
  | 'apellidoMaterno'
  | 'apellidos'
  | 'celular'
  | 'email'
  | 'linkedin'
  | 'pais'
  | 'empresa'
  | 'cargo'
  | 'segmento';

const HEADER_ALIASES: Record<Field, string[]> = {
  idOportunidad: ['idoportunidad', 'oportunidad', 'idopp', 'idoportunidadcrm'],
  idAlumno: ['idalumno', 'alumno', 'idalum'],
  nombres: ['nombres', 'nombre', 'firstname', 'primernombre'],
  nombre1: ['nombre1'],
  nombre2: ['nombre2'],
  apellidoPaterno: ['apellidopaterno', 'paterno', 'apellido1', 'apellidop', 'lastname'],
  apellidoMaterno: ['apellidomaterno', 'materno', 'apellido2', 'apellidom'],
  apellidos: ['apellidos', 'apellido'],
  celular: ['celular', 'celular1', 'movil', 'telefono', 'telefonomovil', 'telefono1', 'phone', 'mobile'],
  email: ['email', 'email1', 'correo', 'correoelectronico', 'mail', 'emailpersonal'],
  linkedin: ['linkedin', 'urllinkedin', 'linkedinurl', 'perfillinkedin', 'linkedinperfil', 'enlacelinkedin', 'linkedinprofile', 'linkedinprofileurl'],
  pais: ['pais', 'country', 'idcodigopais', 'codigopais', 'codpais', 'idpais'],
  empresa: ['empresa', 'compania', 'company', 'organizacion'],
  cargo: ['cargo', 'puesto', 'jobtitle', 'titulo', 'posicion'],
  segmento: ['segmento', 'segment'],
};

function headerKey(header: string): string {
  return normalizeText(header).replace(/ /g, '');
}

function mapHeaders(header: string[]): Partial<Record<Field, number>> {
  const map: Partial<Record<Field, number>> = {};
  header.forEach((h, idx) => {
    const key = headerKey(h);
    for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [Field, string[]][]) {
      if (map[field] === undefined && aliases.includes(key)) map[field] = idx;
    }
  });
  return map;
}

// ---------- Result ----------

export interface Rejected {
  /** Row number in the file (the header is row 1). */
  line: number;
  idOportunidad: string;
  reason: string;
}

export interface SampleWarning {
  line: number;
  idOportunidad: number;
  field: 'celular' | 'email' | 'pais' | 'linkedin';
  reason: string;
}

export interface Coverage {
  phone: number;
  email: number;
  name: number;
  company: number;
  /** Share of leads with a valid LinkedIn profile link. */
  linkedin: number;
}

export interface SampleResult {
  leads: Lead[];
  rejected: Rejected[];
  duplicates: { line: number; idOportunidad: number }[];
  warnings: SampleWarning[];
  /** Problems that stop the whole file (missing key column, empty file). */
  problems: string[];
  coverage: Coverage;
  byCountry: Bucket[];
  bySegment: Bucket[];
  /** Data rows read (header excluded). */
  totalRows: number;
}

const NO_COVERAGE: Coverage = { phone: 0, email: 0, name: 0, company: 0, linkedin: 0 };

function emptyResult(problems: string[], totalRows = 0): SampleResult {
  return { leads: [], rejected: [], duplicates: [], warnings: [], problems, coverage: NO_COVERAGE, byCountry: [], bySegment: [], totalRows };
}

/** "De la Cruz Gómez" -> ["De la Cruz", "Gómez"]: a surname may start with particles. */
function splitSurnames(text: string): [string, string] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return [tokens[0] ?? '', ''];
  let i = 0;
  while (i < tokens.length - 1 && isParticle(tokens[i])) i++;
  return [tokens.slice(0, i + 1).join(' '), tokens.slice(i + 1).join(' ')];
}

function tally(values: (string | null)[], labeler: (key: string) => string): Bucket[] {
  const map = new Map<string, number>();
  for (const v of values) {
    const key = v ?? '__none';
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map.entries()].map(([key, count]) => ({ key, count, label: key === '__none' ? 'Sin dato' : labeler(key) })).sort((a, b) => b.count - a.count);
}

const share = (n: number, total: number): number => (total === 0 ? 0 : n / total);

/** Reads the text of a CSV file or an Excel paste and builds the validated list of leads. */
export function buildSample(text: string): SampleResult {
  const delimiter = detectDelimiter(text);
  const rows = parseDelimited(text, delimiter);
  if (rows.length === 0) return emptyResult(['No hay datos para leer. Sube un archivo o pega las filas copiadas de Excel.']);

  const cols = mapHeaders(rows[0]);
  const dataRows = rows.slice(1);
  if (cols.idOportunidad === undefined) {
    return emptyResult(['No se encontró la columna IdOportunidad en la primera fila. Es la llave de cada lead y es obligatoria.'], dataRows.length);
  }
  const hasIdentifier = cols.celular !== undefined || cols.email !== undefined || cols.nombres !== undefined || cols.nombre1 !== undefined || cols.linkedin !== undefined;
  if (!hasIdentifier) {
    return emptyResult(['El archivo no trae columnas de Celular, Email, Nombres ni LinkedIn: no hay con qué buscar a las personas.'], dataRows.length);
  }

  const get = (row: string[], field: Field): string => {
    const idx = cols[field];
    return idx === undefined ? '' : (row[idx] ?? '').trim();
  };

  const leads: Lead[] = [];
  const rejected: Rejected[] = [];
  const duplicates: SampleResult['duplicates'] = [];
  const warnings: SampleWarning[] = [];
  const seen = new Set<number>();

  dataRows.forEach((row, i) => {
    const line = i + 2;
    const rawId = get(row, 'idOportunidad');
    if (rawId === '') {
      rejected.push({ line, idOportunidad: '', reason: 'Falta IdOportunidad' });
      return;
    }
    if (!/^\d+$/.test(rawId)) {
      rejected.push({ line, idOportunidad: rawId, reason: 'IdOportunidad no es un número entero' });
      return;
    }
    const id = Number(rawId);

    const given = [get(row, 'nombres'), get(row, 'nombre1'), get(row, 'nombre2')].filter(Boolean).join(' ');
    let paterno = get(row, 'apellidoPaterno');
    let materno = get(row, 'apellidoMaterno');
    const both = get(row, 'apellidos');
    if (both && !paterno && !materno) [paterno, materno] = splitSurnames(both);
    const firstName = titleCase(given);
    const lastName = titleCase(paterno);
    const secondLastName = titleCase(materno);

    const rawCountry = get(row, 'pais');
    const country: CountryCode | null = countryFromInput(rawCountry);
    if (rawCountry !== '' && country === null) warnings.push({ line, idOportunidad: id, field: 'pais', reason: `País no reconocido: «${rawCountry}»` });

    const phone = normalizePhone(get(row, 'celular'), country);
    if (phone.reason) warnings.push({ line, idOportunidad: id, field: 'celular', reason: phone.reason });
    const email = normalizeEmail(get(row, 'email'));
    if (email.reason) warnings.push({ line, idOportunidad: id, field: 'email', reason: email.reason });

    const linkedin = normalizeLinkedinUrl(get(row, 'linkedin'));
    if (linkedin.reason) warnings.push({ line, idOportunidad: id, field: 'linkedin', reason: linkedin.reason });

    const hasName = firstName !== '' && lastName !== '';
    if (!phone.value && !email.value && !hasName && !linkedin.value) {
      rejected.push({ line, idOportunidad: rawId, reason: 'Sin celular, email, nombre completo ni enlace de LinkedIn para buscar' });
      // The warnings of a rejected row only repeat the rejection.
      while (warnings.length > 0 && warnings[warnings.length - 1].line === line) warnings.pop();
      return;
    }
    if (seen.has(id)) {
      duplicates.push({ line, idOportunidad: id });
      while (warnings.length > 0 && warnings[warnings.length - 1].line === line) warnings.pop();
      return;
    }
    seen.add(id);

    const rawAlumno = get(row, 'idAlumno');
    leads.push({
      idOportunidad: id,
      idAlumno: /^\d+$/.test(rawAlumno) ? Number(rawAlumno) : null,
      firstName,
      lastName,
      secondLastName,
      phone: phone.value,
      email: email.value,
      country,
      company: get(row, 'empresa'),
      jobTitle: get(row, 'cargo'),
      segment: get(row, 'segmento') || null,
      ...(linkedin.value ? { linkedinUrl: linkedin.value } : {}),
    });
  });

  const n = leads.length;
  return {
    leads,
    rejected,
    duplicates,
    warnings,
    problems: [],
    coverage: {
      phone: share(leads.filter((l) => l.phone).length, n),
      email: share(leads.filter((l) => l.email).length, n),
      name: share(leads.filter((l) => l.firstName && l.lastName).length, n),
      company: share(leads.filter((l) => l.company).length, n),
      linkedin: share(leads.filter((l) => l.linkedinUrl).length, n),
    },
    byCountry: tally(
      leads.map((l) => l.country),
      (k) => COUNTRY_LABEL[k as CountryCode] ?? k,
    ),
    bySegment: tally(
      leads.map((l) => l.segment),
      (k) => k,
    ),
    totalRows: dataRows.length,
  };
}

// ---------- Template and demo sample ----------

export const TEMPLATE_HEADERS = ['IdOportunidad', 'IdAlumno', 'Nombres', 'ApellidoPaterno', 'ApellidoMaterno', 'Celular', 'Email', 'Pais', 'Empresa', 'Cargo', 'Segmento', 'LinkedIn'];

function csvLine(cells: (string | number)[]): string {
  return cells
    .map((c) => {
      const s = String(c);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    })
    .join(',');
}

/** Headers and one obviously fictional example row. */
export function templateCsv(): string {
  return [
    csvLine(TEMPLATE_HEADERS),
    csvLine([900001, 500001, 'Ana María', 'Quispe', 'Rojas', '+51 900 000 001', 'ana.quispe@ejemplo.example', 'PE', 'Empresa Ejemplo SAC', 'Gerente comercial', 'Perfil limpio con transcripción', 'https://www.linkedin.com/in/ana-quispe-ejemplo']),
  ].join('\n');
}

const GIVEN = ['Ana', 'Luis', 'María', 'Carlos', 'Lucía', 'Jorge', 'Rosa', 'Diego', 'Valeria', 'Pedro', 'Camila', 'Andrés', 'Sofía', 'Miguel', 'Elena', 'Raúl', 'Paola', 'Héctor', 'Daniela', 'Iván'];
const SURNAMES = ['Quispe', 'Rojas', 'García', 'Mendoza', 'Torres', 'Vargas', 'Flores', 'Castillo', 'Ramírez', 'Herrera', 'Salazar', 'Ortiz', 'Paredes', 'Cárdenas', 'Navarro', 'Delgado'];
const COMPANIES = [
  'Comercial Andina Ejemplo SAC',
  'Grupo Ficticio del Norte',
  'Servicios Demo Pacífico',
  'Industrias Ejemplo Mexicanas',
  'Consultora Modelo Caribe',
  'Logística Demo del Sur',
  'Tecnología Ficticia Andina',
];
const TITLES = ['Gerente comercial', 'Analista de datos', 'Jefa de recursos humanos', 'Director de operaciones', 'Coordinador de proyectos', 'Especialista de marketing'];
const SEGMENTS = ['Perfil limpio con transcripción', 'Fase IP', 'Nuevo sin llamadas'];
const ORDER: CountryCode[] = ['PE', 'CO', 'MX'];

const pad = (n: number, width: number) => String(n).padStart(width, '0');

function demoPhone(country: CountryCode, i: number): string {
  if (country === 'PE') return `+51 900 000 ${pad(i, 3)}`;
  if (country === 'CO') return `+57 300 000 ${pad(i, 4)}`;
  return `+52 55 0000 ${pad(i, 4)}`;
}

/** 20 fictional leads across PE/CO/MX and 3 segments, generated locally and deterministically. */
export function demoSampleText(): string {
  const rng = mulberry32(20260101);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
  const lines = [csvLine(TEMPLATE_HEADERS)];
  for (let i = 1; i <= 20; i++) {
    const country = ORDER[(i - 1) % 3];
    const segment = SEGMENTS[(i - 1 + Math.floor((i - 1) / 3)) % 3];
    const first = pick(GIVEN);
    const paterno = pick(SURNAMES);
    const materno = pick(SURNAMES);
    const slug = (s: string) => normalizeText(s).replace(/ /g, '');
    const domain = ['andina', 'norte', 'pacifico', 'mexicana', 'caribe', 'sur', 'tecnologia'][i % 7];
    lines.push(
      csvLine([
        910000 + i,
        segment === 'Nuevo sin llamadas' ? '' : 700000 + i,
        first,
        paterno,
        materno,
        i % 5 === 2 ? '' : demoPhone(country, i),
        i % 7 === 3 ? '' : `${slug(first)}.${slug(paterno)}@${domain}.example`,
        country,
        i % 6 === 5 ? '' : pick(COMPANIES),
        i % 6 === 5 ? '' : pick(TITLES),
        segment,
        // A few leads carry a fictional profile link, so the demo shows the LinkedIn lookup too.
        i % 4 === 1 ? `https://www.linkedin.com/in/demo-${slug(first)}-${slug(paterno)}-${i}` : '',
      ]),
    );
  }
  return lines.join('\n');
}
