/*
	Base de Datos: Supabase - proyecto de pruebas Integra Scraping Test (PostgreSQL)
	Objeto: esquema scr - modulo de perfiles de personas y empresas (16 tablas nuevas, 13 funciones nuevas, 2 funciones modificadas)
	Tipo de Cambio: CREATE TABLE / ALTER TABLE / CREATE FUNCTION / CREATE OR REPLACE FUNCTION - Migracion incremental
	Autor: Joseph Llanque
	Fecha: 2026-11-30
	Requerimiento: Integra Scraping Test - Perfiles de personas y empresas de EnrichLayer y Crustdata
	Descripcion: Extiende el esquema scr original (41 tablas) sin tocar sus datos:
		1. T_Proveedor (theirstack, enrichlayer, crustdata) y T_ConsultaTipo.IdProveedor (los tipos existentes se
		   asignan a theirstack y la columna pasa a NOT NULL). Nuevos tipos: enrichlayer.persona, enrichlayer.empresa,
		   crustdata.persona y crustdata.empresa.
		2. Perfiles normalizados: T_PerfilPersona (+ experiencia, educacion, habilidad, idioma, certificacion),
		   T_PerfilEmpresa (+ especialidad, ubicacion, financiamiento), catalogos T_Habilidad, T_Idioma y
		   T_Especialidad, y las instantaneas T_ConsultaPerfilPersona y T_ConsultaPerfilEmpresa.
		3. SP_ConsultaRegistrar y SP_ConsultaProcesar se reemplazan con la misma firma (despacho por tipo de consulta);
		   nuevas funciones de normalizacion (F_PerfilPersonaAsegurar, F_PerfilEmpresaAsegurar, ...) y de lectura
		   (SP_ConsultaListar, SP_ConsultaObtener). Nunca se normalizan correos ni telefonos personales.
		4. RLS en las tablas nuevas y EXECUTE solo para service_role.

	Es reejecutable: todo usa IF NOT EXISTS, ON CONFLICT DO NOTHING o CREATE OR REPLACE.
	Este archivo se genera con db/generador (node generate-alter.mjs functions.sql functions_perfil.sql <salida>); no editarlo a mano.
	Aplicar despues de supabase_scr_TheirStack_Create.sql (version del 2026-11-27) y antes de usar los tipos nuevos.

	Rollback (en este orden):
		1. Restaurar SP_ConsultaRegistrar y SP_ConsultaProcesar con sus definiciones de la version anterior de
		   supabase_scr_TheirStack_Create.sql (estan en el script completo del 2026-11-27, antes de este cambio).
		DROP FUNCTION IF EXISTS scr."F_FechaDesdeJson"(JSONB);
		DROP FUNCTION IF EXISTS scr."F_DominioDesdeUrl"(TEXT);
		DROP FUNCTION IF EXISTS scr."F_PaisObtenerId"(TEXT, TEXT);
		DROP FUNCTION IF EXISTS scr."F_HabilidadAsegurar"(TEXT, TEXT);
		DROP FUNCTION IF EXISTS scr."F_IdiomaAsegurar"(TEXT, TEXT);
		DROP FUNCTION IF EXISTS scr."F_EspecialidadAsegurar"(TEXT, TEXT);
		DROP FUNCTION IF EXISTS scr."F_PerfilEmpresaObtenerId"(INTEGER, TEXT, TEXT);
		DROP FUNCTION IF EXISTS scr."F_PerfilEmpresaAsegurar"(TEXT, JSONB, TEXT);
		DROP FUNCTION IF EXISTS scr."F_PerfilPersonaAsegurar"(TEXT, JSONB, TEXT);
		DROP FUNCTION IF EXISTS scr."F_RespuestaRegistroContar"(JSONB, TEXT);
		DROP FUNCTION IF EXISTS scr."F_ConsultaPerfilProcesar"(INTEGER, TEXT, JSONB, TEXT);
		DROP FUNCTION IF EXISTS scr."SP_ConsultaListar"(TEXT, TEXT, TIMESTAMPTZ);
		DROP FUNCTION IF EXISTS scr."SP_ConsultaObtener"(INTEGER);
		DELETE FROM scr."T_ConsultaTipo" WHERE "Codigo" IN ('enrichlayer.persona', 'enrichlayer.empresa', 'crustdata.persona', 'crustdata.empresa'); -- solo si no hay consultas de esos tipos
		ALTER TABLE scr."T_ConsultaTipo" DROP CONSTRAINT IF EXISTS "FK_T_ConsultaTipo_IdProveedor";
		ALTER TABLE scr."T_ConsultaTipo" DROP COLUMN IF EXISTS "IdProveedor";
		DROP TABLE IF EXISTS scr."T_ConsultaPerfilEmpresa";
		DROP TABLE IF EXISTS scr."T_ConsultaPerfilPersona";
		DROP TABLE IF EXISTS scr."T_PerfilPersonaCertificacion";
		DROP TABLE IF EXISTS scr."T_PerfilPersonaIdioma";
		DROP TABLE IF EXISTS scr."T_PerfilPersonaHabilidad";
		DROP TABLE IF EXISTS scr."T_PerfilPersonaEducacion";
		DROP TABLE IF EXISTS scr."T_PerfilPersonaExperiencia";
		DROP TABLE IF EXISTS scr."T_PerfilPersona";
		DROP TABLE IF EXISTS scr."T_PerfilEmpresaFinanciamiento";
		DROP TABLE IF EXISTS scr."T_PerfilEmpresaUbicacion";
		DROP TABLE IF EXISTS scr."T_PerfilEmpresaEspecialidad";
		DROP TABLE IF EXISTS scr."T_PerfilEmpresa";
		DROP TABLE IF EXISTS scr."T_Especialidad";
		DROP TABLE IF EXISTS scr."T_Idioma";
		DROP TABLE IF EXISTS scr."T_Habilidad";
		DROP TABLE IF EXISTS scr."T_Proveedor";
*/

CREATE SCHEMA IF NOT EXISTS scr;

/** ==================== Proveedores y tipos de consulta ==================== */

CREATE TABLE IF NOT EXISTS scr."T_Proveedor"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(30) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	,"UrlBase" varchar(300) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Proveedor" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Proveedor_Codigo" UNIQUE ("Codigo")
);


COMMENT ON TABLE scr."T_Proveedor" IS 'Catalogo de proveedores externos de datos (TheirStack, EnrichLayer, Crustdata).';
COMMENT ON COLUMN scr."T_Proveedor"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Proveedor"."Codigo" IS 'Codigo del proveedor: theirstack, enrichlayer o crustdata.';
COMMENT ON COLUMN scr."T_Proveedor"."Nombre" IS 'Nombre comercial del proveedor.';
COMMENT ON COLUMN scr."T_Proveedor"."UrlBase" IS 'Url base del servicio del proveedor.';
COMMENT ON COLUMN scr."T_Proveedor"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Proveedor"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Proveedor"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Proveedor"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Proveedor"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Proveedor"."IdMigracion" IS 'Id de la tabla original al migrar.';

INSERT INTO scr."T_Proveedor" ("Codigo", "Nombre", "UrlBase", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('theirstack', 'TheirStack', 'https://api.theirstack.com', 'carga.inicial', 'carga.inicial')
,	('enrichlayer', 'EnrichLayer', 'https://enrichlayer.com', 'carga.inicial', 'carga.inicial')
,	('crustdata', 'Crustdata', 'https://api.crustdata.com', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

ALTER TABLE scr."T_ConsultaTipo" ADD COLUMN IF NOT EXISTS "IdProveedor" integer NULL;

/** Tipos nuevos (los dos existentes no cambian) */
INSERT INTO scr."T_ConsultaTipo" ("Codigo", "Nombre", "Endpoint", "IdProveedor", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('jobs', 'Busqueda de ofertas', '/v1/jobs/search', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'theirstack'), 'carga.inicial', 'carga.inicial')
,	('companies', 'Busqueda de empresas', '/v1/companies/search', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'theirstack'), 'carga.inicial', 'carga.inicial')
,	('enrichlayer.persona', 'Perfil de persona (EnrichLayer)', '/api/v2/profile', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'enrichlayer'), 'carga.inicial', 'carga.inicial')
,	('enrichlayer.empresa', 'Perfil de empresa (EnrichLayer)', '/api/v2/company', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'enrichlayer'), 'carga.inicial', 'carga.inicial')
,	('crustdata.persona', 'Perfil de persona (Crustdata)', '/person/enrich', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'crustdata'), 'carga.inicial', 'carga.inicial')
,	('crustdata.empresa', 'Perfil de empresa (Crustdata)', '/company/enrich', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'crustdata'), 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

/** Relleno de los tipos existentes: todos son de TheirStack */
UPDATE scr."T_ConsultaTipo" SET
	"IdProveedor" = (SELECT PV."Id" FROM scr."T_Proveedor" PV WHERE PV."Codigo" = 'theirstack')
WHERE "IdProveedor" IS NULL;

ALTER TABLE scr."T_ConsultaTipo" ALTER COLUMN "IdProveedor" SET NOT NULL;
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_T_ConsultaTipo_IdProveedor' AND conrelid = 'scr."T_ConsultaTipo"'::regclass) THEN
		ALTER TABLE scr."T_ConsultaTipo" ADD CONSTRAINT "FK_T_ConsultaTipo_IdProveedor" FOREIGN KEY ("IdProveedor") REFERENCES scr."T_Proveedor" ("Id");
	END IF;
END
$$;
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaTipo_IdProveedor" ON scr."T_ConsultaTipo" ("IdProveedor");

COMMENT ON TABLE scr."T_ConsultaTipo" IS 'Catalogo de tipos de consulta a los proveedores de datos (TheirStack, EnrichLayer y Crustdata).';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Codigo" IS 'Codigo del tipo de consulta: jobs, companies, enrichlayer.persona, enrichlayer.empresa, crustdata.persona o crustdata.empresa.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Nombre" IS 'Nombre legible del tipo de consulta.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Endpoint" IS 'Ruta del servicio consultado, por ejemplo /v1/jobs/search.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."IdProveedor" IS 'Proveedor que atiende este tipo de consulta. Es clave foranea de T_Proveedor.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaTipo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Consulta" IS 'Cada consulta ejecutada contra un proveedor (TheirStack, EnrichLayer o Crustdata): solicitud y respuesta cruda completas (capa cruda).';
COMMENT ON COLUMN scr."T_Consulta"."RegistroCantidad" IS 'Cantidad de registros devueltos: elementos de data (TheirStack), perfiles coincidentes (Crustdata) o 1 por perfil (EnrichLayer).';
COMMENT ON SCHEMA scr IS 'Integra Scraping Test: datos obtenidos de TheirStack, EnrichLayer y Crustdata (capa cruda y normalizada).';

/** ==================== Tablas nuevas ==================== */

CREATE TABLE IF NOT EXISTS scr."T_Habilidad"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Nombre" varchar(300) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Habilidad" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Habilidad_Nombre" UNIQUE ("Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_Idioma"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Nombre" varchar(100) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Idioma" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Idioma_Nombre" UNIQUE ("Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_Especialidad"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Nombre" varchar(300) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Especialidad" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Especialidad_Nombre" UNIQUE ("Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilEmpresa"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdProveedor" integer NOT NULL
	,"IdExterno" varchar(300) NOT NULL
	,"Nombre" varchar(300) NOT NULL
	,"Dominio" varchar(200) NULL
	,"SitioWeb" varchar(500) NULL
	,"Descripcion" text NULL
	,"Lema" varchar(500) NULL
	,"IdIndustria" integer NULL
	,"IdPais" integer NULL
	,"PaisTexto" varchar(150) NULL
	,"Ciudad" varchar(200) NULL
	,"Region" varchar(200) NULL
	,"CodigoPostal" varchar(30) NULL
	,"Direccion" varchar(500) NULL
	,"EmpleadoMinimo" integer NULL
	,"EmpleadoMaximo" integer NULL
	,"EmpleadoCantidad" integer NULL
	,"SeguidorCantidad" integer NULL
	,"FundacionAnio" integer NULL
	,"EmpresaTipo" varchar(100) NULL
	,"UrlPerfil" varchar(500) NULL
	,"LogoUrl" varchar(1000) NULL
	,"FinanciamientoTotalUsd" numeric(20,2) NULL
	,"IngresoEstimadoMinimoUsd" numeric(20,2) NULL
	,"IngresoEstimadoMaximoUsd" numeric(20,2) NULL
	,"FechaActualizacionFuente" timestamptz NULL
	,"IdEmpresa" integer NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilEmpresa" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresa_IdProveedor" FOREIGN KEY ("IdProveedor") REFERENCES scr."T_Proveedor" ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresa_IdIndustria" FOREIGN KEY ("IdIndustria") REFERENCES scr."T_Industria" ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresa_IdPais" FOREIGN KEY ("IdPais") REFERENCES scr."T_Pais" ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresa_IdEmpresa" FOREIGN KEY ("IdEmpresa") REFERENCES scr."T_Empresa" ("Id")
	,CONSTRAINT "UQ_T_PerfilEmpresa_IdProveedor_IdExterno" UNIQUE ("IdProveedor", "IdExterno")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilEmpresaEspecialidad"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdPerfilEmpresa" integer NOT NULL
	,"IdEspecialidad" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilEmpresaEspecialidad" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresaEspecialidad_IdPerfilEmpresa" FOREIGN KEY ("IdPerfilEmpresa") REFERENCES scr."T_PerfilEmpresa" ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresaEspecialidad_IdEspecialidad" FOREIGN KEY ("IdEspecialidad") REFERENCES scr."T_Especialidad" ("Id")
	,CONSTRAINT "UQ_T_PerfilEmpresaEspecialidad_IdPerfilEmpresa_IdEspecialidad" UNIQUE ("IdPerfilEmpresa", "IdEspecialidad")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilEmpresaUbicacion"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdPerfilEmpresa" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"Direccion" varchar(500) NULL
	,"Ciudad" varchar(200) NULL
	,"Region" varchar(200) NULL
	,"IdPais" integer NULL
	,"PaisTexto" varchar(150) NULL
	,"CodigoPostal" varchar(30) NULL
	,"EsSede" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilEmpresaUbicacion" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresaUbicacion_IdPerfilEmpresa" FOREIGN KEY ("IdPerfilEmpresa") REFERENCES scr."T_PerfilEmpresa" ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresaUbicacion_IdPais" FOREIGN KEY ("IdPais") REFERENCES scr."T_Pais" ("Id")
	,CONSTRAINT "UQ_T_PerfilEmpresaUbicacion_IdPerfilEmpresa_Posicion" UNIQUE ("IdPerfilEmpresa", "Posicion")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilEmpresaFinanciamiento"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdPerfilEmpresa" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"Ronda" varchar(100) NULL
	,"Fecha" date NULL
	,"MontoUsd" numeric(20,2) NULL
	,"MontoTexto" varchar(100) NULL
	,"InversionistaCantidad" integer NULL
	,"InversionistaTexto" varchar(2000) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilEmpresaFinanciamiento" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilEmpresaFinanciamiento_IdPerfilEmpresa" FOREIGN KEY ("IdPerfilEmpresa") REFERENCES scr."T_PerfilEmpresa" ("Id")
	,CONSTRAINT "UQ_T_PerfilEmpresaFinanciamiento_IdPerfilEmpresa_Posicion" UNIQUE ("IdPerfilEmpresa", "Posicion")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilPersona"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdProveedor" integer NOT NULL
	,"IdExterno" varchar(300) NOT NULL
	,"NombreCompleto" varchar(300) NULL
	,"Nombre" varchar(150) NULL
	,"Apellido" varchar(150) NULL
	,"Titular" varchar(500) NULL
	,"Resumen" text NULL
	,"Ocupacion" varchar(500) NULL
	,"IdPais" integer NULL
	,"PaisTexto" varchar(150) NULL
	,"Ciudad" varchar(200) NULL
	,"Region" varchar(200) NULL
	,"UbicacionTexto" varchar(300) NULL
	,"UrlPerfil" varchar(500) NULL
	,"FotoUrl" varchar(1000) NULL
	,"SeguidorCantidad" integer NULL
	,"ConexionCantidad" integer NULL
	,"ExperienciaAnio" numeric(6,2) NULL
	,"FechaActualizacionFuente" timestamptz NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilPersona" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilPersona_IdProveedor" FOREIGN KEY ("IdProveedor") REFERENCES scr."T_Proveedor" ("Id")
	,CONSTRAINT "FK_T_PerfilPersona_IdPais" FOREIGN KEY ("IdPais") REFERENCES scr."T_Pais" ("Id")
	,CONSTRAINT "UQ_T_PerfilPersona_IdProveedor_IdExterno" UNIQUE ("IdProveedor", "IdExterno")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilPersonaExperiencia"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdPerfilPersona" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"EmpresaNombre" varchar(300) NULL
	,"EmpresaUrlPerfil" varchar(500) NULL
	,"EmpresaIdExterno" varchar(300) NULL
	,"IdPerfilEmpresa" integer NULL
	,"Cargo" varchar(500) NULL
	,"Descripcion" text NULL
	,"Ubicacion" varchar(300) NULL
	,"FechaInicio" date NULL
	,"FechaFin" date NULL
	,"EsActual" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilPersonaExperiencia" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilPersonaExperiencia_IdPerfilPersona" FOREIGN KEY ("IdPerfilPersona") REFERENCES scr."T_PerfilPersona" ("Id")
	,CONSTRAINT "FK_T_PerfilPersonaExperiencia_IdPerfilEmpresa" FOREIGN KEY ("IdPerfilEmpresa") REFERENCES scr."T_PerfilEmpresa" ("Id")
	,CONSTRAINT "UQ_T_PerfilPersonaExperiencia_IdPerfilPersona_Posicion" UNIQUE ("IdPerfilPersona", "Posicion")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilPersonaEducacion"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdPerfilPersona" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"InstitucionNombre" varchar(300) NULL
	,"InstitucionUrlPerfil" varchar(500) NULL
	,"Titulo" varchar(300) NULL
	,"CampoEstudio" varchar(300) NULL
	,"FechaInicio" date NULL
	,"FechaFin" date NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilPersonaEducacion" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilPersonaEducacion_IdPerfilPersona" FOREIGN KEY ("IdPerfilPersona") REFERENCES scr."T_PerfilPersona" ("Id")
	,CONSTRAINT "UQ_T_PerfilPersonaEducacion_IdPerfilPersona_Posicion" UNIQUE ("IdPerfilPersona", "Posicion")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilPersonaHabilidad"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdPerfilPersona" integer NOT NULL
	,"IdHabilidad" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilPersonaHabilidad" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilPersonaHabilidad_IdPerfilPersona" FOREIGN KEY ("IdPerfilPersona") REFERENCES scr."T_PerfilPersona" ("Id")
	,CONSTRAINT "FK_T_PerfilPersonaHabilidad_IdHabilidad" FOREIGN KEY ("IdHabilidad") REFERENCES scr."T_Habilidad" ("Id")
	,CONSTRAINT "UQ_T_PerfilPersonaHabilidad_IdPerfilPersona_IdHabilidad" UNIQUE ("IdPerfilPersona", "IdHabilidad")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilPersonaIdioma"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdPerfilPersona" integer NOT NULL
	,"IdIdioma" integer NOT NULL
	,"NivelDominio" varchar(100) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilPersonaIdioma" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilPersonaIdioma_IdPerfilPersona" FOREIGN KEY ("IdPerfilPersona") REFERENCES scr."T_PerfilPersona" ("Id")
	,CONSTRAINT "FK_T_PerfilPersonaIdioma_IdIdioma" FOREIGN KEY ("IdIdioma") REFERENCES scr."T_Idioma" ("Id")
	,CONSTRAINT "UQ_T_PerfilPersonaIdioma_IdPerfilPersona_IdIdioma" UNIQUE ("IdPerfilPersona", "IdIdioma")
);

