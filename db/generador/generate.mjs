// Generates the DDL part of the Supabase (PostgreSQL) script from model.mjs.
// Usage: node generate.mjs <functions.sql> <output.sql>
import { readFileSync, writeFileSync } from 'node:fs';
import { SCHEMA, SEEDS, TABLES } from './model.mjs';

const [, , functionsPath, outPath] = process.argv;
const q = (id) => `"${id}"`;
const t = (name) => `${SCHEMA}.${q(name)}`;
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const TAB = '\t';

const AUDIT = [
  ['Estado', 'boolean NOT NULL DEFAULT true', 'Estado del registro (creado o eliminado).'],
  ['UsuarioCreacion', 'varchar(50) NOT NULL', 'Usuario de creacion del registro.'],
  ['UsuarioModificacion', 'varchar(50) NOT NULL', 'Usuario de modificacion del registro.'],
  ['FechaCreacion', 'timestamptz NOT NULL DEFAULT now()', 'Fecha de creacion del registro.'],
  ['FechaModificacion', 'timestamptz NOT NULL DEFAULT now()', 'Fecha de modificacion del registro.'],
  ['IdMigracion', 'integer NULL', 'Id de la tabla original al migrar.'],
];

const tableNames = new Set(TABLES.map((x) => x.name));
const out = [];
const push = (...lines) => out.push(...lines);

const today = '2026-11-27';
const objectList = TABLES.map((x) => `${SCHEMA}.${x.name}`);

push(
  '/*',
  `${TAB}Base de Datos: Supabase - proyecto de pruebas Integra Scraping Test (PostgreSQL)`,
  `${TAB}Objeto: esquema ${SCHEMA} (${TABLES.length} tablas, 1 vista, funciones de carga y procesamiento)`,
  `${TAB}Tipo de Cambio: CREATE SCHEMA / CREATE TABLE / CREATE VIEW / CREATE FUNCTION - Modelo nuevo`,
  `${TAB}Autor: Joseph Llanque`,
  `${TAB}Fecha: ${today}`,
  `${TAB}Requerimiento: Integra Scraping Test - Almacenamiento temporal de datos de TheirStack`,
  `${TAB}Descripcion: Guarda cada busqueda contra TheirStack en dos capas. Capa cruda: T_Consulta con la`,
  `${TAB}${TAB}solicitud y la respuesta JSON completas (nada se pierde y se puede reprocesar sin gastar creditos).`,
  `${TAB}${TAB}Capa normalizada: ofertas, empresas, ubicaciones, palabras clave, personas y catalogos, mas las`,
  `${TAB}${TAB}tablas puente que registran que trajo cada consulta y las metricas de ese momento.`,
  '',
  `${TAB}Uso:`,
  `${TAB}${TAB}1. SELECT * FROM ${SCHEMA}."SP_ConsultaRegistrar"(...)  -> guarda la capa cruda y devuelve el Id.`,
  `${TAB}${TAB}2. SELECT * FROM ${SCHEMA}."SP_ConsultaProcesar"(Id, Usuario) -> normaliza (reejecutable).`,
  `${TAB}${TAB}Por la API de datos (POST /rest/v1/rpc/SP_ConsultaRegistrar con Content-Profile: ${SCHEMA}) las claves`,
  `${TAB}${TAB}del JSON van en minusculas: p_codigoconsultatipo, p_cuerposolicitud, p_idconsulta, p_usuario, etc.`,
  `${TAB}${TAB}(PostgreSQL guarda en minusculas los nombres de parametros declarados sin comillas).`,
  '',
  `${TAB}Este archivo se genera con db/generador (node generate.mjs functions.sql <salida>); no editarlo a mano.`,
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
  `COMMENT ON SCHEMA ${SCHEMA} IS ${lit('Integra Scraping Test: datos obtenidos de TheirStack (capa cruda y normalizada).')};`,
  '',
);

