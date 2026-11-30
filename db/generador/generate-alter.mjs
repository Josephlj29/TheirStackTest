// Generates the incremental (idempotent) migration for a database that already has the original 41-table scr schema.
// Usage: node generate-alter.mjs <functions.sql> <functions_perfil.sql> <output.sql>
import { readFileSync, writeFileSync } from 'node:fs';
import { SCHEMA, SEEDS, TABLES, TABLES_PERFIL } from './model.mjs';
import { TAB, q, t, lit, tableDdl, indexDdl, commentDdl, seedDdl, securityDdl } from './ddl.mjs';

const [, , functionsPath, perfilPath, outPath] = process.argv;
const tableNames = new Set(TABLES.map((x) => x.name));
const byName = Object.fromEntries(TABLES.map((x) => [x.name, x]));
const nuevas = TABLES_PERFIL; // includes T_Proveedor first
const out = [];
const push = (...lines) => out.push(...lines);

/** Extracts one function (documentation block included) from a hand written .sql file. */
function extractFunction(source, name) {
  const at = source.indexOf(`CREATE OR REPLACE FUNCTION ${SCHEMA}.${q(name)}(`);
  if (at < 0) throw new Error(`Function not found: ${name}`);
  const block = '-- =============================================\n-- Author';
  const start = source.lastIndexOf(block, at);
  const end = source.indexOf('\n$$;', at) + '\n$$;'.length;
  return source.slice(start, end);
}

const functionsSql = readFileSync(functionsPath, 'utf8');
const perfilSql = readFileSync(perfilPath, 'utf8');

const nuevasFunciones = [
  'F_FechaDesdeJson(JSONB)',
  'F_DominioDesdeUrl(TEXT)',
  'F_PaisObtenerId(TEXT, TEXT)',
  'F_HabilidadAsegurar(TEXT, TEXT)',
  'F_IdiomaAsegurar(TEXT, TEXT)',
  'F_EspecialidadAsegurar(TEXT, TEXT)',
  'F_PerfilEmpresaObtenerId(INTEGER, TEXT, TEXT)',
  'F_PerfilEmpresaAsegurar(TEXT, JSONB, TEXT)',
  'F_PerfilPersonaAsegurar(TEXT, JSONB, TEXT)',
  'F_RespuestaRegistroContar(JSONB, TEXT)',
  'F_ConsultaPerfilProcesar(INTEGER, TEXT, JSONB, TEXT)',
  'SP_ConsultaListar(TEXT, TEXT, TIMESTAMPTZ)',
  'SP_ConsultaObtener(INTEGER)',
];

push(
  '/*',
  `${TAB}Base de Datos: Supabase - proyecto de pruebas Integra Scraping Test (PostgreSQL)`,
  `${TAB}Objeto: esquema ${SCHEMA} - modulo de perfiles de personas y empresas (${nuevas.length} tablas nuevas, ${nuevasFunciones.length} funciones nuevas, 2 funciones modificadas)`,
  `${TAB}Tipo de Cambio: CREATE TABLE / ALTER TABLE / CREATE FUNCTION / CREATE OR REPLACE FUNCTION - Migracion incremental`,
  `${TAB}Autor: Joseph Llanque`,
  `${TAB}Fecha: 2026-11-30`,
  `${TAB}Requerimiento: Integra Scraping Test - Perfiles de personas y empresas de EnrichLayer y Crustdata`,
  `${TAB}Descripcion: Extiende el esquema ${SCHEMA} original (41 tablas) sin tocar sus datos:`,
  `${TAB}${TAB}1. T_Proveedor (theirstack, enrichlayer, crustdata) y T_ConsultaTipo.IdProveedor (los tipos existentes se`,
  `${TAB}${TAB}   asignan a theirstack y la columna pasa a NOT NULL). Nuevos tipos: enrichlayer.persona, enrichlayer.empresa,`,
  `${TAB}${TAB}   crustdata.persona y crustdata.empresa.`,
  `${TAB}${TAB}2. Perfiles normalizados: T_PerfilPersona (+ experiencia, educacion, habilidad, idioma, certificacion),`,
  `${TAB}${TAB}   T_PerfilEmpresa (+ especialidad, ubicacion, financiamiento), catalogos T_Habilidad, T_Idioma y`,
  `${TAB}${TAB}   T_Especialidad, y las instantaneas T_ConsultaPerfilPersona y T_ConsultaPerfilEmpresa.`,
  `${TAB}${TAB}3. SP_ConsultaRegistrar y SP_ConsultaProcesar se reemplazan con la misma firma (despacho por tipo de consulta);`,
  `${TAB}${TAB}   nuevas funciones de normalizacion (F_PerfilPersonaAsegurar, F_PerfilEmpresaAsegurar, ...) y de lectura`,
  `${TAB}${TAB}   (SP_ConsultaListar, SP_ConsultaObtener). Nunca se normalizan correos ni telefonos personales.`,
  `${TAB}${TAB}4. RLS en las tablas nuevas y EXECUTE solo para service_role.`,
  '',
  `${TAB}Es reejecutable: todo usa IF NOT EXISTS, ON CONFLICT DO NOTHING o CREATE OR REPLACE.`,
  `${TAB}Este archivo se genera con db/generador (node generate-alter.mjs functions.sql functions_perfil.sql <salida>); no editarlo a mano.`,
  `${TAB}Aplicar despues de supabase_scr_TheirStack_Create.sql (version del 2026-11-27) y antes de usar los tipos nuevos.`,
  '',
  `${TAB}Rollback (en este orden):`,
  `${TAB}${TAB}1. Restaurar SP_ConsultaRegistrar y SP_ConsultaProcesar con sus definiciones de la version anterior de`,
  `${TAB}${TAB}   supabase_scr_TheirStack_Create.sql (estan en el script completo del 2026-11-27, antes de este cambio).`,
  ...nuevasFunciones.map((f) => `${TAB}${TAB}DROP FUNCTION IF EXISTS ${SCHEMA}.${q(f.split('(')[0])}(${f.slice(f.indexOf('(') + 1, -1)});`),
  `${TAB}${TAB}DELETE FROM ${t('T_ConsultaTipo')} WHERE ${q('Codigo')} IN ('enrichlayer.persona', 'enrichlayer.empresa', 'crustdata.persona', 'crustdata.empresa'); -- solo si no hay consultas de esos tipos`,
  `${TAB}${TAB}ALTER TABLE ${t('T_ConsultaTipo')} DROP CONSTRAINT IF EXISTS ${q('FK_T_ConsultaTipo_IdProveedor')};`,
  `${TAB}${TAB}ALTER TABLE ${t('T_ConsultaTipo')} DROP COLUMN IF EXISTS ${q('IdProveedor')};`,
  ...[...nuevas].reverse().map((x) => `${TAB}${TAB}DROP TABLE IF EXISTS ${t(x.name)};`),
  '*/',
  '',
  `CREATE SCHEMA IF NOT EXISTS ${SCHEMA};`,
  '',
);