CREATE TABLE IF NOT EXISTS scr."T_PerfilPersonaCertificacion"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdPerfilPersona" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"Nombre" varchar(500) NULL
	,"Entidad" varchar(300) NULL
	,"CodigoCredencial" varchar(200) NULL
	,"FechaInicio" date NULL
	,"FechaFin" date NULL
	,"Url" varchar(1000) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PerfilPersonaCertificacion" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PerfilPersonaCertificacion_IdPerfilPersona" FOREIGN KEY ("IdPerfilPersona") REFERENCES scr."T_PerfilPersona" ("Id")
	,CONSTRAINT "UQ_T_PerfilPersonaCertificacion_IdPerfilPersona_Posicion" UNIQUE ("IdPerfilPersona", "Posicion")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaPerfilPersona"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsulta" integer NOT NULL
	,"IdPerfilPersona" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"Confianza" numeric(12,4) NULL
	,"CoincidenciaTipo" varchar(100) NULL
	,"BuscadoPor" varchar(500) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaPerfilPersona" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaPerfilPersona_IdConsulta" FOREIGN KEY ("IdConsulta") REFERENCES scr."T_Consulta" ("Id")
	,CONSTRAINT "FK_T_ConsultaPerfilPersona_IdPerfilPersona" FOREIGN KEY ("IdPerfilPersona") REFERENCES scr."T_PerfilPersona" ("Id")
	,CONSTRAINT "UQ_T_ConsultaPerfilPersona_IdConsulta_IdPerfilPersona" UNIQUE ("IdConsulta", "IdPerfilPersona")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaPerfilEmpresa"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsulta" integer NOT NULL
	,"IdPerfilEmpresa" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"Confianza" numeric(12,4) NULL
	,"CoincidenciaTipo" varchar(100) NULL
	,"BuscadoPor" varchar(500) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaPerfilEmpresa" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaPerfilEmpresa_IdConsulta" FOREIGN KEY ("IdConsulta") REFERENCES scr."T_Consulta" ("Id")
	,CONSTRAINT "FK_T_ConsultaPerfilEmpresa_IdPerfilEmpresa" FOREIGN KEY ("IdPerfilEmpresa") REFERENCES scr."T_PerfilEmpresa" ("Id")
	,CONSTRAINT "UQ_T_ConsultaPerfilEmpresa_IdConsulta_IdPerfilEmpresa" UNIQUE ("IdConsulta", "IdPerfilEmpresa")
);

/** ==================== Indices ==================== */

CREATE INDEX IF NOT EXISTS "INC_T_PerfilEmpresa_IdIndustria" ON scr."T_PerfilEmpresa" ("IdIndustria");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilEmpresa_IdPais" ON scr."T_PerfilEmpresa" ("IdPais");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilEmpresa_IdEmpresa" ON scr."T_PerfilEmpresa" ("IdEmpresa");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilEmpresa_Dominio" ON scr."T_PerfilEmpresa" ("Dominio");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilEmpresaEspecialidad_IdEspecialidad" ON scr."T_PerfilEmpresaEspecialidad" ("IdEspecialidad");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilEmpresaUbicacion_IdPais" ON scr."T_PerfilEmpresaUbicacion" ("IdPais");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilPersona_IdPais" ON scr."T_PerfilPersona" ("IdPais");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilPersona_NombreCompleto" ON scr."T_PerfilPersona" ("NombreCompleto");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilPersonaExperiencia_IdPerfilEmpresa" ON scr."T_PerfilPersonaExperiencia" ("IdPerfilEmpresa");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilPersonaExperiencia_EmpresaIdExterno" ON scr."T_PerfilPersonaExperiencia" ("EmpresaIdExterno");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilPersonaHabilidad_IdHabilidad" ON scr."T_PerfilPersonaHabilidad" ("IdHabilidad");
CREATE INDEX IF NOT EXISTS "INC_T_PerfilPersonaIdioma_IdIdioma" ON scr."T_PerfilPersonaIdioma" ("IdIdioma");
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaPerfilPersona_IdPerfilPersona" ON scr."T_ConsultaPerfilPersona" ("IdPerfilPersona");
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaPerfilEmpresa_IdPerfilEmpresa" ON scr."T_ConsultaPerfilEmpresa" ("IdPerfilEmpresa");

/** ==================== Documentacion (COMMENT ON) ==================== */

COMMENT ON TABLE scr."T_Habilidad" IS 'Catalogo de habilidades profesionales que aparecen en los perfiles de personas.';
COMMENT ON COLUMN scr."T_Habilidad"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Habilidad"."Nombre" IS 'Nombre de la habilidad tal como lo informa el proveedor.';
COMMENT ON COLUMN scr."T_Habilidad"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Habilidad"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Habilidad"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Habilidad"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Habilidad"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Habilidad"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Idioma" IS 'Catalogo de idiomas que aparecen en los perfiles de personas.';
COMMENT ON COLUMN scr."T_Idioma"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Idioma"."Nombre" IS 'Nombre del idioma tal como lo informa el proveedor.';
COMMENT ON COLUMN scr."T_Idioma"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Idioma"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Idioma"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Idioma"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Idioma"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Idioma"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Especialidad" IS 'Catalogo de especialidades (areas de enfoque) que declaran las empresas en su perfil.';
COMMENT ON COLUMN scr."T_Especialidad"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Especialidad"."Nombre" IS 'Nombre de la especialidad tal como lo informa el proveedor.';
COMMENT ON COLUMN scr."T_Especialidad"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Especialidad"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Especialidad"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Especialidad"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Especialidad"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Especialidad"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilEmpresa" IS 'Perfil de una empresa obtenido de EnrichLayer o Crustdata. Es independiente de T_Empresa (TheirStack) y se enlaza con ella por dominio cuando existe.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."IdProveedor" IS 'Proveedor que entrego el perfil. Es clave foranea de T_Proveedor.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."IdExterno" IS 'Identificador de la empresa en el proveedor (universal_name_id en EnrichLayer, crustdata_company_id en Crustdata).';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Nombre" IS 'Nombre de la empresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Dominio" IS 'Dominio web principal de la empresa, en minusculas y sin www.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."SitioWeb" IS 'Sitio web de la empresa tal como lo informa el proveedor.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Descripcion" IS 'Descripcion de la empresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Lema" IS 'Lema o eslogan de la empresa (tagline).';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."IdIndustria" IS 'Industria de la empresa. Es clave foranea de T_Industria.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."IdPais" IS 'Pais de la sede. Es clave foranea de T_Pais; nulo si el pais informado no se pudo resolver.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."PaisTexto" IS 'Pais de la sede tal como lo informa el proveedor (codigo o nombre); se conserva aunque IdPais no se resuelva.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Ciudad" IS 'Ciudad de la sede.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Region" IS 'Region o estado de la sede.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."CodigoPostal" IS 'Codigo postal de la sede.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Direccion" IS 'Direccion de la sede.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."EmpleadoMinimo" IS 'Limite inferior del rango de empleados.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."EmpleadoMaximo" IS 'Limite superior del rango de empleados; nulo si el rango es abierto (por ejemplo 10001+).';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."EmpleadoCantidad" IS 'Cantidad de empleados informada (company_size_on_linkedin en EnrichLayer, headcount.total en Crustdata).';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."SeguidorCantidad" IS 'Cantidad de seguidores de la empresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."FundacionAnio" IS 'Anio de fundacion.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."EmpresaTipo" IS 'Tipo de empresa tal como lo informa el proveedor (por ejemplo PUBLIC_COMPANY o Privately Held).';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."UrlPerfil" IS 'Url del perfil de la empresa en la red profesional.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."LogoUrl" IS 'Url del logo de la empresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."FinanciamientoTotalUsd" IS 'Financiamiento total recibido en dolares, cuando el proveedor lo informa.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."IngresoEstimadoMinimoUsd" IS 'Limite inferior del ingreso anual estimado en dolares (Crustdata).';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."IngresoEstimadoMaximoUsd" IS 'Limite superior del ingreso anual estimado en dolares (Crustdata).';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."FechaActualizacionFuente" IS 'Fecha en que el proveedor actualizo el perfil por ultima vez.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."IdEmpresa" IS 'Empresa de TheirStack con el mismo dominio, si existe. Es clave foranea de T_Empresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresa"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilEmpresaEspecialidad" IS 'Especialidades declaradas por cada perfil de empresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."IdPerfilEmpresa" IS 'Perfil de empresa. Es clave foranea de T_PerfilEmpresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."IdEspecialidad" IS 'Especialidad. Es clave foranea de T_Especialidad.';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaEspecialidad"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilEmpresaUbicacion" IS 'Ubicaciones (oficinas y sede) de cada perfil de empresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."IdPerfilEmpresa" IS 'Perfil de empresa. Es clave foranea de T_PerfilEmpresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."Posicion" IS 'Orden de la ubicacion dentro del perfil.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."Direccion" IS 'Direccion de la ubicacion.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."Ciudad" IS 'Ciudad de la ubicacion.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."Region" IS 'Region o estado de la ubicacion.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."IdPais" IS 'Pais de la ubicacion. Es clave foranea de T_Pais; nulo si no se pudo resolver.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."PaisTexto" IS 'Pais tal como lo informa el proveedor (codigo o nombre).';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."CodigoPostal" IS 'Codigo postal de la ubicacion.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."EsSede" IS 'Indica si la ubicacion es la sede principal.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaUbicacion"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilEmpresaFinanciamiento" IS 'Rondas de financiamiento de cada perfil de empresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."IdPerfilEmpresa" IS 'Perfil de empresa. Es clave foranea de T_PerfilEmpresa.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."Posicion" IS 'Orden de la ronda dentro del perfil.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."Ronda" IS 'Tipo de ronda tal como lo informa el proveedor (seed, series_a, venture, etc.).';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."Fecha" IS 'Fecha en que se anuncio la ronda.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."MontoUsd" IS 'Monto levantado en dolares.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."MontoTexto" IS 'Monto tal como lo informo el proveedor, en texto.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."InversionistaCantidad" IS 'Cantidad de inversionistas de la ronda.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."InversionistaTexto" IS 'Nombres de los inversionistas de la ronda, separados por coma.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilEmpresaFinanciamiento"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilPersona" IS 'Perfil profesional de una persona obtenido de EnrichLayer o Crustdata. No guarda correos ni telefonos personales.';
COMMENT ON COLUMN scr."T_PerfilPersona"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilPersona"."IdProveedor" IS 'Proveedor que entrego el perfil. Es clave foranea de T_Proveedor.';
COMMENT ON COLUMN scr."T_PerfilPersona"."IdExterno" IS 'Identificador de la persona en el proveedor (public_identifier en EnrichLayer, crustdata_person_id en Crustdata).';
COMMENT ON COLUMN scr."T_PerfilPersona"."NombreCompleto" IS 'Nombre completo de la persona.';
COMMENT ON COLUMN scr."T_PerfilPersona"."Nombre" IS 'Nombres de la persona.';
COMMENT ON COLUMN scr."T_PerfilPersona"."Apellido" IS 'Apellidos de la persona.';
COMMENT ON COLUMN scr."T_PerfilPersona"."Titular" IS 'Titular del perfil (headline).';
COMMENT ON COLUMN scr."T_PerfilPersona"."Resumen" IS 'Resumen o presentacion del perfil.';
COMMENT ON COLUMN scr."T_PerfilPersona"."Ocupacion" IS 'Ocupacion o cargo actual.';
COMMENT ON COLUMN scr."T_PerfilPersona"."IdPais" IS 'Pais de residencia. Es clave foranea de T_Pais; nulo si el pais informado no se pudo resolver.';
COMMENT ON COLUMN scr."T_PerfilPersona"."PaisTexto" IS 'Pais tal como lo informa el proveedor (nombre o codigo); se conserva aunque IdPais no se resuelva.';
COMMENT ON COLUMN scr."T_PerfilPersona"."Ciudad" IS 'Ciudad de residencia.';
COMMENT ON COLUMN scr."T_PerfilPersona"."Region" IS 'Region o estado de residencia.';
COMMENT ON COLUMN scr."T_PerfilPersona"."UbicacionTexto" IS 'Ubicacion tal como la muestra el perfil (por ejemplo San Francisco Bay Area).';
COMMENT ON COLUMN scr."T_PerfilPersona"."UrlPerfil" IS 'Url del perfil en la red profesional.';
COMMENT ON COLUMN scr."T_PerfilPersona"."FotoUrl" IS 'Url de la foto de perfil.';
COMMENT ON COLUMN scr."T_PerfilPersona"."SeguidorCantidad" IS 'Cantidad de seguidores del perfil.';
COMMENT ON COLUMN scr."T_PerfilPersona"."ConexionCantidad" IS 'Cantidad de conexiones del perfil.';
COMMENT ON COLUMN scr."T_PerfilPersona"."ExperienciaAnio" IS 'Anios de experiencia laboral total que calcula el proveedor (Crustdata).';
COMMENT ON COLUMN scr."T_PerfilPersona"."FechaActualizacionFuente" IS 'Fecha en que el proveedor actualizo el perfil por ultima vez.';
COMMENT ON COLUMN scr."T_PerfilPersona"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilPersona"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersona"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersona"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersona"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersona"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilPersonaExperiencia" IS 'Experiencia laboral de cada perfil de persona.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."IdPerfilPersona" IS 'Perfil de persona. Es clave foranea de T_PerfilPersona.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."Posicion" IS 'Orden de la experiencia dentro del perfil.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."EmpresaNombre" IS 'Nombre de la empresa tal como aparece en el perfil.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."EmpresaUrlPerfil" IS 'Url del perfil de la empresa en la red profesional.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."EmpresaIdExterno" IS 'Identificador de la empresa en el proveedor, cuando se puede deducir (slug de la url o crustdata_company_id).';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."IdPerfilEmpresa" IS 'Perfil de empresa si ya se consulto. Es clave foranea de T_PerfilEmpresa.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."Cargo" IS 'Cargo desempenado.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."Descripcion" IS 'Descripcion de las funciones.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."Ubicacion" IS 'Ubicacion del puesto.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."FechaInicio" IS 'Fecha de inicio; si la fuente solo informa mes o anio se completa con el primer dia.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."FechaFin" IS 'Fecha de fin; nula mientras la experiencia siga vigente.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."EsActual" IS 'Indica si la experiencia esta vigente (sin fecha de fin o en la lista de empleos actuales).';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaExperiencia"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilPersonaEducacion" IS 'Formacion academica de cada perfil de persona.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."IdPerfilPersona" IS 'Perfil de persona. Es clave foranea de T_PerfilPersona.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."Posicion" IS 'Orden de la formacion dentro del perfil.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."InstitucionNombre" IS 'Nombre de la institucion educativa.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."InstitucionUrlPerfil" IS 'Url del perfil de la institucion en la red profesional.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."Titulo" IS 'Titulo o grado obtenido.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."CampoEstudio" IS 'Campo o carrera de estudio.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."FechaInicio" IS 'Fecha de inicio; si la fuente solo informa el anio se guarda el 1 de enero.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."FechaFin" IS 'Fecha de fin; si la fuente solo informa el anio se guarda el 1 de enero.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaEducacion"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilPersonaHabilidad" IS 'Habilidades de cada perfil de persona.';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."IdPerfilPersona" IS 'Perfil de persona. Es clave foranea de T_PerfilPersona.';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."IdHabilidad" IS 'Habilidad. Es clave foranea de T_Habilidad.';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaHabilidad"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilPersonaIdioma" IS 'Idiomas de cada perfil de persona.';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."IdPerfilPersona" IS 'Perfil de persona. Es clave foranea de T_PerfilPersona.';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."IdIdioma" IS 'Idioma. Es clave foranea de T_Idioma.';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."NivelDominio" IS 'Nivel de dominio tal como lo informa el proveedor (por ejemplo NATIVE_OR_BILINGUAL).';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaIdioma"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PerfilPersonaCertificacion" IS 'Certificaciones de cada perfil de persona.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."IdPerfilPersona" IS 'Perfil de persona. Es clave foranea de T_PerfilPersona.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."Posicion" IS 'Orden de la certificacion dentro del perfil.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."Nombre" IS 'Nombre de la certificacion.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."Entidad" IS 'Entidad que emitio la certificacion.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."CodigoCredencial" IS 'Numero de licencia o identificador de la credencial.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."FechaInicio" IS 'Fecha de emision.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."FechaFin" IS 'Fecha de vencimiento.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."Url" IS 'Url de verificacion de la credencial.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PerfilPersonaCertificacion"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaPerfilPersona" IS 'Perfiles de persona devueltos por cada consulta, con la confianza de la coincidencia que informa el proveedor.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."IdConsulta" IS 'Consulta. Es clave foranea de T_Consulta.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."IdPerfilPersona" IS 'Perfil de persona. Es clave foranea de T_PerfilPersona.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."Posicion" IS 'Posicion del perfil dentro de la respuesta.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."Confianza" IS 'Puntaje de confianza de la coincidencia (confidence_score de Crustdata).';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."CoincidenciaTipo" IS 'Tipo de dato con el que se busco (match_type de Crustdata).';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."BuscadoPor" IS 'Valor por el que se busco la coincidencia (matched_on de Crustdata).';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaPerfilPersona"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaPerfilEmpresa" IS 'Perfiles de empresa devueltos por cada consulta, con la confianza de la coincidencia que informa el proveedor.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."IdConsulta" IS 'Consulta. Es clave foranea de T_Consulta.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."IdPerfilEmpresa" IS 'Perfil de empresa. Es clave foranea de T_PerfilEmpresa.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."Posicion" IS 'Posicion del perfil dentro de la respuesta.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."Confianza" IS 'Puntaje de confianza de la coincidencia (confidence_score de Crustdata).';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."CoincidenciaTipo" IS 'Tipo de dato con el que se busco (match_type de Crustdata).';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."BuscadoPor" IS 'Valor por el que se busco la coincidencia (matched_on de Crustdata).';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaPerfilEmpresa"."IdMigracion" IS 'Id de la tabla original al migrar.';