// ---- Tables
push('/** ==================== Tablas ==================== */', '');
for (const tb of TABLES) {
  const lines = [];
  lines.push(`${TAB}${q('Id')} integer GENERATED ALWAYS AS IDENTITY`);
  for (const col of tb.columns) {
    const def = col.def !== undefined && col.def !== null ? ` DEFAULT ${col.def}` : '';
    lines.push(`${TAB},${q(col.name)} ${col.type} ${col.nullable ? 'NULL' : 'NOT NULL'}${def}`);
  }
  lines.push(`${TAB}/** Auditoria obligatoria */`);
  for (const [name, spec] of AUDIT) lines.push(`${TAB},${q(name)} ${spec}`);
  lines.push(`${TAB},CONSTRAINT ${q(`PK_${tb.name}`)} PRIMARY KEY (${q('Id')})`);
  for (const col of tb.columns.filter((x) => x.fk)) {
    if (!tableNames.has(col.fk)) throw new Error(`Unknown FK target ${col.fk}`);
    const name = `FK_${tb.name}_${col.name}`;
    if (name.length > 63) throw new Error(`Name too long: ${name}`);
    const onDelete = col.fk === tb.name ? '' : '';
    lines.push(`${TAB},CONSTRAINT ${q(name)} FOREIGN KEY (${q(col.name)}) REFERENCES ${t(col.fk)} (${q('Id')})${onDelete}`);
  }
  for (const u of tb.uniques) {
    let name = `UQ_${tb.name}_${u.join('_')}`;
    /** PostgreSQL truncates identifiers over 63 chars: fall back to a descriptive short name. */
    if (name.length > 63) name = `UQ_${tb.name}_ClaveNatural`;
    if (name.length > 63) throw new Error(`Name too long: ${name}`);
    lines.push(`${TAB},CONSTRAINT ${q(name)} UNIQUE (${u.map(q).join(', ')})`);
  }
  push(`CREATE TABLE IF NOT EXISTS ${t(tb.name)}`, '(', ...lines, ');', '');
}

// ---- Indexes on FK columns not already leading a unique constraint
push('/** ==================== Indices ==================== */', '');
for (const tb of TABLES) {
  for (const col of tb.columns.filter((x) => x.fk)) {
    const leads = tb.uniques.some((u) => u[0] === col.name);
    if (leads) continue;
    const name = `INC_${tb.name}_${col.name}`;
    if (name.length > 63) throw new Error(`Name too long: ${name}`);
    push(`CREATE INDEX IF NOT EXISTS ${q(name)} ON ${t(tb.name)} (${q(col.name)});`);
  }
}
push(
  `CREATE INDEX IF NOT EXISTS ${q('INC_T_Oferta_FechaPublicacion')} ON ${t('T_Oferta')} (${q('FechaPublicacion')});`,
  `CREATE INDEX IF NOT EXISTS ${q('INC_T_Consulta_FechaEjecucion')} ON ${t('T_Consulta')} (${q('FechaEjecucion')});`,
  `CREATE INDEX IF NOT EXISTS ${q('INC_T_Ubicacion_NombreVisible')} ON ${t('T_Ubicacion')} (${q('NombreVisible')});`,
  `CREATE INDEX IF NOT EXISTS ${q('INC_T_Persona_NombreCompleto')} ON ${t('T_Persona')} (${q('NombreCompleto')});`,
  '',
);

// ---- Comments
push('/** ==================== Documentacion (COMMENT ON) ==================== */', '');
for (const tb of TABLES) {
  push(`COMMENT ON TABLE ${t(tb.name)} IS ${lit(tb.comment)};`);
  push(`COMMENT ON COLUMN ${t(tb.name)}.${q('Id')} IS ${lit('Es primary key.')};`);
  for (const col of tb.columns) push(`COMMENT ON COLUMN ${t(tb.name)}.${q(col.name)} IS ${lit(col.comment)};`);
  for (const [name, , comment] of AUDIT) push(`COMMENT ON COLUMN ${t(tb.name)}.${q(name)} IS ${lit(comment)};`);
  push('');
}

