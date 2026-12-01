// Generates the incremental (idempotent) migration of the lotes de enriquecimiento module for a database that already
// has the scr schema with the profile module (supabase_scr_Perfiles_Alter.sql applied).
// Usage: node generate-alter-lote.mjs <functions_lote.sql> <output.sql>
import { readFileSync, writeFileSync } from 'node:fs';
import { SCHEMA, SEEDS, TABLES, TABLES_LOTE } from './model.mjs';
import { TAB, q, t, tableDdl, indexDdl, commentDdl, seedDdl, securityDdl } from './ddl.mjs';

const [, , loteSqlPath, outPath] = process.argv;
const tableNames = new Set(TABLES.map((x) => x.name));
const out = [];
const push = (...lines) => out.push(...lines);

const funciones = [
  'F_ProveedorObtenerId(TEXT)',
  'F_EnriquecimientoMetodoObtenerId(TEXT)',
  'F_EnriquecimientoResultadoObtenerId(TEXT)',
  'F_LoteEnriquecimientoEstadoObtenerId(TEXT)',
  'F_ConsultaPerfilPersonaObtenerId(INTEGER)',
  'SP_LoteEnriquecimientoRegistrar(TEXT, BOOLEAN, JSONB, JSONB, TEXT)',
  'SP_LoteEnriquecimientoIntentoRegistrar(INTEGER, TEXT, TEXT, TEXT, INTEGER, INTEGER, NUMERIC, NUMERIC, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER, TEXT, TEXT)',
  'SP_LoteEnriquecimientoResultadoRegistrar(INTEGER, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, TEXT, BOOLEAN, TEXT)',
  'SP_LoteEnriquecimientoEstadoActualizar(INTEGER, TEXT, TEXT)',
  'SP_LoteEnriquecimientoListar(TIMESTAMPTZ)',
  'SP_LoteEnriquecimientoObtener(INTEGER)',
  'SP_LoteEnriquecimientoRegistroListar(INTEGER)',
  'SP_LoteEnriquecimientoResultadoListar(INTEGER)',
  'SP_LoteEnriquecimientoIntentoListar(INTEGER)',
];

push(
  '/*',
  `${TAB}Base de Datos: Supabase - proyecto de pruebas Integra Scraping Test (PostgreSQL)`,
  `${TAB}Objeto: esquema ${SCHEMA} - modulo de lotes de enriquecimiento de perfiles (${TABLES_LOTE.length} tablas nuevas, 1 vista nueva, ${funciones.length} funciones nuevas)`,
  `${TAB}Tipo de Cambio: CREATE TABLE / CREATE VIEW / CREATE FUNCTION - Migracion incremental`,
  `${TAB}Autor: Joseph Llanque`,
  `${TAB}Fecha: 2026-12-01`,
  `${TAB}Requerimiento: Integra Scraping Test - Lotes de enriquecimiento de perfiles (cascada por proveedor)`,
  `${TAB}Descripcion: Extiende el esquema ${SCHEMA} (que ya tiene el modulo de perfiles) sin tocar sus tablas ni sus datos:`,
  `${TAB}${TAB}1. Catalogos T_LoteEnriquecimientoEstado, T_EnriquecimientoMetodo, T_EnriquecimientoResultado y`,
  `${TAB}${TAB}   T_LoteEnriquecimientoSegmento (los tres primeros con datos iniciales).`,
  `${TAB}${TAB}2. T_LoteEnriquecimiento (el lote), T_LoteEnriquecimientoRegistro (cada lead: solo la clave de Integra y banderas),`,
  `${TAB}${TAB}   T_LoteEnriquecimientoIntento (cada llamada de la cascada) y T_LoteEnriquecimientoResultado (resultado final`,
  `${TAB}${TAB}   por registro y proveedor). Intentos y resultados guardan la consulta cruda y el perfil de persona que produjeron.`,
  `${TAB}${TAB}3. Funciones SP_LoteEnriquecimiento* de escritura y lectura (API de datos) y la vista`,
  `${TAB}${TAB}   V_LoteEnriquecimientoResultadoDetalle (sin nombres ni datos de contacto).`,
  `${TAB}${TAB}4. RLS en las tablas nuevas y EXECUTE solo para service_role.`,
  `${TAB}${TAB}Nunca se guardan celulares, correos ni nombres de los leads.`,
  '',
  `${TAB}Es reejecutable: todo usa IF NOT EXISTS, ON CONFLICT DO NOTHING o CREATE OR REPLACE.`,
  `${TAB}Este archivo se genera con db/generador (node generate-alter-lote.mjs functions_lote.sql <salida>); no editarlo a mano.`,
  `${TAB}Aplicar despues de supabase_scr_Perfiles_Alter.sql (usa T_Proveedor, T_Consulta, T_Pais y T_PerfilPersona).`,
  '',
  `${TAB}Rollback (en este orden; borra los lotes guardados):`,
  `${TAB}${TAB}DROP VIEW IF EXISTS ${SCHEMA}.${q('V_LoteEnriquecimientoResultadoDetalle')};`,
  ...funciones.map((f) => `${TAB}${TAB}DROP FUNCTION IF EXISTS ${SCHEMA}.${q(f.split('(')[0])}(${f.slice(f.indexOf('(') + 1, -1)});`),
  ...[...TABLES_LOTE].reverse().map((x) => `${TAB}${TAB}DROP TABLE IF EXISTS ${t(x.name)};`),
  '*/',
  '',
  `CREATE SCHEMA IF NOT EXISTS ${SCHEMA};`,
  '',
);

push('/** ==================== Tablas nuevas ==================== */', '');
for (const tb of TABLES_LOTE) push(...tableDdl(tb, tableNames));
push('/** ==================== Indices ==================== */', '');
for (const tb of TABLES_LOTE) push(...indexDdl(tb));
push('', '/** ==================== Documentacion (COMMENT ON) ==================== */', '');
for (const tb of TABLES_LOTE) push(...commentDdl(tb));

push('/** ==================== Datos de catalogo ==================== */', '');
for (const name of ['T_LoteEnriquecimientoEstado', 'T_EnriquecimientoMetodo', 'T_EnriquecimientoResultado']) push(...seedDdl(name, SEEDS[name]));

push(readFileSync(loteSqlPath, 'utf8'), '');
push(...securityDdl());

writeFileSync(outPath, out.join(String.fromCharCode(10)), 'utf8');
console.log(`written ${outPath} (${out.length} chunks, ${TABLES_LOTE.length} new tables)`);