/** ==================== Perfiles de personas y empresas (EnrichLayer y Crustdata) ==================== */
/** Funciones auxiliares y de normalizacion del modulo de perfiles. Nunca se normalizan correos ni telefonos personales. */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Convierte un valor JSON de fecha a DATE. Acepta objeto {day, month, year} (EnrichLayer;
--              mes y dia faltantes se completan con 1), cadena ISO (2017-01-01T00:00:00+00:00, 2017-01, 2017)
--              y numero de anio (Crustdata start_year). Devuelve NULL si el valor no es una fecha valida.
-- Parametros entrada:
--     p_ValorJson JSONB - Valor JSON con la fecha
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_FechaDesdeJson"(
	p_ValorJson JSONB
)
RETURNS DATE
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_Texto TEXT;
BEGIN
	CASE JSONB_TYPEOF(p_ValorJson)
		WHEN 'object' THEN
			IF NULLIF(p_ValorJson->>'year', '') IS NULL THEN
				RETURN NULL;
			END IF;
			RETURN MAKE_DATE(
				(p_ValorJson->>'year')::INTEGER
				,COALESCE((p_ValorJson->>'month')::INTEGER, 1)
				,COALESCE((p_ValorJson->>'day')::INTEGER, 1)
			);
		WHEN 'number' THEN
			RETURN MAKE_DATE((p_ValorJson #>> '{}')::NUMERIC::INTEGER, 1, 1);
		WHEN 'string' THEN
			v_Texto := BTRIM(p_ValorJson #>> '{}');
			IF v_Texto ~ '^\d{4}-\d{2}-\d{2}' THEN
				RETURN SUBSTRING(v_Texto FROM '^\d{4}-\d{2}-\d{2}')::DATE;
			ELSIF v_Texto ~ '^\d{4}-\d{2}$' THEN
				RETURN (v_Texto || '-01')::DATE;
			ELSIF v_Texto ~ '^\d{4}$' THEN
				RETURN MAKE_DATE(v_Texto::INTEGER, 1, 1);
			END IF;
			RETURN NULL;
		ELSE
			RETURN NULL;
	END CASE;
	RETURN NULL;
EXCEPTION WHEN OTHERS THEN
	RETURN NULL;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Extrae el dominio de una url o de un texto como serverobotics.com: minusculas y sin www.
--              Devuelve NULL si no hay un dominio reconocible.
-- Parametros entrada:
--     p_Url TEXT - Url o dominio
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_DominioDesdeUrl"(
	p_Url TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_Host TEXT;
BEGIN
	IF NULLIF(BTRIM(p_Url), '') IS NULL THEN
		RETURN NULL;
	END IF;

	v_Host := LOWER(COALESCE(
		SUBSTRING(BTRIM(p_Url) FROM '^[A-Za-z][A-Za-z0-9+.-]*://([^/:?#]+)')
		,SUBSTRING(BTRIM(p_Url) FROM '^([^/:?#[:space:]]+[.][^/:?#[:space:]]+)')
	));

	RETURN NULLIF(REGEXP_REPLACE(v_Host, '^www\.', ''), '');
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Devuelve el Id de un pais a partir de un texto del proveedor. Si el texto es un codigo ISO2
--              lo asegura en T_Pais; si es un nombre, lo busca en T_Pais sin distinguir mayusculas.
--              Devuelve NULL cuando el nombre no esta catalogado (el texto original se conserva en PaisTexto).
-- Parametros entrada:
--     p_Texto TEXT - Codigo ISO2 o nombre del pais
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PaisObtenerId"(
	p_Texto TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdPais INTEGER;
	v_Longitud_CodigoIso2 CONSTANT INTEGER := 2;
BEGIN
	IF NULLIF(BTRIM(p_Texto), '') IS NULL THEN
		RETURN NULL;
	END IF;

	IF LENGTH(BTRIM(p_Texto)) = v_Longitud_CodigoIso2 THEN
		RETURN scr."F_PaisAsegurar"(p_Texto, NULL, p_Usuario);
	END IF;

	SELECT P."Id" INTO v_IdPais
	FROM scr."T_Pais" P
	WHERE LOWER(P."Nombre") = LOWER(BTRIM(p_Texto))
		AND P."Estado" = TRUE
	LIMIT 1;

	RETURN v_IdPais;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Asegura una habilidad profesional por su nombre y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_HabilidadAsegurar"(
	p_Nombre TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdHabilidad INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Nombre), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_Habilidad" AS H (
		"Nombre"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Nombre)
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Nombre") DO UPDATE SET
		"FechaModificacion" = NOW()
	RETURNING H."Id" INTO v_IdHabilidad;

	RETURN v_IdHabilidad;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Asegura un idioma por su nombre y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_IdiomaAsegurar"(
	p_Nombre TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdIdioma INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Nombre), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_Idioma" AS I (
		"Nombre"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Nombre)
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Nombre") DO UPDATE SET
		"FechaModificacion" = NOW()
	RETURNING I."Id" INTO v_IdIdioma;

	RETURN v_IdIdioma;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Asegura una especialidad de empresa por su nombre y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_EspecialidadAsegurar"(
	p_Nombre TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdEspecialidad INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Nombre), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_Especialidad" AS E (
		"Nombre"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Nombre)
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Nombre") DO UPDATE SET
		"FechaModificacion" = NOW()
	RETURNING E."Id" INTO v_IdEspecialidad;

	RETURN v_IdEspecialidad;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Busca el perfil de empresa ya guardado de un proveedor, por su identificador externo o por
--              la url de su perfil. Devuelve NULL si todavia no se consulto esa empresa.
-- Parametros entrada:
--     p_IdProveedor INTEGER - Proveedor
--     p_IdExterno TEXT - Identificador de la empresa en el proveedor (opcional)
--     p_UrlPerfil TEXT - Url del perfil de la empresa (opcional)
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PerfilEmpresaObtenerId"(
	p_IdProveedor INTEGER
	,p_IdExterno TEXT
	,p_UrlPerfil TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdPerfilEmpresa INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_IdExterno), '') IS NULL AND NULLIF(BTRIM(p_UrlPerfil), '') IS NULL THEN
		RETURN NULL;
	END IF;

	SELECT PE."Id" INTO v_IdPerfilEmpresa
	FROM scr."T_PerfilEmpresa" PE
	WHERE PE."IdProveedor" = p_IdProveedor
		AND PE."Estado" = TRUE
		AND (
			PE."IdExterno" = NULLIF(BTRIM(p_IdExterno), '')
			OR LOWER(RTRIM(PE."UrlPerfil", '/')) = LOWER(RTRIM(NULLIF(BTRIM(p_UrlPerfil), ''), '/'))
		)
	LIMIT 1;

	RETURN v_IdPerfilEmpresa;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Asegura el perfil de una empresa de EnrichLayer o Crustdata y sus listas (especialidades,
--              ubicaciones y rondas de financiamiento). Devuelve el Id de T_PerfilEmpresa.
--              El mapeo depende del proveedor: EnrichLayer entrega el objeto del perfil (con la url opcional
--              en la clave url cuando viene de resolve); Crustdata entrega el objeto company_data.
--              Los valores nulos nunca pisan datos guardados; cada lista se reemplaza solo si viene en el
--              JSON. Enlaza el perfil con T_Empresa por dominio y completa el enlace de las experiencias de
--              personas que ya referenciaban a esta empresa.
-- Parametros entrada:
--     p_CodigoProveedor TEXT - enrichlayer o crustdata
--     p_PerfilJson JSONB - Perfil de la empresa segun el formato del proveedor
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PerfilEmpresaAsegurar"(
	p_CodigoProveedor TEXT
	,p_PerfilJson JSONB
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_CodigoProveedor_EnrichLayer CONSTANT TEXT := 'enrichlayer';
	v_CodigoProveedor_Crustdata CONSTANT TEXT := 'crustdata';
	v_UrlBasePerfil_EnrichLayer CONSTANT TEXT := 'https://www.linkedin.com/company/';
	v_IdProveedor INTEGER;
	v_IdPerfilEmpresa INTEGER;
	v_IdExterno TEXT;
	v_Nombre TEXT;
	v_Dominio TEXT;
	v_SitioWeb TEXT;
	v_Descripcion TEXT;
	v_Lema TEXT;
	v_IdIndustria INTEGER;
	v_IdPais INTEGER;
	v_PaisTexto TEXT;
	v_Ciudad TEXT;
	v_Region TEXT;
	v_CodigoPostal TEXT;
	v_Direccion TEXT;
	v_Rango TEXT;
	v_EmpleadoMinimo INTEGER;
	v_EmpleadoMaximo INTEGER;
	v_EmpleadoCantidad INTEGER;
	v_SeguidorCantidad INTEGER;
	v_FundacionAnio INTEGER;
	v_EmpresaTipo TEXT;
	v_UrlPerfil TEXT;
	v_LogoUrl TEXT;
	v_FinanciamientoTotalUsd NUMERIC;
	v_IngresoMinimoUsd NUMERIC;
	v_IngresoMaximoUsd NUMERIC;
	v_FechaActualizacionFuente TIMESTAMPTZ;
	v_IdEmpresa INTEGER;
	v_Basica JSONB;
	v_Ubicacion JSONB;
	v_Especialidades JSONB;
	v_Cantidad INTEGER;
	v_Elemento TEXT;
	v_IdRelacionado INTEGER;