// ---- Seeds (idempotent)
push('/** ==================== Datos de catalogo ==================== */', '');
const SEED_USER = 'carga.inicial';
push(`/** Usuario de auditoria para la carga inicial de catalogos. */`);
for (const [table, rows] of Object.entries(SEEDS)) {
  const objs = rows.map((r) => (Array.isArray(r) ? { Codigo: r[0], Nombre: r[1] } : r));
  const cols = Object.keys(objs[0]);
  const key = cols[0];
  const values = objs
    .map((o) => `${TAB}(${cols.map((k) => (typeof o[k] === 'boolean' ? String(o[k]) : lit(o[k]))).join(', ')}, ${lit(SEED_USER)}, ${lit(SEED_USER)})`)
    .join('\n,');
  push(
    `INSERT INTO ${t(table)} (${[...cols, 'UsuarioCreacion', 'UsuarioModificacion'].map(q).join(', ')})`,
    'VALUES',
    values,
    `ON CONFLICT (${q(key)}) DO NOTHING;`,
    '',
  );
}

// ---- Functions and view (hand written)
push(readFileSync(functionsPath, 'utf8'), '');

// ---- Security
push(
  '/** ==================== Seguridad ==================== */',
  '/** RLS activo y sin politicas: anon y authenticated no ven nada; service_role omite RLS. */',
  'DO $$',
  'DECLARE',
  `${TAB}v_Tabla record;`,
  'BEGIN',
  `${TAB}FOR v_Tabla IN SELECT tablename FROM pg_tables WHERE schemaname = ${lit(SCHEMA)}`,
  `${TAB}LOOP`,
  `${TAB}${TAB}EXECUTE format(${lit('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY')}, ${lit(SCHEMA)}, v_Tabla.tablename);`,
  `${TAB}END LOOP;`,
  'END',
  '$$;',
  '',
  `REVOKE ALL ON SCHEMA ${SCHEMA} FROM PUBLIC;`,
  `REVOKE ALL ON ALL TABLES IN SCHEMA ${SCHEMA} FROM PUBLIC;`,
  `REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ${SCHEMA} FROM PUBLIC;`,
  'DO $$',
  'BEGIN',
  `${TAB}IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${lit('anon')}) THEN`,
  `${TAB}${TAB}EXECUTE ${lit(`REVOKE ALL ON SCHEMA ${SCHEMA} FROM anon, authenticated`)};`,
  `${TAB}${TAB}EXECUTE ${lit(`REVOKE ALL ON ALL TABLES IN SCHEMA ${SCHEMA} FROM anon, authenticated`)};`,
  `${TAB}${TAB}EXECUTE ${lit(`REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ${SCHEMA} FROM anon, authenticated`)};`,
  `${TAB}END IF;`,
  `${TAB}IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = ${lit('service_role')}) THEN`,
  `${TAB}${TAB}EXECUTE ${lit(`GRANT USAGE ON SCHEMA ${SCHEMA} TO service_role`)};`,
  `${TAB}${TAB}EXECUTE ${lit(`GRANT ALL ON ALL TABLES IN SCHEMA ${SCHEMA} TO service_role`)};`,
  `${TAB}${TAB}EXECUTE ${lit(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${SCHEMA} TO service_role`)};`,
  `${TAB}${TAB}EXECUTE ${lit(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${SCHEMA} TO service_role`)};`,
  `${TAB}END IF;`,
  'END',
  '$$;',
  '',
  `/** Para invocar las funciones por la API de datos, agrega "${SCHEMA}" en Project Settings > Data API > Exposed schemas. */`,
  '',
);

writeFileSync(outPath, out.join('\n'), 'utf8');
console.log(`written ${outPath} (${out.length} lines, ${TABLES.length} tables)`);
