// Generates the DDL part of the Supabase (PostgreSQL) script from model.mjs.
// Usage: node generate.mjs <functions.sql> [<functions_perfil.sql> <functions_lote.sql> ...] <output.sql>
import { readFileSync, writeFileSync } from 'node:fs';
import { SCHEMA, SEEDS, TABLES } from './model.mjs';
import { TAB, q, t, lit, tableDdl, indexDdl, commentDdl, seedDdl, securityDdl } from './ddl.mjs';

const args = process.argv.slice(2);
const outPath = args.pop();
const functionsPaths = args;

const tableNames = new Set(TABLES.map((x) => x.name));
const out = [];
const push = (...lines) => out.push(...lines);

const today = '2026-11-27';

push(
  '/*',
  `${TAB}Base de Datos: Supabase - proyecto de pruebas Integra Scraping Test (PostgreSQL)`,
  `${TAB}Objeto: esquema ${SCHEMA} (${TABLES.length} tablas, 2 vistas, funciones de carga, procesamiento y lectura)`,
  `${TAB}Tipo de Cambio: CREATE SCHEMA / CREATE TABLE / CREATE VIEW / CREATE FUNCTION - Modelo nuevo`,
  `${TAB}Autor: Joseph Llanque`,
  `${TAB}Fecha: ${today}`,
  `${TAB}Requerimiento: Integra Scraping Test - Almacenamiento temporal de datos de TheirStack, EnrichLayer y Crustdata`,
  `${TAB}Modificado por: Joseph Llanque - 2026-11-30 - Se agrega el modulo de perfiles de personas y empresas (EnrichLayer y Crustdata).`,
  `${TAB}Modificado por: Joseph Llanque - 2026-12-01 - Se agrega el modulo de lotes de enriquecimiento de perfiles (T_LoteEnriquecimiento*, catalogos y funciones SP_LoteEnriquecimiento*).`,
  `${TAB}Descripcion: Guarda cada consulta a TheirStack, EnrichLayer o Crustdata en dos capas. Capa cruda: T_Consulta con la`,
  `${TAB}${TAB}solicitud y la respuesta JSON completas (nada se pierde y se puede reprocesar sin gastar creditos).`,
  `${TAB}${TAB}Capa normalizada: ofertas, empresas, ubicaciones, palabras clave, personas y catalogos, mas las`,
  `${TAB}${TAB}tablas puente que registran que trajo cada consulta y las metricas de ese momento. Los perfiles de`,
  `${TAB}${TAB}personas y empresas de EnrichLayer y Crustdata se normalizan en T_PerfilPersona y T_PerfilEmpresa. Los lotes de`,
  `${TAB}${TAB}enriquecimiento (T_LoteEnriquecimiento y sus registros, intentos y resultados) guardan la cascada por proveedor`,
  `${TAB}${TAB}sin celulares, correos ni nombres de los leads.`,
  '',
  `${TAB}Uso:`,
  `${TAB}${TAB}1. SELECT * FROM ${SCHEMA}."SP_ConsultaRegistrar"(...)  -> guarda la capa cruda y devuelve el Id.`,
  `${TAB}${TAB}2. SELECT * FROM ${SCHEMA}."SP_ConsultaProcesar"(Id, Usuario) -> normaliza (reejecutable).`,
  `${TAB}${TAB}Por la API de datos (POST /rest/v1/rpc/SP_ConsultaRegistrar con Content-Profile: ${SCHEMA}) las claves`,
  `${TAB}${TAB}del JSON van en minusculas: p_codigoconsultatipo, p_cuerposolicitud, p_idconsulta, p_usuario, etc.`,
  `${TAB}${TAB}(PostgreSQL guarda en minusculas los nombres de parametros declarados sin comillas).`,
  '',
  `${TAB}Este archivo se genera con db/generador (node generate.mjs functions.sql functions_perfil.sql functions_lote.sql <salida>); no editarlo a mano.`,
  '',
  `${TAB}Adaptacion del estandar BSG (SQL Server) a PostgreSQL:`,
  `${TAB}${TAB}- [schema].[T_Tabla] -> ${SCHEMA}."T_Tabla". Los nombres PascalCase van SIEMPRE entre comillas dobles.`,
  `${TAB}${TAB}- Schema propio (${SCHEMA}); nunca public (equivalente a nunca dbo).`,
  `${TAB}${TAB}- IDENTITY(1,1) -> GENERATED ALWAYS AS IDENTITY; bit -> boolean; datetime -> timestamptz.`,
  `${TAB}${TAB}- sp_addextendedproperty -> COMMENT ON TABLE / COLUMN.`,
  `${TAB}${TAB}- RowVersion (timestamp) no existe en PostgreSQL: la columna de sistema xmin cumple esa funcion.`,
  `${TAB}${TAB}- COLLATE Modern_Spanish_CI_AS no aplica; se usa la intercalacion de la base.`,
  `${TAB}${TAB}- IF de existencia + PRINT -> CREATE ... IF NOT EXISTS (PostgreSQL emite NOTICE si ya existe).`,
  `${TAB}${TAB}- Restricciones con nombre dentro del CREATE TABLE para que el script sea reejecutable.`,
  `${TAB}${TAB}- SP -> FUNCTION (PostgREST solo invoca funciones). Parametros @Campo -> p_Campo.`,
  `${TAB}${TAB}- Sin BOM: el editor SQL de Supabase y psql no lo eliminan.`,
  '',
  `${TAB}Seguridad: RLS activo en todas las tablas y sin politicas; solo service_role (servidor) lee y escribe.`,
  '',
  `${TAB}Rollback:`,
  `${TAB}DROP SCHEMA ${SCHEMA} CASCADE;`,
  '*/',
  '',
  `CREATE SCHEMA IF NOT EXISTS ${SCHEMA};`,
  `COMMENT ON SCHEMA ${SCHEMA} IS ${lit('Integra Scraping Test: datos obtenidos de TheirStack, EnrichLayer y Crustdata (capa cruda y normalizada).')};`,
  '',
);

