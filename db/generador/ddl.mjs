// Shared DDL helpers for generate.mjs (full script) and generate-alter.mjs (incremental migration).
import { SCHEMA, EXTRA_INDEXES } from './model.mjs';

export const TAB = '\t';
export const q = (id) => `"${id}"`;
export const t = (name) => `${SCHEMA}.${q(name)}`;
export const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
export const SEED_USER = 'carga.inicial';

export const AUDIT = [
  ['Estado', 'boolean NOT NULL DEFAULT true', 'Estado del registro (creado o eliminado).'],
  ['UsuarioCreacion', 'varchar(50) NOT NULL', 'Usuario de creacion del registro.'],
  ['UsuarioModificacion', 'varchar(50) NOT NULL', 'Usuario de modificacion del registro.'],
  ['FechaCreacion', 'timestamptz NOT NULL DEFAULT now()', 'Fecha de creacion del registro.'],
  ['FechaModificacion', 'timestamptz NOT NULL DEFAULT now()', 'Fecha de modificacion del registro.'],
  ['IdMigracion', 'integer NULL', 'Id de la tabla original al migrar.'],
];

export function fkName(tb, col) {
  const name = `FK_${tb.name}_${col.name}`;
  if (name.length > 63) throw new Error(`Name too long: ${name}`);
  return name;
}

export function uniqueName(tb, u) {
  let name = `UQ_${tb.name}_${u.join('_')}`;
  /** PostgreSQL truncates identifiers over 63 chars: fall back to a descriptive short name. */
  if (name.length > 63) name = `UQ_${tb.name}_ClaveNatural`;
  if (name.length > 63) throw new Error(`Name too long: ${name}`);
  return name;
}

/** CREATE TABLE IF NOT EXISTS for one table. */
export function tableDdl(tb, tableNames) {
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
    lines.push(`${TAB},CONSTRAINT ${q(fkName(tb, col))} FOREIGN KEY (${q(col.name)}) REFERENCES ${t(col.fk)} (${q('Id')})`);
  }
  for (const u of tb.uniques) lines.push(`${TAB},CONSTRAINT ${q(uniqueName(tb, u))} UNIQUE (${u.map(q).join(', ')})`);
  return [`CREATE TABLE IF NOT EXISTS ${t(tb.name)}`, '(', ...lines, ');', ''];
}

/** Indexes on FK columns not already leading a unique constraint, plus the model's extra indexes. */
export function indexDdl(tb) {
  const out = [];
  for (const col of tb.columns.filter((x) => x.fk)) {
    if (tb.uniques.some((u) => u[0] === col.name)) continue;
    const name = `INC_${tb.name}_${col.name}`;
    if (name.length > 63) throw new Error(`Name too long: ${name}`);
    out.push(`CREATE INDEX IF NOT EXISTS ${q(name)} ON ${t(tb.name)} (${q(col.name)});`);
  }
  for (const [table, column] of EXTRA_INDEXES.filter(([table]) => table === tb.name)) {
    const name = `INC_${table}_${column}`;
    if (name.length > 63) throw new Error(`Name too long: ${name}`);
    out.push(`CREATE INDEX IF NOT EXISTS ${q(name)} ON ${t(table)} (${q(column)});`);
  }
  return out;
}

/** COMMENT ON for the table and all its columns (idempotent). */
export function commentDdl(tb) {
  const out = [`COMMENT ON TABLE ${t(tb.name)} IS ${lit(tb.comment)};`, `COMMENT ON COLUMN ${t(tb.name)}.${q('Id')} IS ${lit('Es primary key.')};`];
  for (const col of tb.columns) out.push(`COMMENT ON COLUMN ${t(tb.name)}.${q(col.name)} IS ${lit(col.comment)};`);
  for (const [name, , comment] of AUDIT) out.push(`COMMENT ON COLUMN ${t(tb.name)}.${q(name)} IS ${lit(comment)};`);
  out.push('');
  return out;
}

/** Idempotent catalog seed. A { ref, key, value } cell is emitted as a subquery on the referenced catalog. */
export function seedDdl(table, rows) {
  const objs = rows.map((r) => (Array.isArray(r) ? { Codigo: r[0], Nombre: r[1] } : r));
  const cols = Object.keys(objs[0]);
  const cell = (v) => {
    if (typeof v === 'boolean') return String(v);
    if (v && typeof v === 'object' && v.ref) return `(SELECT R.${q('Id')} FROM ${t(v.ref)} R WHERE R.${q(v.key)} = ${lit(v.value)})`;
    return lit(v);
  };
  const values = objs.map((o) => `${TAB}(${cols.map((k) => cell(o[k])).join(', ')}, ${lit(SEED_USER)}, ${lit(SEED_USER)})`).join('\n,');
  return [
    `INSERT INTO ${t(table)} (${[...cols, 'UsuarioCreacion', 'UsuarioModificacion'].map(q).join(', ')})`,
    'VALUES',
    values,
    `ON CONFLICT (${q(cols[0])}) DO NOTHING;`,
    '',
  ];
}

/** RLS + grants block (idempotent; also valid on an existing schema). */
export function securityDdl() {
  return [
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
  ];
}