// ---- 1. T_Proveedor and T_ConsultaTipo.IdProveedor
const proveedor = byName.T_Proveedor;
const consultaTipo = byName.T_ConsultaTipo;
push('/** ==================== Proveedores y tipos de consulta ==================== */', '');
push(...tableDdl(proveedor, tableNames), ...indexDdl(proveedor), '');
push(...commentDdl(proveedor));
push(...seedDdl('T_Proveedor', SEEDS.T_Proveedor));

push(
  `ALTER TABLE ${t('T_ConsultaTipo')} ADD COLUMN IF NOT EXISTS ${q('IdProveedor')} integer NULL;`,
  '',
  '/** Tipos nuevos (los dos existentes no cambian) */',
  ...seedDdl('T_ConsultaTipo', SEEDS.T_ConsultaTipo),
  '/** Relleno de los tipos existentes: todos son de TheirStack */',
  `UPDATE ${t('T_ConsultaTipo')} SET`,
  `${TAB}${q('IdProveedor')} = (SELECT PV.${q('Id')} FROM ${t('T_Proveedor')} PV WHERE PV.${q('Codigo')} = ${lit('theirstack')})`,
  `WHERE ${q('IdProveedor')} IS NULL;`,
  '',
  `ALTER TABLE ${t('T_ConsultaTipo')} ALTER COLUMN ${q('IdProveedor')} SET NOT NULL;`,
  'DO $$',
  'BEGIN',
  `${TAB}IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = ${lit('FK_T_ConsultaTipo_IdProveedor')} AND conrelid = ${lit(`${SCHEMA}."T_ConsultaTipo"`)}::regclass) THEN`,
  `${TAB}${TAB}ALTER TABLE ${t('T_ConsultaTipo')} ADD CONSTRAINT ${q('FK_T_ConsultaTipo_IdProveedor')} FOREIGN KEY (${q('IdProveedor')}) REFERENCES ${t('T_Proveedor')} (${q('Id')});`,
  `${TAB}END IF;`,
  'END',
  '$$;',
  ...indexDdl(consultaTipo),
  '',
  ...commentDdl(consultaTipo),
  `COMMENT ON TABLE ${t('T_Consulta')} IS ${lit(byName.T_Consulta.comment)};`,
  `COMMENT ON COLUMN ${t('T_Consulta')}.${q('RegistroCantidad')} IS ${lit(byName.T_Consulta.columns.find((x) => x.name === 'RegistroCantidad').comment)};`,
  `COMMENT ON SCHEMA ${SCHEMA} IS ${lit('Integra Scraping Test: datos obtenidos de TheirStack, EnrichLayer y Crustdata (capa cruda y normalizada).')};`,
  '',
);

// ---- 2. New tables
push('/** ==================== Tablas nuevas ==================== */', '');
for (const tb of nuevas.filter((x) => x !== proveedor)) push(...tableDdl(tb, tableNames));
push('/** ==================== Indices ==================== */', '');
for (const tb of nuevas.filter((x) => x !== proveedor)) push(...indexDdl(tb));
push('', '/** ==================== Documentacion (COMMENT ON) ==================== */', '');
for (const tb of nuevas.filter((x) => x !== proveedor)) push(...commentDdl(tb));

// ---- 3. Functions
push(perfilSql, '');
push('/** ==================== Funciones modificadas (misma firma) ==================== */', '');
push(extractFunction(functionsSql, 'SP_ConsultaRegistrar'), '');
push(extractFunction(functionsSql, 'SP_ConsultaProcesar'), '');

// ---- 4. Security
push(...securityDdl());

writeFileSync(outPath, out.join(String.fromCharCode(10)), 'utf8');
console.log(`written ${outPath} (${out.length} chunks, ${nuevas.length} new tables)`);