// ---- Tables
push('/** ==================== Tablas ==================== */', '');
for (const tb of TABLES) push(...tableDdl(tb, tableNames));

// ---- Indexes
push('/** ==================== Indices ==================== */', '');
for (const tb of TABLES) push(...indexDdl(tb));
push(
  `CREATE INDEX IF NOT EXISTS ${q('INC_T_Oferta_FechaPublicacion')} ON ${t('T_Oferta')} (${q('FechaPublicacion')});`,
  `CREATE INDEX IF NOT EXISTS ${q('INC_T_Consulta_FechaEjecucion')} ON ${t('T_Consulta')} (${q('FechaEjecucion')});`,
  `CREATE INDEX IF NOT EXISTS ${q('INC_T_Ubicacion_NombreVisible')} ON ${t('T_Ubicacion')} (${q('NombreVisible')});`,
  `CREATE INDEX IF NOT EXISTS ${q('INC_T_Persona_NombreCompleto')} ON ${t('T_Persona')} (${q('NombreCompleto')});`,
  '',
);

// ---- Comments
push('/** ==================== Documentacion (COMMENT ON) ==================== */', '');
for (const tb of TABLES) push(...commentDdl(tb));

// ---- Seeds (idempotent)
push('/** ==================== Datos de catalogo ==================== */', '');
push('/** Usuario de auditoria para la carga inicial de catalogos. */');
for (const [table, rows] of Object.entries(SEEDS)) push(...seedDdl(table, rows));

// ---- Functions and view (hand written)
for (const f of functionsPaths) push(readFileSync(f, 'utf8'), '');

// ---- Security
push(...securityDdl());

writeFileSync(outPath, out.join(String.fromCharCode(10)), 'utf8');
console.log(`written ${outPath} (${out.length} lines, ${TABLES.length} tables)`);