BEGIN
	IF p_PerfilJson IS NULL OR JSONB_TYPEOF(p_PerfilJson) <> 'object' THEN
		RETURN NULL;
	END IF;

	SELECT PV."Id" INTO v_IdProveedor
	FROM scr."T_Proveedor" PV
	WHERE PV."Codigo" = p_CodigoProveedor
		AND PV."Estado" = TRUE;
	IF v_IdProveedor IS NULL THEN
		RAISE EXCEPTION 'Proveedor no reconocido: %', p_CodigoProveedor;
	END IF;

	IF p_CodigoProveedor = v_CodigoProveedor_EnrichLayer THEN
		/** ---------- EnrichLayer: objeto LinkedinCompany ---------- */
		v_UrlPerfil := NULLIF(BTRIM(p_PerfilJson->>'url'), '');
		v_IdExterno := COALESCE(
			NULLIF(BTRIM(p_PerfilJson->>'universal_name_id'), '')
			,SUBSTRING(v_UrlPerfil FROM '/company/([^/?#]+)')
			,NULLIF(BTRIM(p_PerfilJson->>'linkedin_internal_id'), '')
		);
		IF v_IdExterno IS NULL THEN
			RETURN NULL;
		END IF;
		IF v_UrlPerfil IS NULL AND NULLIF(BTRIM(p_PerfilJson->>'universal_name_id'), '') IS NOT NULL THEN
			v_UrlPerfil := v_UrlBasePerfil_EnrichLayer || BTRIM(p_PerfilJson->>'universal_name_id');
		END IF;

		v_Nombre := COALESCE(NULLIF(BTRIM(p_PerfilJson->>'name'), ''), v_IdExterno);
		v_SitioWeb := NULLIF(BTRIM(p_PerfilJson->>'website'), '');
		v_Dominio := scr."F_DominioDesdeUrl"(v_SitioWeb);
		v_Descripcion := NULLIF(p_PerfilJson->>'description', '');
		v_Lema := NULLIF(BTRIM(p_PerfilJson->>'tagline'), '');
		v_IdIndustria := scr."F_IndustriaAsegurar"(p_PerfilJson->>'industry', NULL, p_Usuario);
		v_Ubicacion := CASE WHEN JSONB_TYPEOF(p_PerfilJson->'hq') = 'object' THEN p_PerfilJson->'hq' END;
		v_PaisTexto := NULLIF(BTRIM(v_Ubicacion->>'country'), '');
		v_IdPais := scr."F_PaisObtenerId"(v_PaisTexto, p_Usuario);
		v_Ciudad := NULLIF(BTRIM(v_Ubicacion->>'city'), '');
		v_Region := NULLIF(BTRIM(v_Ubicacion->>'state'), '');
		v_CodigoPostal := NULLIF(BTRIM(v_Ubicacion->>'postal_code'), '');
		v_Direccion := NULLIF(BTRIM(v_Ubicacion->>'line_1'), '');
		v_EmpleadoMinimo := (p_PerfilJson->'company_size'->>0)::INTEGER;
		v_EmpleadoMaximo := (p_PerfilJson->'company_size'->>1)::INTEGER;
		v_EmpleadoCantidad := (p_PerfilJson->>'company_size_on_linkedin')::INTEGER;
		v_SeguidorCantidad := (p_PerfilJson->>'follower_count')::INTEGER;
		v_FundacionAnio := (p_PerfilJson->>'founded_year')::INTEGER;
		v_EmpresaTipo := NULLIF(BTRIM(p_PerfilJson->>'company_type'), '');
		v_LogoUrl := NULLIF(p_PerfilJson->>'profile_pic_url', '');
		v_FechaActualizacionFuente := COALESCE(p_PerfilJson#>>'{meta,last_updated}', p_PerfilJson->>'last_updated')::TIMESTAMPTZ;
		v_Especialidades := p_PerfilJson->'specialities';
	ELSIF p_CodigoProveedor = v_CodigoProveedor_Crustdata THEN
		/** ---------- Crustdata: objeto company_data ---------- */
		v_Basica := CASE WHEN JSONB_TYPEOF(p_PerfilJson->'basic_info') = 'object' THEN p_PerfilJson->'basic_info' ELSE '{}'::JSONB END;
		v_IdExterno := COALESCE(
			NULLIF(BTRIM(p_PerfilJson->>'crustdata_company_id'), '')
			,NULLIF(BTRIM(v_Basica->>'crustdata_company_id'), '')
		);
		IF v_IdExterno IS NULL THEN
			RETURN NULL;
		END IF;

		v_Nombre := COALESCE(NULLIF(BTRIM(v_Basica->>'name'), ''), NULLIF(BTRIM(v_Basica->>'profile_name'), ''), v_IdExterno);
		v_SitioWeb := NULLIF(BTRIM(v_Basica->>'website'), '');
		v_Dominio := COALESCE(LOWER(NULLIF(BTRIM(v_Basica->>'primary_domain'), '')), scr."F_DominioDesdeUrl"(v_SitioWeb));
		v_Descripcion := NULLIF(v_Basica->>'description', '');
		v_UrlPerfil := NULLIF(BTRIM(v_Basica->>'professional_network_url'), '');
		v_LogoUrl := NULLIF(v_Basica->>'logo_permalink', '');
		v_FundacionAnio := (v_Basica->>'year_founded')::INTEGER;
		v_EmpresaTipo := NULLIF(BTRIM(v_Basica->>'company_type'), '');
		v_Rango := NULLIF(BTRIM(v_Basica->>'employee_count_range'), '');
		v_EmpleadoMinimo := SUBSTRING(v_Rango FROM '^(\d+)')::INTEGER;
		v_EmpleadoMaximo := SUBSTRING(v_Rango FROM '-(\d+)$')::INTEGER;
		v_EmpleadoCantidad := (p_PerfilJson#>>'{headcount,total}')::INTEGER;
		v_SeguidorCantidad := (p_PerfilJson#>>'{followers,count}')::INTEGER;
		v_IdIndustria := scr."F_IndustriaAsegurar"(p_PerfilJson#>>'{taxonomy,professional_network_industry}', NULL, p_Usuario);
		v_Ubicacion := CASE WHEN JSONB_TYPEOF(p_PerfilJson->'locations') = 'object' THEN p_PerfilJson->'locations' END;
		v_PaisTexto := NULLIF(BTRIM(v_Ubicacion->>'country'), '');
		v_IdPais := scr."F_PaisObtenerId"(v_PaisTexto, p_Usuario);
		v_Ciudad := NULLIF(BTRIM(v_Ubicacion->>'city'), '');
		v_Region := NULLIF(BTRIM(v_Ubicacion->>'state'), '');
		v_Direccion := NULLIF(BTRIM(v_Ubicacion->>'street_address'), '');
		v_FinanciamientoTotalUsd := (p_PerfilJson#>>'{funding,total_investment_usd}')::NUMERIC;
		v_IngresoMinimoUsd := (p_PerfilJson#>>'{revenue,estimated,lower_bound_usd}')::NUMERIC;
		v_IngresoMaximoUsd := (p_PerfilJson#>>'{revenue,estimated,upper_bound_usd}')::NUMERIC;
		v_FechaActualizacionFuente := (p_PerfilJson#>>'{metadata,updated_at}')::TIMESTAMPTZ;
		v_Especialidades := p_PerfilJson#>'{taxonomy,professional_network_specialities}';
	ELSE
		RAISE EXCEPTION 'El proveedor % no entrega perfiles de empresa', p_CodigoProveedor;
	END IF;

	IF v_Dominio IS NOT NULL THEN
		SELECT E."Id" INTO v_IdEmpresa
		FROM scr."T_Empresa" E
		WHERE LOWER(E."Dominio") = v_Dominio
			AND E."Estado" = TRUE
		LIMIT 1;
	END IF;

	INSERT INTO scr."T_PerfilEmpresa" AS PE (
		"IdProveedor"
		,"IdExterno"
		,"Nombre"
		,"Dominio"
		,"SitioWeb"
		,"Descripcion"
		,"Lema"
		,"IdIndustria"
		,"IdPais"
		,"PaisTexto"
		,"Ciudad"
		,"Region"
		,"CodigoPostal"
		,"Direccion"
		,"EmpleadoMinimo"
		,"EmpleadoMaximo"
		,"EmpleadoCantidad"
		,"SeguidorCantidad"
		,"FundacionAnio"
		,"EmpresaTipo"
		,"UrlPerfil"
		,"LogoUrl"
		,"FinanciamientoTotalUsd"
		,"IngresoEstimadoMinimoUsd"
		,"IngresoEstimadoMaximoUsd"
		,"FechaActualizacionFuente"
		,"IdEmpresa"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		v_IdProveedor
		,v_IdExterno
		,v_Nombre
		,v_Dominio
		,v_SitioWeb
		,v_Descripcion
		,v_Lema
		,v_IdIndustria
		,v_IdPais
		,v_PaisTexto
		,v_Ciudad
		,v_Region
		,v_CodigoPostal
		,v_Direccion
		,v_EmpleadoMinimo
		,v_EmpleadoMaximo
		,v_EmpleadoCantidad
		,v_SeguidorCantidad
		,v_FundacionAnio
		,v_EmpresaTipo
		,v_UrlPerfil
		,v_LogoUrl
		,v_FinanciamientoTotalUsd
		,v_IngresoMinimoUsd
		,v_IngresoMaximoUsd
		,v_FechaActualizacionFuente
		,v_IdEmpresa
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("IdProveedor", "IdExterno") DO UPDATE SET
		"Nombre" = COALESCE(EXCLUDED."Nombre", PE."Nombre")
		,"Dominio" = COALESCE(EXCLUDED."Dominio", PE."Dominio")
		,"SitioWeb" = COALESCE(EXCLUDED."SitioWeb", PE."SitioWeb")
		,"Descripcion" = COALESCE(EXCLUDED."Descripcion", PE."Descripcion")
		,"Lema" = COALESCE(EXCLUDED."Lema", PE."Lema")
		,"IdIndustria" = COALESCE(EXCLUDED."IdIndustria", PE."IdIndustria")
		,"IdPais" = COALESCE(EXCLUDED."IdPais", PE."IdPais")
		,"PaisTexto" = COALESCE(EXCLUDED."PaisTexto", PE."PaisTexto")
		,"Ciudad" = COALESCE(EXCLUDED."Ciudad", PE."Ciudad")
		,"Region" = COALESCE(EXCLUDED."Region", PE."Region")
		,"CodigoPostal" = COALESCE(EXCLUDED."CodigoPostal", PE."CodigoPostal")
		,"Direccion" = COALESCE(EXCLUDED."Direccion", PE."Direccion")
		,"EmpleadoMinimo" = COALESCE(EXCLUDED."EmpleadoMinimo", PE."EmpleadoMinimo")
		,"EmpleadoMaximo" = COALESCE(EXCLUDED."EmpleadoMaximo", PE."EmpleadoMaximo")
		,"EmpleadoCantidad" = COALESCE(EXCLUDED."EmpleadoCantidad", PE."EmpleadoCantidad")
		,"SeguidorCantidad" = COALESCE(EXCLUDED."SeguidorCantidad", PE."SeguidorCantidad")
		,"FundacionAnio" = COALESCE(EXCLUDED."FundacionAnio", PE."FundacionAnio")
		,"EmpresaTipo" = COALESCE(EXCLUDED."EmpresaTipo", PE."EmpresaTipo")
		,"UrlPerfil" = COALESCE(EXCLUDED."UrlPerfil", PE."UrlPerfil")
		,"LogoUrl" = COALESCE(EXCLUDED."LogoUrl", PE."LogoUrl")
		,"FinanciamientoTotalUsd" = COALESCE(EXCLUDED."FinanciamientoTotalUsd", PE."FinanciamientoTotalUsd")
		,"IngresoEstimadoMinimoUsd" = COALESCE(EXCLUDED."IngresoEstimadoMinimoUsd", PE."IngresoEstimadoMinimoUsd")
		,"IngresoEstimadoMaximoUsd" = COALESCE(EXCLUDED."IngresoEstimadoMaximoUsd", PE."IngresoEstimadoMaximoUsd")
		,"FechaActualizacionFuente" = COALESCE(EXCLUDED."FechaActualizacionFuente", PE."FechaActualizacionFuente")
		,"IdEmpresa" = COALESCE(EXCLUDED."IdEmpresa", PE."IdEmpresa")
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING PE."Id" INTO v_IdPerfilEmpresa;

	/** Especialidades */
	IF JSONB_TYPEOF(v_Especialidades) = 'array' THEN
		DELETE FROM scr."T_PerfilEmpresaEspecialidad" PEE WHERE PEE."IdPerfilEmpresa" = v_IdPerfilEmpresa;
		FOR v_Elemento IN
			SELECT DISTINCT BTRIM(EL.Valor #>> '{}')
			FROM JSONB_ARRAY_ELEMENTS(v_Especialidades) AS EL(Valor)
			WHERE JSONB_TYPEOF(EL.Valor) = 'string'
				AND NULLIF(BTRIM(EL.Valor #>> '{}'), '') IS NOT NULL
		LOOP
			v_IdRelacionado := scr."F_EspecialidadAsegurar"(v_Elemento, p_Usuario);
			INSERT INTO scr."T_PerfilEmpresaEspecialidad" ("IdPerfilEmpresa", "IdEspecialidad", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (v_IdPerfilEmpresa, v_IdRelacionado, p_Usuario, p_Usuario)
			ON CONFLICT ("IdPerfilEmpresa", "IdEspecialidad") DO NOTHING;
		END LOOP;
	END IF;

	IF p_CodigoProveedor = v_CodigoProveedor_EnrichLayer THEN
		/** Ubicaciones: locations[] (la sede viene marcada con is_hq) */
		IF JSONB_TYPEOF(p_PerfilJson->'locations') = 'array' THEN
			DELETE FROM scr."T_PerfilEmpresaUbicacion" PEU WHERE PEU."IdPerfilEmpresa" = v_IdPerfilEmpresa;
			INSERT INTO scr."T_PerfilEmpresaUbicacion" (
				"IdPerfilEmpresa"
				,"Posicion"
				,"Direccion"
				,"Ciudad"
				,"Region"
				,"IdPais"
				,"PaisTexto"
				,"CodigoPostal"
				,"EsSede"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilEmpresa
				,EL.Posicion
				,NULLIF(BTRIM(EL.Valor->>'line_1'), '')
				,NULLIF(BTRIM(EL.Valor->>'city'), '')
				,NULLIF(BTRIM(EL.Valor->>'state'), '')
				,scr."F_PaisObtenerId"(EL.Valor->>'country', p_Usuario)
				,NULLIF(BTRIM(EL.Valor->>'country'), '')
				,NULLIF(BTRIM(EL.Valor->>'postal_code'), '')
				,COALESCE((EL.Valor->>'is_hq')::BOOLEAN, FALSE)
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson->'locations') WITH ORDINALITY AS EL(Valor, Posicion)
			WHERE JSONB_TYPEOF(EL.Valor) = 'object';
		END IF;

		/** Financiamiento: funding_data[] */
		IF JSONB_TYPEOF(p_PerfilJson->'funding_data') = 'array' THEN
			DELETE FROM scr."T_PerfilEmpresaFinanciamiento" PEF WHERE PEF."IdPerfilEmpresa" = v_IdPerfilEmpresa;
			INSERT INTO scr."T_PerfilEmpresaFinanciamiento" (
				"IdPerfilEmpresa"
				,"Posicion"
				,"Ronda"
				,"Fecha"
				,"MontoUsd"
				,"MontoTexto"
				,"InversionistaCantidad"
				,"InversionistaTexto"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilEmpresa
				,EL.Posicion
				,NULLIF(BTRIM(EL.Valor->>'funding_type'), '')
				,scr."F_FechaDesdeJson"(EL.Valor->'announced_date')
				,(EL.Valor->>'money_raised')::NUMERIC
				,NULLIF(BTRIM(EL.Valor->>'money_raised'), '')
				,(EL.Valor->>'number_of_investor')::INTEGER
				,NULLIF(LEFT(ARRAY_TO_STRING(ARRAY(
					SELECT BTRIM(IV.Valor->>'name')
					FROM JSONB_ARRAY_ELEMENTS(CASE WHEN JSONB_TYPEOF(EL.Valor->'investor_list') = 'array' THEN EL.Valor->'investor_list' ELSE '[]'::JSONB END) AS IV(Valor)
					WHERE NULLIF(BTRIM(IV.Valor->>'name'), '') IS NOT NULL
				), ', '), 2000), '')
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson->'funding_data') WITH ORDINALITY AS EL(Valor, Posicion)
			WHERE JSONB_TYPEOF(EL.Valor) = 'object';
		END IF;
	ELSE
		/** Ubicaciones Crustdata: la sede (locations) y las direcciones de oficina (all_office_addresses) */
		IF v_Ubicacion IS NOT NULL THEN
			DELETE FROM scr."T_PerfilEmpresaUbicacion" PEU WHERE PEU."IdPerfilEmpresa" = v_IdPerfilEmpresa;
			v_Cantidad := 0;
			IF COALESCE(v_Direccion, v_Ciudad, v_Region, v_PaisTexto) IS NOT NULL THEN
				v_Cantidad := 1;
				INSERT INTO scr."T_PerfilEmpresaUbicacion" (
					"IdPerfilEmpresa"
					,"Posicion"
					,"Direccion"
					,"Ciudad"
					,"Region"
					,"IdPais"
					,"PaisTexto"
					,"CodigoPostal"
					,"EsSede"
					,"UsuarioCreacion"
					,"UsuarioModificacion"
				)
				VALUES (
					v_IdPerfilEmpresa
					,v_Cantidad
					,v_Direccion
					,v_Ciudad
					,v_Region
					,v_IdPais
					,v_PaisTexto
					,v_CodigoPostal
					,TRUE
					,p_Usuario
					,p_Usuario
				);
			END IF;
			IF JSONB_TYPEOF(v_Ubicacion->'all_office_addresses') = 'array' THEN
				INSERT INTO scr."T_PerfilEmpresaUbicacion" (
					"IdPerfilEmpresa"
					,"Posicion"
					,"Direccion"
					,"EsSede"
					,"UsuarioCreacion"
					,"UsuarioModificacion"
				)
				SELECT
					v_IdPerfilEmpresa
					,v_Cantidad + EL.Posicion
					,LEFT(BTRIM(EL.Valor #>> '{}'), 500)
					,FALSE
					,p_Usuario
					,p_Usuario
				FROM JSONB_ARRAY_ELEMENTS(v_Ubicacion->'all_office_addresses') WITH ORDINALITY AS EL(Valor, Posicion)
				WHERE JSONB_TYPEOF(EL.Valor) = 'string'
					AND NULLIF(BTRIM(EL.Valor #>> '{}'), '') IS NOT NULL;
			END IF;
		END IF;

		/** Financiamiento Crustdata: milestones[] o, si no vienen, el resumen de la ultima ronda */
		IF JSONB_TYPEOF(p_PerfilJson#>'{funding,milestones}') = 'array' AND JSONB_ARRAY_LENGTH(p_PerfilJson#>'{funding,milestones}') > 0 THEN
			DELETE FROM scr."T_PerfilEmpresaFinanciamiento" PEF WHERE PEF."IdPerfilEmpresa" = v_IdPerfilEmpresa;
			INSERT INTO scr."T_PerfilEmpresaFinanciamiento" (
				"IdPerfilEmpresa"
				,"Posicion"
				,"Ronda"
				,"Fecha"
				,"MontoUsd"
				,"MontoTexto"
				,"InversionistaTexto"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilEmpresa
				,EL.Posicion
				,NULLIF(BTRIM(EL.Valor->>'round_type'), '')
				,COALESCE(scr."F_FechaDesdeJson"(EL.Valor->'funding_date'), scr."F_FechaDesdeJson"(EL.Valor->'date'))
				,(EL.Valor->>'amount_usd')::NUMERIC
				,NULLIF(BTRIM(EL.Valor->>'amount_usd'), '')
				,NULLIF(LEFT(BTRIM(EL.Valor->>'investors'), 2000), '')
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson#>'{funding,milestones}') WITH ORDINALITY AS EL(Valor, Posicion)
			WHERE JSONB_TYPEOF(EL.Valor) = 'object';
		ELSIF NULLIF(BTRIM(p_PerfilJson#>>'{funding,last_round_type}'), '') IS NOT NULL
			OR p_PerfilJson#>>'{funding,last_fundraise_date}' IS NOT NULL
			OR p_PerfilJson#>>'{funding,last_round_amount_usd}' IS NOT NULL THEN
			DELETE FROM scr."T_PerfilEmpresaFinanciamiento" PEF WHERE PEF."IdPerfilEmpresa" = v_IdPerfilEmpresa;
			INSERT INTO scr."T_PerfilEmpresaFinanciamiento" (
				"IdPerfilEmpresa"
				,"Posicion"
				,"Ronda"
				,"Fecha"
				,"MontoUsd"
				,"MontoTexto"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			VALUES (
				v_IdPerfilEmpresa
				,1
				,NULLIF(BTRIM(p_PerfilJson#>>'{funding,last_round_type}'), '')
				,scr."F_FechaDesdeJson"(p_PerfilJson#>'{funding,last_fundraise_date}')
				,(p_PerfilJson#>>'{funding,last_round_amount_usd}')::NUMERIC
				,NULLIF(BTRIM(p_PerfilJson#>>'{funding,last_round_amount_usd}'), '')
				,p_Usuario
				,p_Usuario
			);
		END IF;
	END IF;

	/** Completa el enlace de las experiencias de personas que ya mencionaban a esta empresa */
	UPDATE scr."T_PerfilPersonaExperiencia" PPE SET
		"IdPerfilEmpresa" = v_IdPerfilEmpresa
		,"UsuarioModificacion" = p_Usuario
		,"FechaModificacion" = NOW()
	FROM scr."T_PerfilPersona" PP
	WHERE PPE."IdPerfilPersona" = PP."Id"
		AND PP."IdProveedor" = v_IdProveedor
		AND PPE."IdPerfilEmpresa" IS NULL
		AND (
			PPE."EmpresaIdExterno" = v_IdExterno
			OR LOWER(RTRIM(PPE."EmpresaUrlPerfil", '/')) = LOWER(RTRIM(v_UrlPerfil, '/'))
		);

	RETURN v_IdPerfilEmpresa;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Asegura el perfil de una persona de EnrichLayer o Crustdata y sus listas (experiencia,
--              educacion, habilidades, idiomas y certificaciones). Devuelve el Id de T_PerfilPersona.
--              El mapeo depende del proveedor: EnrichLayer entrega el objeto del perfil (con la url opcional
--              en la clave url cuando viene de resolve); Crustdata entrega el objeto person_data.
--              Los valores nulos nunca pisan datos guardados; cada lista se reemplaza solo si viene en el
--              JSON. Los correos y telefonos personales (personal_emails, personal_numbers, contact) se
--              ignoran por completo: no se leen ni se guardan en las tablas normalizadas.
-- Parametros entrada:
--     p_CodigoProveedor TEXT - enrichlayer o crustdata
--     p_PerfilJson JSONB - Perfil de la persona segun el formato del proveedor
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PerfilPersonaAsegurar"(
	p_CodigoProveedor TEXT
	,p_PerfilJson JSONB
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_CodigoProveedor_EnrichLayer CONSTANT TEXT := 'enrichlayer';
	v_CodigoProveedor_Crustdata CONSTANT TEXT := 'crustdata';
	v_UrlBasePerfil_EnrichLayer CONSTANT TEXT := 'https://www.linkedin.com/in/';
	v_IdProveedor INTEGER;
	v_IdPerfilPersona INTEGER;
	v_IdExterno TEXT;
	v_NombreCompleto TEXT;
	v_Nombre TEXT;
	v_Apellido TEXT;
	v_Titular TEXT;
	v_Resumen TEXT;
	v_Ocupacion TEXT;
	v_IdPais INTEGER;
	v_PaisTexto TEXT;
	v_Ciudad TEXT;
	v_Region TEXT;
	v_UbicacionTexto TEXT;
	v_UrlPerfil TEXT;
	v_FotoUrl TEXT;
	v_SeguidorCantidad INTEGER;
	v_ConexionCantidad INTEGER;
	v_ExperienciaAnio NUMERIC;
	v_FechaActualizacionFuente TIMESTAMPTZ;
	v_Basico JSONB;
	v_Red JSONB;
	v_Ubicacion JSONB;
	v_Actuales JSONB;
	v_Pasados JSONB;
	v_Cantidad INTEGER;
	v_Habilidades JSONB;
	v_Idiomas JSONB;
	v_Elemento TEXT;
	v_ElementoJson JSONB;
	v_IdRelacionado INTEGER;
BEGIN
	IF p_PerfilJson IS NULL OR JSONB_TYPEOF(p_PerfilJson) <> 'object' THEN
		RETURN NULL;
	END IF;

	SELECT PV."Id" INTO v_IdProveedor
	FROM scr."T_Proveedor" PV
	WHERE PV."Codigo" = p_CodigoProveedor
		AND PV."Estado" = TRUE;
	IF v_IdProveedor IS NULL THEN
		RAISE EXCEPTION 'Proveedor no reconocido: %', p_CodigoProveedor;
	END IF;

	IF p_CodigoProveedor = v_CodigoProveedor_EnrichLayer THEN
		/** ---------- EnrichLayer: objeto PersonEndpointResponse ---------- */
		v_UrlPerfil := NULLIF(BTRIM(p_PerfilJson->>'url'), '');
		v_IdExterno := COALESCE(
			NULLIF(BTRIM(p_PerfilJson->>'public_identifier'), '')
			,SUBSTRING(v_UrlPerfil FROM '/in/([^/?#]+)')
		);
		IF v_IdExterno IS NULL THEN
			RETURN NULL;
		END IF;
		v_UrlPerfil := COALESCE(v_UrlPerfil, v_UrlBasePerfil_EnrichLayer || v_IdExterno);

		v_NombreCompleto := NULLIF(BTRIM(p_PerfilJson->>'full_name'), '');
		v_Nombre := NULLIF(BTRIM(p_PerfilJson->>'first_name'), '');
		v_Apellido := NULLIF(BTRIM(p_PerfilJson->>'last_name'), '');
		v_Titular := NULLIF(BTRIM(p_PerfilJson->>'headline'), '');
		v_Resumen := NULLIF(p_PerfilJson->>'summary', '');
		v_Ocupacion := NULLIF(BTRIM(p_PerfilJson->>'occupation'), '');
		v_IdPais := scr."F_PaisAsegurar"(p_PerfilJson->>'country', p_PerfilJson->>'country_full_name', p_Usuario);
		v_PaisTexto := COALESCE(NULLIF(BTRIM(p_PerfilJson->>'country_full_name'), ''), NULLIF(BTRIM(p_PerfilJson->>'country'), ''));
		v_Ciudad := NULLIF(BTRIM(p_PerfilJson->>'city'), '');
		v_Region := NULLIF(BTRIM(p_PerfilJson->>'state'), '');
		v_UbicacionTexto := NULLIF(BTRIM(p_PerfilJson->>'location_str'), '');
		v_FotoUrl := NULLIF(p_PerfilJson->>'profile_pic_url', '');
		v_SeguidorCantidad := (p_PerfilJson->>'follower_count')::INTEGER;
		v_ConexionCantidad := (p_PerfilJson->>'connections')::INTEGER;
		v_FechaActualizacionFuente := COALESCE(p_PerfilJson#>>'{meta,last_updated}', p_PerfilJson->>'last_updated')::TIMESTAMPTZ;
		v_Habilidades := p_PerfilJson->'skills';
	ELSIF p_CodigoProveedor = v_CodigoProveedor_Crustdata THEN
		/** ---------- Crustdata: objeto person_data ---------- */
		v_Basico := CASE WHEN JSONB_TYPEOF(p_PerfilJson->'basic_profile') = 'object' THEN p_PerfilJson->'basic_profile' ELSE '{}'::JSONB END;
		v_Red := CASE WHEN JSONB_TYPEOF(p_PerfilJson->'professional_network') = 'object' THEN p_PerfilJson->'professional_network' ELSE '{}'::JSONB END;
		v_UrlPerfil := NULLIF(BTRIM(p_PerfilJson#>>'{social_handles,professional_network_identifier,profile_url}'), '');
		v_IdExterno := COALESCE(NULLIF(BTRIM(p_PerfilJson->>'crustdata_person_id'), ''), v_UrlPerfil);
		IF v_IdExterno IS NULL THEN
			RETURN NULL;
		END IF;

		v_NombreCompleto := COALESCE(NULLIF(BTRIM(v_Basico->>'name'), ''), NULLIF(BTRIM(v_Red->>'name'), ''));
		v_Nombre := NULLIF(BTRIM(v_Basico->>'first_name'), '');
		v_Apellido := NULLIF(BTRIM(v_Basico->>'last_name'), '');
		v_Titular := COALESCE(NULLIF(BTRIM(v_Basico->>'headline'), ''), NULLIF(BTRIM(v_Red->>'headline'), ''));
		v_Resumen := COALESCE(NULLIF(v_Basico->>'summary', ''), NULLIF(v_Red->>'summary', ''));
		v_Ocupacion := COALESCE(NULLIF(BTRIM(v_Basico->>'current_title'), ''), NULLIF(BTRIM(v_Red->>'current_title'), ''));
		v_Ubicacion := CASE
			WHEN JSONB_TYPEOF(v_Basico->'location') = 'object' THEN v_Basico->'location'
			WHEN JSONB_TYPEOF(v_Red->'location') = 'object' THEN v_Red->'location'
		END;
		v_PaisTexto := NULLIF(BTRIM(v_Ubicacion->>'country'), '');
		v_IdPais := scr."F_PaisObtenerId"(v_PaisTexto, p_Usuario);
		v_Ciudad := NULLIF(BTRIM(v_Ubicacion->>'city'), '');
		v_Region := NULLIF(BTRIM(v_Ubicacion->>'state'), '');
		v_UbicacionTexto := NULLIF(BTRIM(v_Ubicacion->>'raw'), '');
		v_FotoUrl := COALESCE(NULLIF(v_Red->>'profile_picture_url', ''), NULLIF(v_Red->>'profile_picture_permalink', ''), NULLIF(v_Basico->>'profile_picture_permalink', ''));
		v_SeguidorCantidad := (v_Red->>'followers')::INTEGER;
		v_ConexionCantidad := (v_Red->>'connections')::INTEGER;
		v_ExperienciaAnio := (p_PerfilJson#>>'{experience,years_of_experience_raw}')::NUMERIC;
		v_FechaActualizacionFuente := COALESCE(p_PerfilJson->>'updated_at', v_Basico->>'last_updated')::TIMESTAMPTZ;
		v_Habilidades := p_PerfilJson#>'{skills,professional_network_skills}';
	ELSE
		RAISE EXCEPTION 'El proveedor % no entrega perfiles de persona', p_CodigoProveedor;
	END IF;

	INSERT INTO scr."T_PerfilPersona" AS PP (
		"IdProveedor"
		,"IdExterno"
		,"NombreCompleto"
		,"Nombre"
		,"Apellido"
		,"Titular"
		,"Resumen"
		,"Ocupacion"
		,"IdPais"
		,"PaisTexto"
		,"Ciudad"
		,"Region"
		,"UbicacionTexto"
		,"UrlPerfil"
		,"FotoUrl"
		,"SeguidorCantidad"
		,"ConexionCantidad"
		,"ExperienciaAnio"
		,"FechaActualizacionFuente"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		v_IdProveedor
		,v_IdExterno
		,v_NombreCompleto
		,v_Nombre
		,v_Apellido
		,v_Titular
		,v_Resumen
		,v_Ocupacion
		,v_IdPais
		,v_PaisTexto
		,v_Ciudad
		,v_Region
		,v_UbicacionTexto
		,v_UrlPerfil
		,v_FotoUrl
		,v_SeguidorCantidad
		,v_ConexionCantidad
		,v_ExperienciaAnio
		,v_FechaActualizacionFuente
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("IdProveedor", "IdExterno") DO UPDATE SET
		"NombreCompleto" = COALESCE(EXCLUDED."NombreCompleto", PP."NombreCompleto")
		,"Nombre" = COALESCE(EXCLUDED."Nombre", PP."Nombre")
		,"Apellido" = COALESCE(EXCLUDED."Apellido", PP."Apellido")
		,"Titular" = COALESCE(EXCLUDED."Titular", PP."Titular")
		,"Resumen" = COALESCE(EXCLUDED."Resumen", PP."Resumen")
		,"Ocupacion" = COALESCE(EXCLUDED."Ocupacion", PP."Ocupacion")
		,"IdPais" = COALESCE(EXCLUDED."IdPais", PP."IdPais")
		,"PaisTexto" = COALESCE(EXCLUDED."PaisTexto", PP."PaisTexto")
		,"Ciudad" = COALESCE(EXCLUDED."Ciudad", PP."Ciudad")
		,"Region" = COALESCE(EXCLUDED."Region", PP."Region")
		,"UbicacionTexto" = COALESCE(EXCLUDED."UbicacionTexto", PP."UbicacionTexto")
		,"UrlPerfil" = COALESCE(EXCLUDED."UrlPerfil", PP."UrlPerfil")
		,"FotoUrl" = COALESCE(EXCLUDED."FotoUrl", PP."FotoUrl")
		,"SeguidorCantidad" = COALESCE(EXCLUDED."SeguidorCantidad", PP."SeguidorCantidad")
		,"ConexionCantidad" = COALESCE(EXCLUDED."ConexionCantidad", PP."ConexionCantidad")
		,"ExperienciaAnio" = COALESCE(EXCLUDED."ExperienciaAnio", PP."ExperienciaAnio")
		,"FechaActualizacionFuente" = COALESCE(EXCLUDED."FechaActualizacionFuente", PP."FechaActualizacionFuente")
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING PP."Id" INTO v_IdPerfilPersona;

	/** Habilidades */
	IF JSONB_TYPEOF(v_Habilidades) = 'array' THEN
		DELETE FROM scr."T_PerfilPersonaHabilidad" PPH WHERE PPH."IdPerfilPersona" = v_IdPerfilPersona;
		FOR v_Elemento IN
			SELECT DISTINCT BTRIM(EL.Valor #>> '{}')
			FROM JSONB_ARRAY_ELEMENTS(v_Habilidades) AS EL(Valor)
			WHERE JSONB_TYPEOF(EL.Valor) = 'string'
				AND NULLIF(BTRIM(EL.Valor #>> '{}'), '') IS NOT NULL
		LOOP
			v_IdRelacionado := scr."F_HabilidadAsegurar"(v_Elemento, p_Usuario);
			INSERT INTO scr."T_PerfilPersonaHabilidad" ("IdPerfilPersona", "IdHabilidad", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (v_IdPerfilPersona, v_IdRelacionado, p_Usuario, p_Usuario)
			ON CONFLICT ("IdPerfilPersona", "IdHabilidad") DO NOTHING;
		END LOOP;
	END IF;

	IF p_CodigoProveedor = v_CodigoProveedor_EnrichLayer THEN
		/** Idiomas: languages_and_proficiencies[] (con nivel) y languages[] (solo nombre) */
		IF JSONB_TYPEOF(p_PerfilJson->'languages_and_proficiencies') = 'array' OR JSONB_TYPEOF(p_PerfilJson->'languages') = 'array' THEN
			DELETE FROM scr."T_PerfilPersonaIdioma" PPI WHERE PPI."IdPerfilPersona" = v_IdPerfilPersona;
			IF JSONB_TYPEOF(p_PerfilJson->'languages_and_proficiencies') = 'array' THEN
				FOR v_ElementoJson IN
					SELECT EL.Valor FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson->'languages_and_proficiencies') AS EL(Valor) WHERE JSONB_TYPEOF(EL.Valor) = 'object'
				LOOP
					v_IdRelacionado := scr."F_IdiomaAsegurar"(v_ElementoJson->>'name', p_Usuario);
					CONTINUE WHEN v_IdRelacionado IS NULL;
					INSERT INTO scr."T_PerfilPersonaIdioma" ("IdPerfilPersona", "IdIdioma", "NivelDominio", "UsuarioCreacion", "UsuarioModificacion")
					VALUES (v_IdPerfilPersona, v_IdRelacionado, NULLIF(BTRIM(v_ElementoJson->>'proficiency'), ''), p_Usuario, p_Usuario)
					ON CONFLICT ("IdPerfilPersona", "IdIdioma") DO NOTHING;
				END LOOP;
			END IF;
			IF JSONB_TYPEOF(p_PerfilJson->'languages') = 'array' THEN
				FOR v_Elemento IN
					SELECT DISTINCT BTRIM(EL.Valor #>> '{}')
					FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson->'languages') AS EL(Valor)
					WHERE JSONB_TYPEOF(EL.Valor) = 'string'
						AND NULLIF(BTRIM(EL.Valor #>> '{}'), '') IS NOT NULL
				LOOP
					v_IdRelacionado := scr."F_IdiomaAsegurar"(v_Elemento, p_Usuario);
					INSERT INTO scr."T_PerfilPersonaIdioma" ("IdPerfilPersona", "IdIdioma", "UsuarioCreacion", "UsuarioModificacion")
					VALUES (v_IdPerfilPersona, v_IdRelacionado, p_Usuario, p_Usuario)
					ON CONFLICT ("IdPerfilPersona", "IdIdioma") DO NOTHING;
				END LOOP;
			END IF;
		END IF;

		/** Experiencia: experiences[] */
		IF JSONB_TYPEOF(p_PerfilJson->'experiences') = 'array' THEN
			DELETE FROM scr."T_PerfilPersonaExperiencia" PPE WHERE PPE."IdPerfilPersona" = v_IdPerfilPersona;
			INSERT INTO scr."T_PerfilPersonaExperiencia" (
				"IdPerfilPersona"
				,"Posicion"
				,"EmpresaNombre"
				,"EmpresaUrlPerfil"
				,"EmpresaIdExterno"
				,"IdPerfilEmpresa"
				,"Cargo"
				,"Descripcion"
				,"Ubicacion"
				,"FechaInicio"
				,"FechaFin"
				,"EsActual"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilPersona
				,EL.Posicion
				,NULLIF(BTRIM(EL.Valor->>'company'), '')
				,NULLIF(BTRIM(EL.Valor->>'company_linkedin_profile_url'), '')
				,SUBSTRING(EL.Valor->>'company_linkedin_profile_url' FROM '/company/([^/?#]+)')
				,scr."F_PerfilEmpresaObtenerId"(v_IdProveedor, SUBSTRING(EL.Valor->>'company_linkedin_profile_url' FROM '/company/([^/?#]+)'), EL.Valor->>'company_linkedin_profile_url')
				,NULLIF(BTRIM(EL.Valor->>'title'), '')
				,NULLIF(EL.Valor->>'description', '')
				,NULLIF(BTRIM(EL.Valor->>'location'), '')
				,scr."F_FechaDesdeJson"(EL.Valor->'starts_at')
				,scr."F_FechaDesdeJson"(EL.Valor->'ends_at')
				,scr."F_FechaDesdeJson"(EL.Valor->'ends_at') IS NULL
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson->'experiences') WITH ORDINALITY AS EL(Valor, Posicion)
			WHERE JSONB_TYPEOF(EL.Valor) = 'object';
		END IF;

		/** Educacion: education[] */
		IF JSONB_TYPEOF(p_PerfilJson->'education') = 'array' THEN
			DELETE FROM scr."T_PerfilPersonaEducacion" PPE WHERE PPE."IdPerfilPersona" = v_IdPerfilPersona;
			INSERT INTO scr."T_PerfilPersonaEducacion" (
				"IdPerfilPersona"
				,"Posicion"
				,"InstitucionNombre"
				,"InstitucionUrlPerfil"
				,"Titulo"
				,"CampoEstudio"
				,"FechaInicio"
				,"FechaFin"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilPersona
				,EL.Posicion
				,NULLIF(BTRIM(EL.Valor->>'school'), '')
				,NULLIF(BTRIM(EL.Valor->>'school_linkedin_profile_url'), '')
				,NULLIF(BTRIM(EL.Valor->>'degree_name'), '')
				,NULLIF(BTRIM(EL.Valor->>'field_of_study'), '')
				,scr."F_FechaDesdeJson"(EL.Valor->'starts_at')
				,scr."F_FechaDesdeJson"(EL.Valor->'ends_at')
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson->'education') WITH ORDINALITY AS EL(Valor, Posicion)
			WHERE JSONB_TYPEOF(EL.Valor) = 'object';
		END IF;

		/** Certificaciones: certifications[] */
		IF JSONB_TYPEOF(p_PerfilJson->'certifications') = 'array' THEN
			DELETE FROM scr."T_PerfilPersonaCertificacion" PPC WHERE PPC."IdPerfilPersona" = v_IdPerfilPersona;
			INSERT INTO scr."T_PerfilPersonaCertificacion" (
				"IdPerfilPersona"
				,"Posicion"
				,"Nombre"
				,"Entidad"
				,"CodigoCredencial"
				,"FechaInicio"
				,"FechaFin"
				,"Url"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilPersona
				,EL.Posicion
				,NULLIF(BTRIM(EL.Valor->>'name'), '')
				,NULLIF(BTRIM(COALESCE(EL.Valor->>'authority', EL.Valor->>'display_source')), '')
				,NULLIF(BTRIM(EL.Valor->>'license_number'), '')
				,scr."F_FechaDesdeJson"(EL.Valor->'starts_at')
				,scr."F_FechaDesdeJson"(EL.Valor->'ends_at')
				,NULLIF(BTRIM(EL.Valor->>'url'), '')
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson->'certifications') WITH ORDINALITY AS EL(Valor, Posicion)
			WHERE JSONB_TYPEOF(EL.Valor) = 'object';
		END IF;
	ELSE
		/** Idiomas: basic_profile.languages[] */
		v_Idiomas := v_Basico->'languages';
		IF JSONB_TYPEOF(v_Idiomas) = 'array' THEN
			DELETE FROM scr."T_PerfilPersonaIdioma" PPI WHERE PPI."IdPerfilPersona" = v_IdPerfilPersona;
			FOR v_Elemento IN
				SELECT DISTINCT BTRIM(EL.Valor #>> '{}')
				FROM JSONB_ARRAY_ELEMENTS(v_Idiomas) AS EL(Valor)
				WHERE JSONB_TYPEOF(EL.Valor) = 'string'
					AND NULLIF(BTRIM(EL.Valor #>> '{}'), '') IS NOT NULL
			LOOP
				v_IdRelacionado := scr."F_IdiomaAsegurar"(v_Elemento, p_Usuario);
				INSERT INTO scr."T_PerfilPersonaIdioma" ("IdPerfilPersona", "IdIdioma", "UsuarioCreacion", "UsuarioModificacion")
				VALUES (v_IdPerfilPersona, v_IdRelacionado, p_Usuario, p_Usuario)
				ON CONFLICT ("IdPerfilPersona", "IdIdioma") DO NOTHING;
			END LOOP;
		END IF;

		/** Experiencia: experience.employment_details.current[] y past[] (los vigentes van primero) */
		IF JSONB_TYPEOF(p_PerfilJson#>'{experience,employment_details}') = 'object' THEN
			v_Actuales := CASE WHEN JSONB_TYPEOF(p_PerfilJson#>'{experience,employment_details,current}') = 'array' THEN p_PerfilJson#>'{experience,employment_details,current}' ELSE '[]'::JSONB END;
			v_Pasados := CASE WHEN JSONB_TYPEOF(p_PerfilJson#>'{experience,employment_details,past}') = 'array' THEN p_PerfilJson#>'{experience,employment_details,past}' ELSE '[]'::JSONB END;
			v_Cantidad := JSONB_ARRAY_LENGTH(v_Actuales);
			DELETE FROM scr."T_PerfilPersonaExperiencia" PPE WHERE PPE."IdPerfilPersona" = v_IdPerfilPersona;
			INSERT INTO scr."T_PerfilPersonaExperiencia" (
				"IdPerfilPersona"
				,"Posicion"
				,"EmpresaNombre"
				,"EmpresaUrlPerfil"
				,"EmpresaIdExterno"
				,"IdPerfilEmpresa"
				,"Cargo"
				,"Descripcion"
				,"Ubicacion"
				,"FechaInicio"
				,"FechaFin"
				,"EsActual"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilPersona
				,X.Posicion
				,NULLIF(BTRIM(X.Valor->>'name'), '')
				,NULLIF(BTRIM(X.Valor->>'company_professional_network_profile_url'), '')
				,NULLIF(BTRIM(X.Valor->>'crustdata_company_id'), '')
				,scr."F_PerfilEmpresaObtenerId"(v_IdProveedor, X.Valor->>'crustdata_company_id', X.Valor->>'company_professional_network_profile_url')
				,NULLIF(BTRIM(X.Valor->>'title'), '')
				,NULLIF(X.Valor->>'description', '')
				,COALESCE(NULLIF(BTRIM(X.Valor#>>'{location,raw}'), ''), CASE WHEN JSONB_TYPEOF(X.Valor->'location') = 'string' THEN NULLIF(BTRIM(X.Valor->>'location'), '') END)
				,scr."F_FechaDesdeJson"(X.Valor->'start_date')
				,scr."F_FechaDesdeJson"(X.Valor->'end_date')
				,X.EsActual
				,p_Usuario
				,p_Usuario
			FROM (
				SELECT EL.Valor, EL.Posicion, TRUE AS EsActual
				FROM JSONB_ARRAY_ELEMENTS(v_Actuales) WITH ORDINALITY AS EL(Valor, Posicion)
				UNION ALL
				SELECT EL.Valor, EL.Posicion + v_Cantidad, FALSE
				FROM JSONB_ARRAY_ELEMENTS(v_Pasados) WITH ORDINALITY AS EL(Valor, Posicion)
			) AS X
			WHERE JSONB_TYPEOF(X.Valor) = 'object';
		END IF;

		/** Educacion: education.schools[] (Crustdata informa solo el anio de inicio y fin) */
		IF JSONB_TYPEOF(p_PerfilJson#>'{education,schools}') = 'array' THEN
			DELETE FROM scr."T_PerfilPersonaEducacion" PPE WHERE PPE."IdPerfilPersona" = v_IdPerfilPersona;
			INSERT INTO scr."T_PerfilPersonaEducacion" (
				"IdPerfilPersona"
				,"Posicion"
				,"InstitucionNombre"
				,"Titulo"
				,"CampoEstudio"
				,"FechaInicio"
				,"FechaFin"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilPersona
				,EL.Posicion
				,NULLIF(BTRIM(EL.Valor->>'school'), '')
				,NULLIF(BTRIM(EL.Valor->>'degree'), '')
				,NULLIF(BTRIM(EL.Valor->>'field_of_study'), '')
				,scr."F_FechaDesdeJson"(EL.Valor->'start_year')
				,scr."F_FechaDesdeJson"(EL.Valor->'end_year')
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson#>'{education,schools}') WITH ORDINALITY AS EL(Valor, Posicion)
			WHERE JSONB_TYPEOF(EL.Valor) = 'object';
		END IF;

		/** Certificaciones: certifications[] */
		IF JSONB_TYPEOF(p_PerfilJson->'certifications') = 'array' THEN
			DELETE FROM scr."T_PerfilPersonaCertificacion" PPC WHERE PPC."IdPerfilPersona" = v_IdPerfilPersona;
			INSERT INTO scr."T_PerfilPersonaCertificacion" (
				"IdPerfilPersona"
				,"Posicion"
				,"Nombre"
				,"Entidad"
				,"CodigoCredencial"
				,"FechaInicio"
				,"FechaFin"
				,"Url"
				,"UsuarioCreacion"
				,"UsuarioModificacion"
			)
			SELECT
				v_IdPerfilPersona
				,EL.Posicion
				,NULLIF(BTRIM(EL.Valor->>'name'), '')
				,NULLIF(BTRIM(EL.Valor->>'issuing_organization'), '')
				,NULLIF(BTRIM(EL.Valor->>'credential_id'), '')
				,scr."F_FechaDesdeJson"(EL.Valor->'issue_date')
				,scr."F_FechaDesdeJson"(EL.Valor->'expiration_date')
				,NULLIF(BTRIM(EL.Valor->>'credential_url'), '')
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(p_PerfilJson->'certifications') WITH ORDINALITY AS EL(Valor, Posicion)
			WHERE JSONB_TYPEOF(EL.Valor) = 'object';
		END IF;
	END IF;

	RETURN v_IdPerfilPersona;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Cuenta los registros de una respuesta cruda para T_Consulta.RegistroCantidad.
--              Arreglo en la raiz (Crustdata): suma las coincidencias de cada elemento; un elemento sin lista
--              matches cuenta como uno. Objeto con data (TheirStack): elementos de data. Objeto sin data de
--              un proveedor distinto de TheirStack (EnrichLayer): uno si el objeto no esta vacio.
-- Parametros entrada:
--     p_RespuestaJson JSONB - Respuesta cruda del proveedor
--     p_CodigoProveedor TEXT - Codigo del proveedor de la consulta
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_RespuestaRegistroContar"(
	p_RespuestaJson JSONB
	,p_CodigoProveedor TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_CodigoProveedor_TheirStack CONSTANT TEXT := 'theirstack';
	v_Elemento JSONB;
	v_Cantidad INTEGER := 0;
BEGIN
	CASE JSONB_TYPEOF(p_RespuestaJson)
		WHEN 'array' THEN
			FOR v_Elemento IN SELECT EL.Valor FROM JSONB_ARRAY_ELEMENTS(p_RespuestaJson) AS EL(Valor)
			LOOP
				IF JSONB_TYPEOF(v_Elemento->'matches') = 'array' THEN
					v_Cantidad := v_Cantidad + JSONB_ARRAY_LENGTH(v_Elemento->'matches');
				ELSE
					v_Cantidad := v_Cantidad + 1;
				END IF;
			END LOOP;
		WHEN 'object' THEN
			IF JSONB_TYPEOF(p_RespuestaJson->'data') = 'array' THEN
				v_Cantidad := JSONB_ARRAY_LENGTH(p_RespuestaJson->'data');
			ELSIF p_CodigoProveedor IS DISTINCT FROM v_CodigoProveedor_TheirStack AND p_RespuestaJson <> '{}'::JSONB THEN
				v_Cantidad := 1;
			END IF;
		ELSE
			v_Cantidad := 0;
	END CASE;

	RETURN v_Cantidad;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Normaliza la respuesta cruda de una consulta de perfiles (EnrichLayer o Crustdata): asegura cada
--              perfil de persona o empresa y registra en T_ConsultaPerfilPersona o T_ConsultaPerfilEmpresa
--              que perfiles trajo la consulta, con la confianza de la coincidencia cuando el proveedor la
--              informa. Es reejecutable: borra primero lo que esa consulta habia generado.
--              EnrichLayer: la raiz es el perfil; en los endpoints resolve el perfil viene dentro de profile y
--              la url consultada en url. Crustdata: la raiz es un arreglo de {matched_on, match_type, matches[]}
--              y cada coincidencia trae person_data o company_data. Devuelve la cantidad de perfiles de persona
--              y de empresa normalizados.
-- Parametros entrada:
--     p_IdConsulta INTEGER - Id de T_Consulta
--     p_CodigoConsultaTipo TEXT - enrichlayer.persona, enrichlayer.empresa, crustdata.persona o crustdata.empresa
--     p_RespuestaJson JSONB - Respuesta cruda de la consulta
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_ConsultaPerfilProcesar"(
	p_IdConsulta INTEGER
	,p_CodigoConsultaTipo TEXT
	,p_RespuestaJson JSONB
	,p_Usuario TEXT
)
RETURNS TABLE (
	"PersonaCantidad" INTEGER
	,"EmpresaCantidad" INTEGER
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
	v_CodigoTipo_PerfilPersona_EnrichLayer CONSTANT TEXT := 'enrichlayer.persona';
	v_CodigoTipo_PerfilEmpresa_EnrichLayer CONSTANT TEXT := 'enrichlayer.empresa';
	v_CodigoTipo_PerfilPersona_Crustdata CONSTANT TEXT := 'crustdata.persona';
	v_CodigoTipo_PerfilEmpresa_Crustdata CONSTANT TEXT := 'crustdata.empresa';
	v_CodigoProveedor_EnrichLayer CONSTANT TEXT := 'enrichlayer';
	v_CodigoProveedor_Crustdata CONSTANT TEXT := 'crustdata';
	v_CodigoProveedor TEXT;
	v_EsPersona BOOLEAN;
	v_Raiz JSONB;
	v_Elemento JSONB;
	v_Coincidencia JSONB;
	v_Perfil JSONB;
	v_IdPerfil INTEGER;
	v_Posicion INTEGER := 0;
	v_Filas INTEGER;
	v_PersonaCantidad INTEGER := 0;
	v_EmpresaCantidad INTEGER := 0;
BEGIN
	IF p_CodigoConsultaTipo IN (v_CodigoTipo_PerfilPersona_EnrichLayer, v_CodigoTipo_PerfilPersona_Crustdata) THEN
		v_EsPersona := TRUE;
	ELSIF p_CodigoConsultaTipo IN (v_CodigoTipo_PerfilEmpresa_EnrichLayer, v_CodigoTipo_PerfilEmpresa_Crustdata) THEN
		v_EsPersona := FALSE;
	ELSE
		RAISE EXCEPTION 'Tipo de consulta sin perfiles: %', p_CodigoConsultaTipo;
	END IF;

	IF p_CodigoConsultaTipo IN (v_CodigoTipo_PerfilPersona_EnrichLayer, v_CodigoTipo_PerfilEmpresa_EnrichLayer) THEN
		v_CodigoProveedor := v_CodigoProveedor_EnrichLayer;
	ELSE
		v_CodigoProveedor := v_CodigoProveedor_Crustdata;
	END IF;

	/** Limpieza de lo generado por un procesamiento anterior de esta consulta */
	DELETE FROM scr."T_ConsultaPerfilPersona" CPP WHERE CPP."IdConsulta" = p_IdConsulta;
	DELETE FROM scr."T_ConsultaPerfilEmpresa" CPE WHERE CPE."IdConsulta" = p_IdConsulta;

	IF v_CodigoProveedor = v_CodigoProveedor_EnrichLayer THEN
		/** ---------- EnrichLayer: un perfil por respuesta ---------- */
		IF JSONB_TYPEOF(p_RespuestaJson) = 'object' THEN
			v_Perfil := CASE
				WHEN JSONB_TYPEOF(p_RespuestaJson->'profile') = 'object' THEN JSONB_BUILD_OBJECT('url', p_RespuestaJson->'url') || (p_RespuestaJson->'profile')
				ELSE p_RespuestaJson
			END;
			IF v_EsPersona THEN
				v_IdPerfil := scr."F_PerfilPersonaAsegurar"(v_CodigoProveedor, v_Perfil, p_Usuario);
				IF v_IdPerfil IS NOT NULL THEN
					INSERT INTO scr."T_ConsultaPerfilPersona" ("IdConsulta", "IdPerfilPersona", "Posicion", "UsuarioCreacion", "UsuarioModificacion")
					VALUES (p_IdConsulta, v_IdPerfil, 1, p_Usuario, p_Usuario)
					ON CONFLICT ("IdConsulta", "IdPerfilPersona") DO NOTHING;
					v_PersonaCantidad := 1;
				END IF;
			ELSE
				v_IdPerfil := scr."F_PerfilEmpresaAsegurar"(v_CodigoProveedor, v_Perfil, p_Usuario);
				IF v_IdPerfil IS NOT NULL THEN
					INSERT INTO scr."T_ConsultaPerfilEmpresa" ("IdConsulta", "IdPerfilEmpresa", "Posicion", "UsuarioCreacion", "UsuarioModificacion")
					VALUES (p_IdConsulta, v_IdPerfil, 1, p_Usuario, p_Usuario)
					ON CONFLICT ("IdConsulta", "IdPerfilEmpresa") DO NOTHING;
					v_EmpresaCantidad := 1;
				END IF;
			END IF;
		END IF;
	ELSE
		/** ---------- Crustdata: arreglo de {matched_on, match_type, matches[]} ---------- */
		v_Raiz := CASE
			WHEN JSONB_TYPEOF(p_RespuestaJson) = 'array' THEN p_RespuestaJson
			WHEN JSONB_TYPEOF(p_RespuestaJson) = 'object' THEN JSONB_BUILD_ARRAY(p_RespuestaJson)
			ELSE '[]'::JSONB
		END;

		FOR v_Elemento IN
			SELECT EL.Valor FROM JSONB_ARRAY_ELEMENTS(v_Raiz) AS EL(Valor) WHERE JSONB_TYPEOF(EL.Valor) = 'object'
		LOOP
			FOR v_Coincidencia IN
				SELECT EL.Valor
				FROM JSONB_ARRAY_ELEMENTS(CASE WHEN JSONB_TYPEOF(v_Elemento->'matches') = 'array' THEN v_Elemento->'matches' ELSE '[]'::JSONB END) AS EL(Valor)
				WHERE JSONB_TYPEOF(EL.Valor) = 'object'
			LOOP
				v_Posicion := v_Posicion + 1;
				IF v_EsPersona THEN
					v_IdPerfil := scr."F_PerfilPersonaAsegurar"(v_CodigoProveedor, v_Coincidencia->'person_data', p_Usuario);
					CONTINUE WHEN v_IdPerfil IS NULL;
					INSERT INTO scr."T_ConsultaPerfilPersona" (
						"IdConsulta"
						,"IdPerfilPersona"
						,"Posicion"
						,"Confianza"
						,"CoincidenciaTipo"
						,"BuscadoPor"
						,"UsuarioCreacion"
						,"UsuarioModificacion"
					)
					VALUES (
						p_IdConsulta
						,v_IdPerfil
						,v_Posicion
						,(v_Coincidencia->>'confidence_score')::NUMERIC
						,LEFT(NULLIF(BTRIM(v_Elemento->>'match_type'), ''), 100)
						,LEFT(NULLIF(BTRIM(v_Elemento->>'matched_on'), ''), 500)
						,p_Usuario
						,p_Usuario
					)
					ON CONFLICT ("IdConsulta", "IdPerfilPersona") DO NOTHING;
					GET DIAGNOSTICS v_Filas = ROW_COUNT;
					v_PersonaCantidad := v_PersonaCantidad + v_Filas;
				ELSE
					v_IdPerfil := scr."F_PerfilEmpresaAsegurar"(v_CodigoProveedor, v_Coincidencia->'company_data', p_Usuario);
					CONTINUE WHEN v_IdPerfil IS NULL;
					INSERT INTO scr."T_ConsultaPerfilEmpresa" (
						"IdConsulta"
						,"IdPerfilEmpresa"
						,"Posicion"
						,"Confianza"
						,"CoincidenciaTipo"
						,"BuscadoPor"
						,"UsuarioCreacion"
						,"UsuarioModificacion"
					)
					VALUES (
						p_IdConsulta
						,v_IdPerfil
						,v_Posicion
						,(v_Coincidencia->>'confidence_score')::NUMERIC
						,LEFT(NULLIF(BTRIM(v_Elemento->>'match_type'), ''), 100)
						,LEFT(NULLIF(BTRIM(v_Elemento->>'matched_on'), ''), 500)
						,p_Usuario
						,p_Usuario
					)
					ON CONFLICT ("IdConsulta", "IdPerfilEmpresa") DO NOTHING;
					GET DIAGNOSTICS v_Filas = ROW_COUNT;
					v_EmpresaCantidad := v_EmpresaCantidad + v_Filas;
				END IF;
			END LOOP;
		END LOOP;
	END IF;

	RETURN QUERY SELECT v_PersonaCantidad, v_EmpresaCantidad;
END;
$$;

/** ==================== Procedimientos de lectura de consultas (funciones invocables por la API) ==================== */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Lista las consultas activas de un tipo desde una fecha, sin el cuerpo de la respuesta.
--              No ordena ni recorta: el servicio o el cliente ordenan y limitan los resultados.
-- Parametros entrada:
--     p_CodigoConsultaTipo TEXT - Codigo del tipo (jobs, companies, enrichlayer.persona, etc.)
--     p_CodigoPreset TEXT - Codigo de la pregunta guardada; NULL para cualquiera
--     p_FechaDesde TIMESTAMPTZ - Solo consultas ejecutadas desde esta fecha; NULL para todas
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_ConsultaListar"(
	p_CodigoConsultaTipo TEXT
	,p_CodigoPreset TEXT
	,p_FechaDesde TIMESTAMPTZ
)
RETURNS TABLE (
	"IdConsulta" INTEGER
	,"CodigoConsultaTipo" TEXT
	,"CodigoProveedor" TEXT
	,"CodigoPreset" TEXT
	,"FechaEjecucion" TIMESTAMPTZ
	,"RegistroCantidad" INTEGER
	,"EsProcesada" BOOLEAN
	,"CuerpoSolicitud" JSONB
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
	SELECT
		C."Id"
		,CT."Codigo"::TEXT
		,PV."Codigo"::TEXT
		,C."CodigoPreset"::TEXT
		,C."FechaEjecucion"
		,C."RegistroCantidad"
		,C."EsProcesada"
		,C."CuerpoSolicitud"
	FROM scr."T_Consulta" C
		INNER JOIN scr."T_ConsultaTipo" CT ON CT."Id" = C."IdConsultaTipo"
		INNER JOIN scr."T_Proveedor" PV ON PV."Id" = CT."IdProveedor"
	WHERE CT."Codigo" = p_CodigoConsultaTipo
		AND C."Estado" = TRUE
		AND (p_CodigoPreset IS NULL OR C."CodigoPreset" = p_CodigoPreset)
		AND (p_FechaDesde IS NULL OR C."FechaEjecucion" >= p_FechaDesde);
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-30
-- Descripcion: Devuelve una consulta activa con su respuesta cruda completa y la duracion de la llamada.
-- Parametros entrada:
--     p_IdConsulta INTEGER - Id de T_Consulta
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_ConsultaObtener"(
	p_IdConsulta INTEGER
)
RETURNS TABLE (
	"IdConsulta" INTEGER
	,"CodigoConsultaTipo" TEXT
	,"CodigoProveedor" TEXT
	,"CodigoPreset" TEXT
	,"FechaEjecucion" TIMESTAMPTZ
	,"RegistroCantidad" INTEGER
	,"EsProcesada" BOOLEAN
	,"CuerpoSolicitud" JSONB
	,"RespuestaJson" JSONB
	,"DuracionMs" INTEGER
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
	SELECT
		C."Id"
		,CT."Codigo"::TEXT
		,PV."Codigo"::TEXT
		,C."CodigoPreset"::TEXT
		,C."FechaEjecucion"
		,C."RegistroCantidad"
		,C."EsProcesada"
		,C."CuerpoSolicitud"
		,C."RespuestaJson"
		,C."DuracionMs"
	FROM scr."T_Consulta" C
		INNER JOIN scr."T_ConsultaTipo" CT ON CT."Id" = C."IdConsultaTipo"
		INNER JOIN scr."T_Proveedor" PV ON PV."Id" = CT."IdProveedor"
	WHERE C."Id" = p_IdConsulta
		AND C."Estado" = TRUE;
$$;


/** ==================== Funciones modificadas (misma firma) ==================== */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Registra una busqueda en la capa cruda: guarda la solicitud y la respuesta completas en
--              T_Consulta y descompone la solicitud en T_ConsultaParametro y T_ConsultaParametroValor.
--              Devuelve el Id de la consulta creada.
-- Modificado por: Joseph Llanque - 2026-11-30
--              Acepta los tipos de EnrichLayer y Crustdata; la respuesta puede ser un arreglo (Crustdata) y
--              RegistroCantidad se calcula con F_RespuestaRegistroContar.
-- Parametros entrada:
--     p_CodigoConsultaTipo TEXT - jobs, companies, enrichlayer.persona, enrichlayer.empresa,
--                                 crustdata.persona o crustdata.empresa
--     p_CodigoPreset TEXT - Codigo de la pregunta guardada (P-01, E-01...), opcional
--     p_CuerpoSolicitud JSONB - Cuerpo exacto enviado al servicio
--     p_RespuestaJson JSONB - Respuesta cruda completa del servicio
--     p_DuracionMs INTEGER - Duracion de la llamada en milisegundos
--     p_FechaEjecucion TIMESTAMPTZ - Fecha y hora de la busqueda
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_ConsultaRegistrar"(
	p_CodigoConsultaTipo TEXT
	,p_CodigoPreset TEXT
	,p_CuerpoSolicitud JSONB
	,p_RespuestaJson JSONB
	,p_DuracionMs INTEGER
	,p_FechaEjecucion TIMESTAMPTZ
	,p_Usuario TEXT
)
RETURNS TABLE ("IdConsulta" INTEGER)
LANGUAGE plpgsql
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
	v_IdConsulta INTEGER;
	v_IdConsultaTipo INTEGER;
	v_CodigoProveedor TEXT;
	v_IdConsultaParametro INTEGER;
	v_Parametro RECORD;
BEGIN
	SELECT CT."Id", PV."Codigo"
	INTO v_IdConsultaTipo, v_CodigoProveedor
	FROM scr."T_ConsultaTipo" CT
		INNER JOIN scr."T_Proveedor" PV ON PV."Id" = CT."IdProveedor"
	WHERE CT."Codigo" = p_CodigoConsultaTipo
		AND CT."Estado" = TRUE;

	IF v_IdConsultaTipo IS NULL THEN
		RAISE EXCEPTION 'Tipo de consulta no reconocido: %', p_CodigoConsultaTipo;
	END IF;

	INSERT INTO scr."T_Consulta" (
		"IdConsultaTipo"
		,"CodigoPreset"
		,"CuerpoSolicitud"
		,"RespuestaJson"
		,"ResultadoTotal"
		,"EmpresaTotal"
		,"ResultadoTruncado"
		,"EmpresaTruncada"
		,"RegistroCantidad"
		,"DuracionMs"
		,"FechaEjecucion"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		v_IdConsultaTipo
		,NULLIF(BTRIM(p_CodigoPreset), '')
		,COALESCE(p_CuerpoSolicitud, '{}'::JSONB)
		,p_RespuestaJson
		,(p_RespuestaJson->'metadata'->>'total_results')::INTEGER
		,(p_RespuestaJson->'metadata'->>'total_companies')::INTEGER
		,(p_RespuestaJson->'metadata'->>'truncated_results')::INTEGER
		,(p_RespuestaJson->'metadata'->>'truncated_companies')::INTEGER
		,scr."F_RespuestaRegistroContar"(p_RespuestaJson, v_CodigoProveedor)
		,p_DuracionMs
		,COALESCE(p_FechaEjecucion, NOW())
		,p_Usuario
		,p_Usuario
	)
	RETURNING "Id" INTO v_IdConsulta;

	/** Parametros de primer nivel y anidados un nivel (job_filters.x, tech_filters.x) */
	FOR v_Parametro IN
		SELECT P1.key AS Nombre, P1.value AS Valor
		FROM JSONB_EACH(COALESCE(p_CuerpoSolicitud, '{}'::JSONB)) AS P1
		WHERE JSONB_TYPEOF(P1.value) <> 'object'
		UNION ALL
		SELECT P1.key || '.' || P2.key, P2.value
		FROM JSONB_EACH(COALESCE(p_CuerpoSolicitud, '{}'::JSONB)) AS P1
			CROSS JOIN LATERAL JSONB_EACH(P1.value) AS P2
		WHERE JSONB_TYPEOF(P1.value) = 'object'
	LOOP
		INSERT INTO scr."T_ConsultaParametro" (
			"IdConsulta"
			,"Nombre"
			,"TipoDato"
			,"ValorJson"
			,"UsuarioCreacion"
			,"UsuarioModificacion"
		)
		VALUES (
			v_IdConsulta
			,v_Parametro.Nombre
			,JSONB_TYPEOF(v_Parametro.Valor)
			,v_Parametro.Valor
			,p_Usuario
			,p_Usuario
		)
		RETURNING "Id" INTO v_IdConsultaParametro;

		IF JSONB_TYPEOF(v_Parametro.Valor) = 'array' THEN
			INSERT INTO scr."T_ConsultaParametroValor" ("IdConsultaParametro", "Posicion", "Valor", "UsuarioCreacion", "UsuarioModificacion")
			SELECT
				v_IdConsultaParametro
				,EL.Posicion
				,CASE WHEN JSONB_TYPEOF(EL.Valor) = 'string' THEN EL.Valor #>> '{}' ELSE EL.Valor::TEXT END
				,p_Usuario
				,p_Usuario
			FROM JSONB_ARRAY_ELEMENTS(v_Parametro.Valor) WITH ORDINALITY AS EL(Valor, Posicion);
		END IF;
	END LOOP;

	RETURN QUERY SELECT v_IdConsulta;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Normaliza la respuesta cruda de una consulta en las tablas de detalle. Es reejecutable:
--              borra lo que la consulta habia generado (tablas T_Consulta*) y lo vuelve a construir.
--              Las ofertas y empresas se actualizan sin perder datos previos. Si falla, guarda el error
--              en T_Consulta.ProcesamientoError y lo devuelve, sin dejar datos a medias.
-- Modificado por: Joseph Llanque - 2026-11-30
--              Despacha segun el tipo de consulta: jobs y companies siguen la logica de TheirStack; los tipos
--              enrichlayer.persona, enrichlayer.empresa, crustdata.persona y crustdata.empresa normalizan
--              perfiles con F_ConsultaPerfilProcesar. Para los perfiles, OfertaCantidad es siempre 0 y
--              EmpresaCantidad es la cantidad de perfiles de empresa normalizados.
-- Parametros entrada:
--     p_IdConsulta INTEGER - Id de T_Consulta
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_ConsultaProcesar"(
	p_IdConsulta INTEGER
	,p_Usuario TEXT
)
RETURNS TABLE (
	"IdConsulta" INTEGER
	,"EsProcesada" BOOLEAN
	,"OfertaCantidad" INTEGER
	,"EmpresaCantidad" INTEGER
	,"ProcesamientoError" TEXT
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
	v_CodigoConsultaTipo TEXT;
	v_RespuestaJson JSONB;
	v_Elemento JSONB;
	v_Detalle JSONB;
	v_Posicion INTEGER;
	v_PosicionDetalle INTEGER;
	v_IdEmpresa INTEGER;
	v_IdOferta INTEGER;
	v_IdConsultaOferta INTEGER;
	v_IdConsultaEmpresa INTEGER;
	v_IdPalabraClave INTEGER;
	v_IdConfianzaNivel INTEGER;
	v_IdCoincidenciaTipo_Frase INTEGER;
	v_IdCoincidenciaTipo_Palabra INTEGER;
	v_EsTecnologia BOOLEAN;
	v_OfertaCantidad INTEGER := 0;
	v_EmpresaCantidad INTEGER := 0;
	v_Error TEXT;
	v_CodigoCoincidencia_Frase CONSTANT TEXT := 'frase';
	v_CodigoCoincidencia_Palabra CONSTANT TEXT := 'palabra';
	v_CodigoTipo_Oferta CONSTANT TEXT := 'jobs';
	v_CodigoTipo_PerfilPersona_EnrichLayer CONSTANT TEXT := 'enrichlayer.persona';
	v_CodigoTipo_PerfilEmpresa_EnrichLayer CONSTANT TEXT := 'enrichlayer.empresa';
	v_CodigoTipo_PerfilPersona_Crustdata CONSTANT TEXT := 'crustdata.persona';
	v_CodigoTipo_PerfilEmpresa_Crustdata CONSTANT TEXT := 'crustdata.empresa';
BEGIN
	SELECT CT."Codigo", C."RespuestaJson"
	INTO v_CodigoConsultaTipo, v_RespuestaJson
	FROM scr."T_Consulta" C
		INNER JOIN scr."T_ConsultaTipo" CT ON CT."Id" = C."IdConsultaTipo"
	WHERE C."Id" = p_IdConsulta
		AND C."Estado" = TRUE;

	IF v_CodigoConsultaTipo IS NULL THEN
		RAISE EXCEPTION 'No existe la consulta %', p_IdConsulta;
	END IF;

	SELECT CTI."Id" INTO v_IdCoincidenciaTipo_Frase FROM scr."T_CoincidenciaTipo" CTI WHERE CTI."Codigo" = v_CodigoCoincidencia_Frase;
	SELECT CTI."Id" INTO v_IdCoincidenciaTipo_Palabra FROM scr."T_CoincidenciaTipo" CTI WHERE CTI."Codigo" = v_CodigoCoincidencia_Palabra;

	BEGIN
		IF v_CodigoConsultaTipo IN (
			v_CodigoTipo_PerfilPersona_EnrichLayer
			,v_CodigoTipo_PerfilEmpresa_EnrichLayer
			,v_CodigoTipo_PerfilPersona_Crustdata
			,v_CodigoTipo_PerfilEmpresa_Crustdata
		) THEN
			/** ---------- Perfiles de personas y empresas (EnrichLayer y Crustdata) ---------- */
			SELECT PR."EmpresaCantidad" INTO v_EmpresaCantidad
			FROM scr."F_ConsultaPerfilProcesar"(p_IdConsulta, v_CodigoConsultaTipo, v_RespuestaJson, p_Usuario) PR;
		ELSE
			/** Limpieza de lo generado por un procesamiento anterior de esta consulta */
			DELETE FROM scr."T_ConsultaOfertaCoincidencia" COC
			USING scr."T_ConsultaOferta" CO
			WHERE COC."IdConsultaOferta" = CO."Id"
				AND CO."IdConsulta" = p_IdConsulta;
			DELETE FROM scr."T_ConsultaOferta" CO WHERE CO."IdConsulta" = p_IdConsulta;
			DELETE FROM scr."T_ConsultaEmpresaPalabraClave" CEPC
			USING scr."T_ConsultaEmpresa" CE
			WHERE CEPC."IdConsultaEmpresa" = CE."Id"
				AND CE."IdConsulta" = p_IdConsulta;
			DELETE FROM scr."T_ConsultaEmpresaOferta" CEO
			USING scr."T_ConsultaEmpresa" CE
			WHERE CEO."IdConsultaEmpresa" = CE."Id"
				AND CE."IdConsulta" = p_IdConsulta;
			DELETE FROM scr."T_ConsultaEmpresa" CE WHERE CE."IdConsulta" = p_IdConsulta;

			FOR v_Elemento, v_Posicion IN
				SELECT EL.Valor, EL.Posicion
				FROM JSONB_ARRAY_ELEMENTS(CASE WHEN JSONB_TYPEOF(v_RespuestaJson->'data') = 'array' THEN v_RespuestaJson->'data' ELSE '[]'::JSONB END) WITH ORDINALITY AS EL(Valor, Posicion)
			LOOP
				IF v_CodigoConsultaTipo = v_CodigoTipo_Oferta THEN
					/** ---------- Busqueda de ofertas ---------- */
					v_IdEmpresa := scr."F_EmpresaAsegurar"(v_Elemento->'company_object', p_Usuario);
					v_IdOferta := scr."F_OfertaAsegurar"(v_Elemento, v_IdEmpresa, p_Usuario);
					CONTINUE WHEN v_IdOferta IS NULL;
					v_OfertaCantidad := v_OfertaCantidad + 1;

					INSERT INTO scr."T_ConsultaOferta" ("IdConsulta", "IdOferta", "Posicion", "SegmentoCoincidenteJson", "UsuarioCreacion", "UsuarioModificacion")
					VALUES (p_IdConsulta, v_IdOferta, v_Posicion, CASE WHEN JSONB_TYPEOF(v_Elemento->'matching_phrase_segments') = 'object' THEN v_Elemento->'matching_phrase_segments' END, p_Usuario, p_Usuario)
					ON CONFLICT ("IdConsulta", "IdOferta") DO NOTHING
					RETURNING "Id" INTO v_IdConsultaOferta;

					IF v_IdConsultaOferta IS NOT NULL THEN
						IF JSONB_TYPEOF(v_Elemento->'matching_phrases') = 'array' THEN
							INSERT INTO scr."T_ConsultaOfertaCoincidencia" ("IdConsultaOferta", "IdCoincidenciaTipo", "Posicion", "Texto", "UsuarioCreacion", "UsuarioModificacion")
							SELECT v_IdConsultaOferta, v_IdCoincidenciaTipo_Frase, EL.Posicion, EL.Valor, p_Usuario, p_Usuario
							FROM JSONB_ARRAY_ELEMENTS_TEXT(v_Elemento->'matching_phrases') WITH ORDINALITY AS EL(Valor, Posicion);
						END IF;
						IF JSONB_TYPEOF(v_Elemento->'matching_words') = 'array' THEN
							INSERT INTO scr."T_ConsultaOfertaCoincidencia" ("IdConsultaOferta", "IdCoincidenciaTipo", "Posicion", "Texto", "UsuarioCreacion", "UsuarioModificacion")
							SELECT v_IdConsultaOferta, v_IdCoincidenciaTipo_Palabra, EL.Posicion, EL.Valor, p_Usuario, p_Usuario
							FROM JSONB_ARRAY_ELEMENTS_TEXT(v_Elemento->'matching_words') WITH ORDINALITY AS EL(Valor, Posicion);
						END IF;
					END IF;

					IF v_IdEmpresa IS NOT NULL THEN
						INSERT INTO scr."T_ConsultaEmpresa" (
							"IdConsulta"
							,"IdEmpresa"
							,"EsResultadoDirecto"
							,"OfertaTotal"
							,"Oferta30DiaCantidad"
							,"OfertaEncontradaCantidad"
							,"TecnologiaCantidad"
							,"PalabraClaveCantidad"
							,"InteresCompraTemaCantidad"
							,"UsuarioCreacion"
							,"UsuarioModificacion"
						)
						VALUES (
							p_IdConsulta
							,v_IdEmpresa
							,FALSE
							,(v_Elemento->'company_object'->>'num_jobs')::INTEGER
							,(v_Elemento->'company_object'->>'num_jobs_last_30_days')::INTEGER
							,(v_Elemento->'company_object'->>'num_jobs_found')::INTEGER
							,(v_Elemento->'company_object'->>'num_technologies')::INTEGER
							,(v_Elemento->'company_object'->>'num_keywords')::INTEGER
							,(v_Elemento->'company_object'->>'num_buying_intent_topics')::INTEGER
							,p_Usuario
							,p_Usuario
						)
						ON CONFLICT ("IdConsulta", "IdEmpresa") DO NOTHING;
					END IF;
				ELSE
					/** ---------- Busqueda de empresas ---------- */
					v_IdEmpresa := scr."F_EmpresaAsegurar"(v_Elemento, p_Usuario);
					CONTINUE WHEN v_IdEmpresa IS NULL;
					v_EmpresaCantidad := v_EmpresaCantidad + 1;

					INSERT INTO scr."T_ConsultaEmpresa" AS CE (
						"IdConsulta"
						,"IdEmpresa"
						,"Posicion"
						,"EsResultadoDirecto"
						,"OfertaTotal"
						,"Oferta30DiaCantidad"
						,"OfertaEncontradaCantidad"
						,"TecnologiaCantidad"
						,"PalabraClaveCantidad"
						,"InteresCompraTemaCantidad"
						,"UsuarioCreacion"
						,"UsuarioModificacion"
					)
					VALUES (
						p_IdConsulta
						,v_IdEmpresa
						,v_Posicion
						,TRUE
						,(v_Elemento->>'num_jobs')::INTEGER
						,(v_Elemento->>'num_jobs_last_30_days')::INTEGER
						,(v_Elemento->>'num_jobs_found')::INTEGER
						,(v_Elemento->>'num_technologies')::INTEGER
						,(v_Elemento->>'num_keywords')::INTEGER
						,(v_Elemento->>'num_buying_intent_topics')::INTEGER
						,p_Usuario
						,p_Usuario
					)
					ON CONFLICT ("IdConsulta", "IdEmpresa") DO UPDATE SET
						"Posicion" = EXCLUDED."Posicion"
						,"EsResultadoDirecto" = TRUE
					RETURNING CE."Id" INTO v_IdConsultaEmpresa;

					/** Tecnologias (technologies_found) y palabras clave (keywords_found) con sus metricas */
					FOR v_Detalle, v_EsTecnologia IN
						SELECT EL.Valor, TRUE FROM JSONB_ARRAY_ELEMENTS(CASE WHEN JSONB_TYPEOF(v_Elemento->'technologies_found') = 'array' THEN v_Elemento->'technologies_found' ELSE '[]'::JSONB END) AS EL(Valor)
						UNION ALL
						SELECT EL.Valor, FALSE FROM JSONB_ARRAY_ELEMENTS(CASE WHEN JSONB_TYPEOF(v_Elemento->'keywords_found') = 'array' THEN v_Elemento->'keywords_found' ELSE '[]'::JSONB END) AS EL(Valor)
					LOOP
						v_IdPalabraClave := scr."F_PalabraClaveDesdeObjetoAsegurar"(v_Detalle->'technology', p_Usuario);
						CONTINUE WHEN v_IdPalabraClave IS NULL;
						SELECT CN."Id" INTO v_IdConfianzaNivel FROM scr."T_ConfianzaNivel" CN WHERE CN."Codigo" = v_Detalle->>'confidence';

						INSERT INTO scr."T_ConsultaEmpresaPalabraClave" AS CEPC (
							"IdConsultaEmpresa"
							,"IdPalabraClave"
							,"EsTecnologiaEncontrada"
							,"EsPalabraClaveEncontrada"
							,"IdConfianzaNivel"
							,"OfertaCantidad"
							,"Oferta7DiaCantidad"
							,"Oferta30DiaCantidad"
							,"Oferta180DiaCantidad"
							,"PrimeraDeteccionFecha"
							,"UltimaDeteccionFecha"
							,"CategoriaRanking"
							,"CategoriaOcurrenciaRelativa"
							,"PuntajeTheirStack"
							,"UsuarioCreacion"
							,"UsuarioModificacion"
						)
						VALUES (
							v_IdConsultaEmpresa
							,v_IdPalabraClave
							,v_EsTecnologia
							,NOT v_EsTecnologia
							,v_IdConfianzaNivel
							,(v_Detalle->>'jobs')::INTEGER
							,(v_Detalle->>'jobs_last_7_days')::INTEGER
							,(v_Detalle->>'jobs_last_30_days')::INTEGER
							,(v_Detalle->>'jobs_last_180_days')::INTEGER
							,(v_Detalle->>'first_date_found')::DATE
							,(v_Detalle->>'last_date_found')::DATE
							,(v_Detalle->>'rank_within_category')::INTEGER
							,(v_Detalle->>'relative_occurrence_within_category')::NUMERIC
							,(v_Detalle->>'theirstack_score')::NUMERIC
							,p_Usuario
							,p_Usuario
						)
						ON CONFLICT ("IdConsultaEmpresa", "IdPalabraClave") DO UPDATE SET
							"EsTecnologiaEncontrada" = CEPC."EsTecnologiaEncontrada" OR EXCLUDED."EsTecnologiaEncontrada"
							,"EsPalabraClaveEncontrada" = CEPC."EsPalabraClaveEncontrada" OR EXCLUDED."EsPalabraClaveEncontrada"
							,"IdConfianzaNivel" = COALESCE(EXCLUDED."IdConfianzaNivel", CEPC."IdConfianzaNivel")
							,"OfertaCantidad" = COALESCE(EXCLUDED."OfertaCantidad", CEPC."OfertaCantidad")
							,"Oferta7DiaCantidad" = COALESCE(EXCLUDED."Oferta7DiaCantidad", CEPC."Oferta7DiaCantidad")
							,"Oferta30DiaCantidad" = COALESCE(EXCLUDED."Oferta30DiaCantidad", CEPC."Oferta30DiaCantidad")
							,"Oferta180DiaCantidad" = COALESCE(EXCLUDED."Oferta180DiaCantidad", CEPC."Oferta180DiaCantidad")
							,"PrimeraDeteccionFecha" = COALESCE(EXCLUDED."PrimeraDeteccionFecha", CEPC."PrimeraDeteccionFecha")
							,"UltimaDeteccionFecha" = COALESCE(EXCLUDED."UltimaDeteccionFecha", CEPC."UltimaDeteccionFecha")
							,"CategoriaRanking" = COALESCE(EXCLUDED."CategoriaRanking", CEPC."CategoriaRanking")
							,"CategoriaOcurrenciaRelativa" = COALESCE(EXCLUDED."CategoriaOcurrenciaRelativa", CEPC."CategoriaOcurrenciaRelativa")
							,"PuntajeTheirStack" = COALESCE(EXCLUDED."PuntajeTheirStack", CEPC."PuntajeTheirStack");
					END LOOP;

					/** Ultimas ofertas relevantes de la empresa (jobs_found) */
					IF JSONB_TYPEOF(v_Elemento->'jobs_found') = 'array' THEN
						FOR v_Detalle, v_PosicionDetalle IN
							SELECT EL.Valor, EL.Posicion FROM JSONB_ARRAY_ELEMENTS(v_Elemento->'jobs_found') WITH ORDINALITY AS EL(Valor, Posicion)
						LOOP
							v_IdOferta := scr."F_OfertaAsegurar"(v_Detalle, v_IdEmpresa, p_Usuario);
							CONTINUE WHEN v_IdOferta IS NULL;
							INSERT INTO scr."T_ConsultaEmpresaOferta" ("IdConsultaEmpresa", "IdOferta", "Posicion", "UsuarioCreacion", "UsuarioModificacion")
							VALUES (v_IdConsultaEmpresa, v_IdOferta, v_PosicionDetalle, p_Usuario, p_Usuario)
							ON CONFLICT ("IdConsultaEmpresa", "IdOferta") DO NOTHING;
						END LOOP;
					END IF;
				END IF;
			END LOOP;
		END IF;

		UPDATE scr."T_Consulta" SET
			"EsProcesada" = TRUE
			,"FechaProcesamiento" = NOW()
			,"ProcesamientoError" = NULL
			,"UsuarioModificacion" = p_Usuario
			,"FechaModificacion" = NOW()
		WHERE "Id" = p_IdConsulta;
	EXCEPTION WHEN OTHERS THEN
		v_Error := SQLERRM;
		v_OfertaCantidad := 0;
		v_EmpresaCantidad := 0;
	END;

	IF v_Error IS NOT NULL THEN
		UPDATE scr."T_Consulta" SET
			"EsProcesada" = FALSE
			,"FechaProcesamiento" = NOW()
			,"ProcesamientoError" = v_Error
			,"UsuarioModificacion" = p_Usuario
			,"FechaModificacion" = NOW()
		WHERE "Id" = p_IdConsulta;
	END IF;

	RETURN QUERY SELECT p_IdConsulta, v_Error IS NULL, v_OfertaCantidad, v_EmpresaCantidad, v_Error;
END;
$$;

/** ==================== Seguridad ==================== */
/** RLS activo y sin politicas: anon y authenticated no ven nada; service_role omite RLS. */
DO $$
DECLARE
	v_Tabla record;
BEGIN
	FOR v_Tabla IN SELECT tablename FROM pg_tables WHERE schemaname = 'scr'
	LOOP
		EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', 'scr', v_Tabla.tablename);
	END LOOP;
END
$$;

REVOKE ALL ON SCHEMA scr FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA scr FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA scr FROM PUBLIC;
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
		EXECUTE 'REVOKE ALL ON SCHEMA scr FROM anon, authenticated';
		EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA scr FROM anon, authenticated';
		EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA scr FROM anon, authenticated';
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
		EXECUTE 'GRANT USAGE ON SCHEMA scr TO service_role';
		EXECUTE 'GRANT ALL ON ALL TABLES IN SCHEMA scr TO service_role';
		EXECUTE 'GRANT ALL ON ALL SEQUENCES IN SCHEMA scr TO service_role';
		EXECUTE 'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA scr TO service_role';
	END IF;
END
$$;

/** Para invocar las funciones por la API de datos, agrega "scr" en Project Settings > Data API > Exposed schemas. */
