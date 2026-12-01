/*
	Base de Datos: Supabase - proyecto de pruebas Integra Scraping Test (PostgreSQL)
	Objeto: esquema scr - modulo de lotes de enriquecimiento de perfiles (8 tablas nuevas, 1 vista nueva, 14 funciones nuevas)
	Tipo de Cambio: CREATE TABLE / CREATE VIEW / CREATE FUNCTION - Migracion incremental
	Autor: Joseph Llanque
	Fecha: 2026-12-01
	Requerimiento: Integra Scraping Test - Lotes de enriquecimiento de perfiles (cascada por proveedor)
	Descripcion: Extiende el esquema scr (que ya tiene el modulo de perfiles) sin tocar sus tablas ni sus datos:
		1. Catalogos T_LoteEnriquecimientoEstado, T_EnriquecimientoMetodo, T_EnriquecimientoResultado y
		   T_LoteEnriquecimientoSegmento (los tres primeros con datos iniciales).
		2. T_LoteEnriquecimiento (el lote), T_LoteEnriquecimientoRegistro (cada lead: solo la clave de Integra y banderas),
		   T_LoteEnriquecimientoIntento (cada llamada de la cascada) y T_LoteEnriquecimientoResultado (resultado final
		   por registro y proveedor). Intentos y resultados guardan la consulta cruda y el perfil de persona que produjeron.
		3. Funciones SP_LoteEnriquecimiento* de escritura y lectura (API de datos) y la vista
		   V_LoteEnriquecimientoResultadoDetalle (sin nombres ni datos de contacto).
		4. RLS en las tablas nuevas y EXECUTE solo para service_role.
		Nunca se guardan celulares, correos ni nombres de los leads.

	Es reejecutable: todo usa IF NOT EXISTS, ON CONFLICT DO NOTHING o CREATE OR REPLACE.
	Este archivo se genera con db/generador (node generate-alter-lote.mjs functions_lote.sql <salida>); no editarlo a mano.
	Aplicar despues de supabase_scr_Perfiles_Alter.sql (usa T_Proveedor, T_Consulta, T_Pais y T_PerfilPersona).

	Rollback (en este orden; borra los lotes guardados):
		DROP VIEW IF EXISTS scr."V_LoteEnriquecimientoResultadoDetalle";
		DROP FUNCTION IF EXISTS scr."F_ProveedorObtenerId"(TEXT);
		DROP FUNCTION IF EXISTS scr."F_EnriquecimientoMetodoObtenerId"(TEXT);
		DROP FUNCTION IF EXISTS scr."F_EnriquecimientoResultadoObtenerId"(TEXT);
		DROP FUNCTION IF EXISTS scr."F_LoteEnriquecimientoEstadoObtenerId"(TEXT);
		DROP FUNCTION IF EXISTS scr."F_ConsultaPerfilPersonaObtenerId"(INTEGER);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoRegistrar"(TEXT, BOOLEAN, JSONB, JSONB, TEXT);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoIntentoRegistrar"(INTEGER, TEXT, TEXT, TEXT, INTEGER, INTEGER, NUMERIC, NUMERIC, BOOLEAN, INTEGER, INTEGER, TEXT, INTEGER, TEXT, TEXT);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoResultadoRegistrar"(INTEGER, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, INTEGER, TEXT, BOOLEAN, TEXT);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoEstadoActualizar"(INTEGER, TEXT, TEXT);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoListar"(TIMESTAMPTZ);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoObtener"(INTEGER);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoRegistroListar"(INTEGER);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoResultadoListar"(INTEGER);
		DROP FUNCTION IF EXISTS scr."SP_LoteEnriquecimientoIntentoListar"(INTEGER);
		DROP TABLE IF EXISTS scr."T_LoteEnriquecimientoResultado";
		DROP TABLE IF EXISTS scr."T_LoteEnriquecimientoIntento";
		DROP TABLE IF EXISTS scr."T_LoteEnriquecimientoRegistro";
		DROP TABLE IF EXISTS scr."T_LoteEnriquecimiento";
		DROP TABLE IF EXISTS scr."T_LoteEnriquecimientoSegmento";
		DROP TABLE IF EXISTS scr."T_EnriquecimientoResultado";
		DROP TABLE IF EXISTS scr."T_EnriquecimientoMetodo";
		DROP TABLE IF EXISTS scr."T_LoteEnriquecimientoEstado";
*/

CREATE SCHEMA IF NOT EXISTS scr;

/** ==================== Tablas nuevas ==================== */

CREATE TABLE IF NOT EXISTS scr."T_LoteEnriquecimientoEstado"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(20) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_LoteEnriquecimientoEstado" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_LoteEnriquecimientoEstado_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_EnriquecimientoMetodo"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(20) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	,"Posicion" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_EnriquecimientoMetodo" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_EnriquecimientoMetodo_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_EnriquecimientoResultado"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(20) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	,"EsCoincidencia" boolean NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_EnriquecimientoResultado" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_EnriquecimientoResultado_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_LoteEnriquecimientoSegmento"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Nombre" varchar(60) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_LoteEnriquecimientoSegmento" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_LoteEnriquecimientoSegmento_Nombre" UNIQUE ("Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_LoteEnriquecimiento"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Nombre" varchar(80) NOT NULL
	,"IdLoteEnriquecimientoEstado" integer NOT NULL
	,"EsSimulacion" boolean NOT NULL
	,"RegistroCantidad" integer NOT NULL DEFAULT 0
	,"ConfiguracionJson" jsonb NOT NULL DEFAULT '{}'::jsonb
	,"FechaInicio" timestamptz NULL
	,"FechaFin" timestamptz NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_LoteEnriquecimiento" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimiento_IdLoteEnriquecimientoEstado" FOREIGN KEY ("IdLoteEnriquecimientoEstado") REFERENCES scr."T_LoteEnriquecimientoEstado" ("Id")
);

CREATE TABLE IF NOT EXISTS scr."T_LoteEnriquecimientoRegistro"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdLoteEnriquecimiento" integer NOT NULL
	,"IdOportunidad" integer NOT NULL
	,"IdAlumno" integer NULL
	,"IdPais" integer NULL
	,"PaisCodigo" varchar(2) NULL
	,"IdLoteEnriquecimientoSegmento" integer NULL
	,"Posicion" integer NOT NULL
	,"TieneCelular" boolean NOT NULL DEFAULT false
	,"TieneEmail" boolean NOT NULL DEFAULT false
	,"TieneNombre" boolean NOT NULL DEFAULT false
	,"TieneEmpresa" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_LoteEnriquecimientoRegistro" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoRegistro_IdLoteEnriquecimiento" FOREIGN KEY ("IdLoteEnriquecimiento") REFERENCES scr."T_LoteEnriquecimiento" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoRegistro_IdPais" FOREIGN KEY ("IdPais") REFERENCES scr."T_Pais" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoRegistro_IdLoteEnriquecimientoSegmento" FOREIGN KEY ("IdLoteEnriquecimientoSegmento") REFERENCES scr."T_LoteEnriquecimientoSegmento" ("Id")
	,CONSTRAINT "UQ_T_LoteEnriquecimientoRegistro_ClaveNatural" UNIQUE ("IdLoteEnriquecimiento", "IdOportunidad")
);

CREATE TABLE IF NOT EXISTS scr."T_LoteEnriquecimientoIntento"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdLoteEnriquecimientoRegistro" integer NOT NULL
	,"IdProveedor" integer NOT NULL
	,"IdEnriquecimientoMetodo" integer NOT NULL
	,"IdEnriquecimientoResultado" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"CandidatoCantidad" integer NOT NULL DEFAULT 0
	,"Confianza" numeric(12,4) NULL
	,"CreditoUsado" numeric(12,4) NOT NULL DEFAULT 0
	,"EsCreditoEstimado" boolean NOT NULL DEFAULT false
	,"DuracionMs" integer NULL
	,"CodigoHttp" integer NULL
	,"ErrorTexto" varchar(300) NULL
	,"IdConsulta" integer NULL
	,"IdPerfilPersona" integer NULL
	,"UrlPerfil" varchar(500) NULL
	,"FechaIntento" timestamptz NOT NULL DEFAULT now()
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_LoteEnriquecimientoIntento" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoIntento_IdLoteEnriquecimientoRegistro" FOREIGN KEY ("IdLoteEnriquecimientoRegistro") REFERENCES scr."T_LoteEnriquecimientoRegistro" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoIntento_IdProveedor" FOREIGN KEY ("IdProveedor") REFERENCES scr."T_Proveedor" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoIntento_IdEnriquecimientoMetodo" FOREIGN KEY ("IdEnriquecimientoMetodo") REFERENCES scr."T_EnriquecimientoMetodo" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoIntento_IdEnriquecimientoResultado" FOREIGN KEY ("IdEnriquecimientoResultado") REFERENCES scr."T_EnriquecimientoResultado" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoIntento_IdConsulta" FOREIGN KEY ("IdConsulta") REFERENCES scr."T_Consulta" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoIntento_IdPerfilPersona" FOREIGN KEY ("IdPerfilPersona") REFERENCES scr."T_PerfilPersona" ("Id")
);

CREATE TABLE IF NOT EXISTS scr."T_LoteEnriquecimientoResultado"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdLoteEnriquecimientoRegistro" integer NOT NULL
	,"IdProveedor" integer NOT NULL
	,"IdEnriquecimientoResultado" integer NOT NULL
	,"IdEnriquecimientoMetodo" integer NULL
	,"Confianza" numeric(12,4) NULL
	,"CreditoUsado" numeric(12,4) NOT NULL DEFAULT 0
	,"IdConsulta" integer NULL
	,"IdPerfilPersona" integer NULL
	,"UrlPerfil" varchar(500) NULL
	,"EsRevisadoManual" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_LoteEnriquecimientoResultado" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoResultado_IdLoteEnriquecimientoRegistro" FOREIGN KEY ("IdLoteEnriquecimientoRegistro") REFERENCES scr."T_LoteEnriquecimientoRegistro" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoResultado_IdProveedor" FOREIGN KEY ("IdProveedor") REFERENCES scr."T_Proveedor" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoResultado_IdEnriquecimientoResultado" FOREIGN KEY ("IdEnriquecimientoResultado") REFERENCES scr."T_EnriquecimientoResultado" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoResultado_IdEnriquecimientoMetodo" FOREIGN KEY ("IdEnriquecimientoMetodo") REFERENCES scr."T_EnriquecimientoMetodo" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoResultado_IdConsulta" FOREIGN KEY ("IdConsulta") REFERENCES scr."T_Consulta" ("Id")
	,CONSTRAINT "FK_T_LoteEnriquecimientoResultado_IdPerfilPersona" FOREIGN KEY ("IdPerfilPersona") REFERENCES scr."T_PerfilPersona" ("Id")
	,CONSTRAINT "UQ_T_LoteEnriquecimientoResultado_ClaveNatural" UNIQUE ("IdLoteEnriquecimientoRegistro", "IdProveedor")
);

/** ==================== Indices ==================== */

CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimiento_IdLoteEnriquecimientoEstado" ON scr."T_LoteEnriquecimiento" ("IdLoteEnriquecimientoEstado");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoRegistro_IdPais" ON scr."T_LoteEnriquecimientoRegistro" ("IdPais");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoRegistro_IdLoteEnriquecimientoSegmento" ON scr."T_LoteEnriquecimientoRegistro" ("IdLoteEnriquecimientoSegmento");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoRegistro_IdOportunidad" ON scr."T_LoteEnriquecimientoRegistro" ("IdOportunidad");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoIntento_IdLoteEnriquecimientoRegistro" ON scr."T_LoteEnriquecimientoIntento" ("IdLoteEnriquecimientoRegistro");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoIntento_IdProveedor" ON scr."T_LoteEnriquecimientoIntento" ("IdProveedor");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoIntento_IdEnriquecimientoMetodo" ON scr."T_LoteEnriquecimientoIntento" ("IdEnriquecimientoMetodo");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoIntento_IdEnriquecimientoResultado" ON scr."T_LoteEnriquecimientoIntento" ("IdEnriquecimientoResultado");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoIntento_IdConsulta" ON scr."T_LoteEnriquecimientoIntento" ("IdConsulta");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoIntento_IdPerfilPersona" ON scr."T_LoteEnriquecimientoIntento" ("IdPerfilPersona");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoResultado_IdProveedor" ON scr."T_LoteEnriquecimientoResultado" ("IdProveedor");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoResultado_IdEnriquecimientoResultado" ON scr."T_LoteEnriquecimientoResultado" ("IdEnriquecimientoResultado");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoResultado_IdEnriquecimientoMetodo" ON scr."T_LoteEnriquecimientoResultado" ("IdEnriquecimientoMetodo");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoResultado_IdConsulta" ON scr."T_LoteEnriquecimientoResultado" ("IdConsulta");
CREATE INDEX IF NOT EXISTS "INC_T_LoteEnriquecimientoResultado_IdPerfilPersona" ON scr."T_LoteEnriquecimientoResultado" ("IdPerfilPersona");

/** ==================== Documentacion (COMMENT ON) ==================== */

COMMENT ON TABLE scr."T_LoteEnriquecimientoEstado" IS 'Catalogo de estados de un lote de enriquecimiento de perfiles.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."Codigo" IS 'Codigo del estado: borrador, en_ejecucion, pausado, completado o cancelado.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."Nombre" IS 'Nombre del estado en espanol.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoEstado"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_EnriquecimientoMetodo" IS 'Catalogo de metodos con que se busca o se obtiene el perfil de un lead: celular, email, nombre y empresa, nombre y pais, o perfil completo.';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."Codigo" IS 'Codigo del metodo: celular, email, nombre_empresa, nombre_pais o perfil.';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."Nombre" IS 'Nombre del metodo en espanol.';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."Posicion" IS 'Orden del metodo en la cascada por defecto (1 se intenta primero).';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_EnriquecimientoMetodo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_EnriquecimientoResultado" IS 'Catalogo de resultados de un intento de enriquecimiento: encontrado, requiere revision, no encontrado, error u omitido.';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."Codigo" IS 'Codigo del resultado: encontrado, requiere_revision, no_encontrado, error u omitido.';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."Nombre" IS 'Nombre del resultado en espanol.';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."EsCoincidencia" IS 'Indica si el resultado implica que el proveedor devolvio al menos un candidato (encontrado o requiere revision).';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_EnriquecimientoResultado"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_LoteEnriquecimientoSegmento" IS 'Catalogo de segmentos (etiquetas del archivo de leads, por ejemplo la etapa o el producto) con que se agrupan los registros de un lote.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoSegmento"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoSegmento"."Nombre" IS 'Etiqueta del segmento tal como viene en la muestra cargada.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoSegmento"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoSegmento"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoSegmento"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoSegmento"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoSegmento"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoSegmento"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_LoteEnriquecimiento" IS 'Lote de enriquecimiento de perfiles: un grupo de leads de Integra que se busca en EnrichLayer y Crustdata con una cascada de metodos. No guarda celulares, correos ni nombres de los leads.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."Nombre" IS 'Nombre del lote que escribe la persona que lo ejecuta.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."IdLoteEnriquecimientoEstado" IS 'Estado del lote. Es clave foranea de T_LoteEnriquecimientoEstado.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."EsSimulacion" IS 'Indica si el lote se ejecuto en simulacion (sin llamar a los proveedores ni gastar creditos).';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."RegistroCantidad" IS 'Cantidad de registros (leads) que quedaron guardados en el lote.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."ConfiguracionJson" IS 'Configuracion con que se ejecuto el lote (modo, proveedores, metodos, topes de creditos). No contiene datos de los leads.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."FechaInicio" IS 'Fecha en que el lote paso a ejecucion por primera vez; nula mientras sea borrador.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."FechaFin" IS 'Fecha en que el lote se completo o se cancelo; nula mientras no termine.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimiento"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_LoteEnriquecimientoRegistro" IS 'Lead de un lote de enriquecimiento. Guarda solo la clave de Integra y banderas de que datos tenia el lead; nunca celular, correo ni nombre.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."IdLoteEnriquecimiento" IS 'Lote al que pertenece el registro. Es clave foranea de T_LoteEnriquecimiento.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."IdOportunidad" IS 'Id de la oportunidad en Integra (T_Oportunidad de SQL Server). No es clave foranea: la base de Integra es otra.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."IdAlumno" IS 'Id del alumno en Integra (T_Alumno de SQL Server), si el lead tiene alumno. No es clave foranea.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."IdPais" IS 'Pais del lead. Es clave foranea de T_Pais; nulo si el lead no tiene pais.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."PaisCodigo" IS 'Codigo ISO2 del pais del lead tal como llego (PE, CO o MX).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."IdLoteEnriquecimientoSegmento" IS 'Segmento del lead. Es clave foranea de T_LoteEnriquecimientoSegmento; nulo si no tiene.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."Posicion" IS 'Posicion del lead dentro del archivo cargado (empieza en 1).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."TieneCelular" IS 'Indica si el lead tenia celular (el numero no se guarda).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."TieneEmail" IS 'Indica si el lead tenia correo (el correo no se guarda).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."TieneNombre" IS 'Indica si el lead tenia nombre y apellido (no se guardan).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."TieneEmpresa" IS 'Indica si el lead tenia empresa (no se guarda).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoRegistro"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_LoteEnriquecimientoIntento" IS 'Cada llamada de la cascada a un proveedor para un registro del lote: metodo, resultado, credito gastado, duracion y la consulta y el perfil que produjo.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."IdLoteEnriquecimientoRegistro" IS 'Registro del lote. Es clave foranea de T_LoteEnriquecimientoRegistro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."IdProveedor" IS 'Proveedor consultado. Es clave foranea de T_Proveedor.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."IdEnriquecimientoMetodo" IS 'Metodo usado. Es clave foranea de T_EnriquecimientoMetodo.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."IdEnriquecimientoResultado" IS 'Resultado del intento. Es clave foranea de T_EnriquecimientoResultado.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."Posicion" IS 'Orden del intento dentro de la cascada del registro (empieza en 1).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."CandidatoCantidad" IS 'Cantidad de candidatos que devolvio el proveedor.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."Confianza" IS 'Puntaje de confianza del mejor candidato, cuando el proveedor lo informa.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."CreditoUsado" IS 'Creditos gastados por el intento.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."EsCreditoEstimado" IS 'Indica si el credito es una estimacion (el proveedor no informo el gasto real).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."DuracionMs" IS 'Duracion de la llamada en milisegundos.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."CodigoHttp" IS 'Codigo HTTP de la respuesta del proveedor.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."ErrorTexto" IS 'Mensaje de error ya enmascarado (sin correos ni numeros).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."IdConsulta" IS 'Consulta cruda que guardo la respuesta del proveedor. Es clave foranea de T_Consulta; nula si no se guardo.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."IdPerfilPersona" IS 'Perfil de persona que produjo la consulta (primer perfil de T_ConsultaPerfilPersona). Es clave foranea de T_PerfilPersona.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."UrlPerfil" IS 'Url publica del perfil encontrado.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."FechaIntento" IS 'Fecha y hora en que se registro el intento.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoIntento"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_LoteEnriquecimientoResultado" IS 'Resultado final de cada registro del lote por proveedor (una fila por registro y proveedor), incluida la revision manual.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."IdLoteEnriquecimientoRegistro" IS 'Registro del lote. Es clave foranea de T_LoteEnriquecimientoRegistro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."IdProveedor" IS 'Proveedor del resultado. Es clave foranea de T_Proveedor.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."IdEnriquecimientoResultado" IS 'Resultado final. Es clave foranea de T_EnriquecimientoResultado.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."IdEnriquecimientoMetodo" IS 'Metodo con que se obtuvo el resultado. Es clave foranea de T_EnriquecimientoMetodo; nulo si no hubo coincidencia.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."Confianza" IS 'Puntaje de confianza del resultado, cuando el proveedor lo informa.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."CreditoUsado" IS 'Creditos gastados por el proveedor en este registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."IdConsulta" IS 'Consulta cruda del perfil elegido. Es clave foranea de T_Consulta; nula si no se guardo.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."IdPerfilPersona" IS 'Perfil de persona elegido. Es clave foranea de T_PerfilPersona.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."UrlPerfil" IS 'Url publica del perfil elegido.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."EsRevisadoManual" IS 'Indica si una persona reviso y decidio el resultado.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_LoteEnriquecimientoResultado"."IdMigracion" IS 'Id de la tabla original al migrar.';

/** ==================== Datos de catalogo ==================== */

INSERT INTO scr."T_LoteEnriquecimientoEstado" ("Codigo", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('borrador', 'Borrador', 'carga.inicial', 'carga.inicial')
,	('en_ejecucion', 'En ejecucion', 'carga.inicial', 'carga.inicial')
,	('pausado', 'Pausado', 'carga.inicial', 'carga.inicial')
,	('completado', 'Completado', 'carga.inicial', 'carga.inicial')
,	('cancelado', 'Cancelado', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_EnriquecimientoMetodo" ("Codigo", "Nombre", "Posicion", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('celular', 'Busqueda por celular', '1', 'carga.inicial', 'carga.inicial')
,	('email', 'Busqueda por email', '2', 'carga.inicial', 'carga.inicial')
,	('nombre_empresa', 'Busqueda por nombre y empresa', '3', 'carga.inicial', 'carga.inicial')
,	('nombre_pais', 'Busqueda por nombre y pais', '4', 'carga.inicial', 'carga.inicial')
,	('perfil', 'Obtencion del perfil completo', '5', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_EnriquecimientoResultado" ("Codigo", "Nombre", "EsCoincidencia", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('encontrado', 'Encontrado', true, 'carga.inicial', 'carga.inicial')
,	('requiere_revision', 'Requiere revision', true, 'carga.inicial', 'carga.inicial')
,	('no_encontrado', 'No encontrado', false, 'carga.inicial', 'carga.inicial')
,	('error', 'Error', false, 'carga.inicial', 'carga.inicial')
,	('omitido', 'Omitido', false, 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

/** ==================== Lotes de enriquecimiento de perfiles ==================== */
/** Funciones auxiliares, procedimientos de escritura y lectura (API de datos) y vista de analisis del modulo de lotes. */
/** Nunca se guardan celulares, correos ni nombres de los leads: solo la clave de Integra y banderas. */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Devuelve el Id de un proveedor activo por su codigo. Lanza un error si el codigo no existe.
-- Parametros entrada:
--     p_Codigo TEXT - Codigo del proveedor (theirstack, enrichlayer o crustdata)
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_ProveedorObtenerId"(
	p_Codigo TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
	v_IdProveedor INTEGER;
BEGIN
	SELECT PV."Id" INTO v_IdProveedor
	FROM scr."T_Proveedor" PV
	WHERE PV."Codigo" = p_Codigo
		AND PV."Estado" = TRUE;

	IF v_IdProveedor IS NULL THEN
		RAISE EXCEPTION 'Proveedor no reconocido: %', COALESCE(p_Codigo, 'NULL');
	END IF;

	RETURN v_IdProveedor;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Devuelve el Id de un metodo de enriquecimiento activo por su codigo. Lanza un error si no existe.
-- Parametros entrada:
--     p_Codigo TEXT - Codigo del metodo (celular, email, nombre_empresa, nombre_pais o perfil)
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_EnriquecimientoMetodoObtenerId"(
	p_Codigo TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
	v_IdMetodo INTEGER;
BEGIN
	SELECT EM."Id" INTO v_IdMetodo
	FROM scr."T_EnriquecimientoMetodo" EM
	WHERE EM."Codigo" = p_Codigo
		AND EM."Estado" = TRUE;

	IF v_IdMetodo IS NULL THEN
		RAISE EXCEPTION 'Metodo de enriquecimiento no reconocido: %', COALESCE(p_Codigo, 'NULL');
	END IF;

	RETURN v_IdMetodo;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Devuelve el Id de un resultado de enriquecimiento activo por su codigo. Lanza un error si no existe.
-- Parametros entrada:
--     p_Codigo TEXT - Codigo del resultado (encontrado, requiere_revision, no_encontrado, error u omitido)
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_EnriquecimientoResultadoObtenerId"(
	p_Codigo TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
	v_IdResultado INTEGER;
BEGIN
	SELECT ER."Id" INTO v_IdResultado
	FROM scr."T_EnriquecimientoResultado" ER
	WHERE ER."Codigo" = p_Codigo
		AND ER."Estado" = TRUE;

	IF v_IdResultado IS NULL THEN
		RAISE EXCEPTION 'Resultado de enriquecimiento no reconocido: %', COALESCE(p_Codigo, 'NULL');
	END IF;

	RETURN v_IdResultado;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Devuelve el Id de un estado de lote activo por su codigo. Lanza un error si no existe.
-- Parametros entrada:
--     p_Codigo TEXT - Codigo del estado (borrador, en_ejecucion, pausado, completado o cancelado)
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_LoteEnriquecimientoEstadoObtenerId"(
	p_Codigo TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
	v_IdEstado INTEGER;
BEGIN
	SELECT LE."Id" INTO v_IdEstado
	FROM scr."T_LoteEnriquecimientoEstado" LE
	WHERE LE."Codigo" = p_Codigo
		AND LE."Estado" = TRUE;

	IF v_IdEstado IS NULL THEN
		RAISE EXCEPTION 'Estado de lote no reconocido: %', COALESCE(p_Codigo, 'NULL');
	END IF;

	RETURN v_IdEstado;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Devuelve el Id del perfil de persona que produjo una consulta: el perfil de T_ConsultaPerfilPersona
--              en la primera posicion. Es determinista (no depende de un orden) y devuelve NULL si la consulta
--              no genero perfiles de persona o no existe.
-- Parametros entrada:
--     p_IdConsulta INTEGER - Id de T_Consulta; NULL devuelve NULL
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_ConsultaPerfilPersonaObtenerId"(
	p_IdConsulta INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
	v_IdPerfilPersona INTEGER;
	v_Posicion_Primera CONSTANT INTEGER := 1;
BEGIN
	IF p_IdConsulta IS NULL THEN
		RETURN NULL;
	END IF;

	SELECT CPP."IdPerfilPersona" INTO v_IdPerfilPersona
	FROM scr."T_ConsultaPerfilPersona" CPP
	WHERE CPP."IdConsulta" = p_IdConsulta
		AND CPP."Posicion" = v_Posicion_Primera
		AND CPP."Estado" = TRUE
	LIMIT 1;

	RETURN v_IdPerfilPersona;
END;
$$;

/** ==================== Procedimientos de escritura (funciones invocables por la API) ==================== */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Registra un lote de enriquecimiento en estado borrador con sus registros (leads). De cada lead solo
--              guarda la clave de Integra (IdOportunidad, IdAlumno), el pais, el segmento, la posicion y banderas de
--              que datos tenia; nunca celular, correo ni nombre. Los segmentos nuevos se agregan al catalogo.
--              Si el JSON trae el mismo IdOportunidad mas de una vez se conserva la primera aparicion y se ignoran
--              las demas; RegistroCantidad cuenta solo los registros guardados. Devuelve una fila por registro.
-- Parametros entrada:
--     p_Nombre TEXT - Nombre del lote (hasta 80 caracteres)
--     p_EsSimulacion BOOLEAN - Indica si el lote es una simulacion
--     p_ConfiguracionJson JSONB - Configuracion de la ejecucion (objeto JSON sin datos de leads); NULL equivale a {}
--     p_RegistrosJson JSONB - Arreglo de {idOportunidad, idAlumno, pais, segmento, posicion, tieneCelular,
--                             tieneEmail, tieneNombre, tieneEmpresa}
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoRegistrar"(
	p_Nombre TEXT
	,p_EsSimulacion BOOLEAN
	,p_ConfiguracionJson JSONB
	,p_RegistrosJson JSONB
	,p_Usuario TEXT
)
RETURNS TABLE (
	"IdLoteEnriquecimiento" INTEGER
	,"IdLoteEnriquecimientoRegistro" INTEGER
	,"IdOportunidad" INTEGER
	,"Posicion" INTEGER
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
	v_IdLote INTEGER;
	v_IdEstado INTEGER;
	v_RegistroCantidad INTEGER;
	v_FilaCantidad INTEGER;
	v_IdPais INTEGER;
	v_IdSegmento INTEGER;
	v_PaisCodigo TEXT;
	v_Pais RECORD;
	v_Elemento RECORD;
	v_Estado_Borrador CONSTANT TEXT := 'borrador';
	v_Nombre_LongitudMaxima CONSTANT INTEGER := 80;
	v_Segmento_LongitudMaxima CONSTANT INTEGER := 60;
	v_CodigoIso2_Longitud CONSTANT INTEGER := 2;
	v_Usuario_LongitudMaxima CONSTANT INTEGER := 50;
	v_TipoJson_Objeto CONSTANT TEXT := 'object';
	v_TipoJson_Arreglo CONSTANT TEXT := 'array';
	v_TipoJson_Numero CONSTANT TEXT := 'number';
	v_Cantidad_Minima CONSTANT INTEGER := 0;
	v_Falso CONSTANT BOOLEAN := FALSE;
BEGIN
	IF NULLIF(BTRIM(p_Nombre), '') IS NULL THEN
		RAISE EXCEPTION 'El nombre del lote es obligatorio.';
	END IF;
	IF CHAR_LENGTH(BTRIM(p_Nombre)) > v_Nombre_LongitudMaxima THEN
		RAISE EXCEPTION 'El nombre del lote no puede superar % caracteres.', v_Nombre_LongitudMaxima;
	END IF;
	IF p_EsSimulacion IS NULL THEN
		RAISE EXCEPTION 'Debe indicar si el lote es una simulacion.';
	END IF;
	IF NULLIF(BTRIM(p_Usuario), '') IS NULL OR CHAR_LENGTH(p_Usuario) > v_Usuario_LongitudMaxima THEN
		RAISE EXCEPTION 'El usuario de auditoria es obligatorio y no puede superar % caracteres.', v_Usuario_LongitudMaxima;
	END IF;
	IF p_ConfiguracionJson IS NOT NULL AND JSONB_TYPEOF(p_ConfiguracionJson) <> v_TipoJson_Objeto THEN
		RAISE EXCEPTION 'La configuracion del lote debe ser un objeto JSON.';
	END IF;
	IF JSONB_TYPEOF(p_RegistrosJson) IS DISTINCT FROM v_TipoJson_Arreglo OR JSONB_ARRAY_LENGTH(p_RegistrosJson) <= v_Cantidad_Minima THEN
		RAISE EXCEPTION 'Los registros del lote deben ser un arreglo JSON con al menos un elemento.';
	END IF;
	IF EXISTS (
		SELECT 1
		FROM JSONB_ARRAY_ELEMENTS(p_RegistrosJson) AS EL(Valor)
		WHERE JSONB_TYPEOF(EL.Valor) IS DISTINCT FROM v_TipoJson_Objeto
			OR JSONB_TYPEOF(EL.Valor->'idOportunidad') IS DISTINCT FROM v_TipoJson_Numero
	) THEN
		RAISE EXCEPTION 'Cada registro del lote debe ser un objeto con idOportunidad numerico.';
	END IF;

	v_IdEstado := scr."F_LoteEnriquecimientoEstadoObtenerId"(v_Estado_Borrador);

	INSERT INTO scr."T_LoteEnriquecimiento" (
		"Nombre"
		,"IdLoteEnriquecimientoEstado"
		,"EsSimulacion"
		,"ConfiguracionJson"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Nombre)
		,v_IdEstado
		,p_EsSimulacion
		,COALESCE(p_ConfiguracionJson, '{}'::JSONB)
		,p_Usuario
		,p_Usuario
	)
	RETURNING "Id" INTO v_IdLote;

	/** Segmentos nuevos al catalogo (las etiquetas vienen de la muestra cargada) */
	INSERT INTO scr."T_LoteEnriquecimientoSegmento" ("Nombre", "UsuarioCreacion", "UsuarioModificacion")
	SELECT
		LEFT(BTRIM(EL.Valor->>'segmento'), v_Segmento_LongitudMaxima)
		,p_Usuario
		,p_Usuario
	FROM JSONB_ARRAY_ELEMENTS(p_RegistrosJson) AS EL(Valor)
	WHERE NULLIF(BTRIM(EL.Valor->>'segmento'), '') IS NOT NULL
	ON CONFLICT ("Nombre") DO NOTHING;

	/** Paises nuevos al catalogo, con el mismo helper que usa el resto del esquema */
	FOR v_Pais IN
		SELECT DISTINCT UPPER(BTRIM(EL.Valor->>'pais')) AS Codigo
		FROM JSONB_ARRAY_ELEMENTS(p_RegistrosJson) AS EL(Valor)
		WHERE CHAR_LENGTH(BTRIM(EL.Valor->>'pais')) = v_CodigoIso2_Longitud
	LOOP
		PERFORM scr."F_PaisAsegurar"(v_Pais.Codigo, NULL, p_Usuario);
	END LOOP;

	/** Registros en el orden del arreglo: ante un IdOportunidad repetido se conserva el primero (el resto no inserta nada) */
	v_RegistroCantidad := v_Cantidad_Minima;
	FOR v_Elemento IN
		SELECT EL.Valor, EL.Orden
		FROM JSONB_ARRAY_ELEMENTS(p_RegistrosJson) WITH ORDINALITY AS EL(Valor, Orden)
	LOOP
		v_PaisCodigo := CASE
			WHEN CHAR_LENGTH(BTRIM(v_Elemento.Valor->>'pais')) = v_CodigoIso2_Longitud THEN UPPER(BTRIM(v_Elemento.Valor->>'pais'))
			ELSE NULL
		END;
		v_IdPais := NULL;
		v_IdSegmento := NULL;

		IF v_PaisCodigo IS NOT NULL THEN
			SELECT P."Id" INTO v_IdPais
			FROM scr."T_Pais" P
			WHERE P."CodigoIso2" = v_PaisCodigo;
		END IF;
		IF NULLIF(BTRIM(v_Elemento.Valor->>'segmento'), '') IS NOT NULL THEN
			SELECT S."Id" INTO v_IdSegmento
			FROM scr."T_LoteEnriquecimientoSegmento" S
			WHERE S."Nombre" = LEFT(BTRIM(v_Elemento.Valor->>'segmento'), v_Segmento_LongitudMaxima);
		END IF;

		INSERT INTO scr."T_LoteEnriquecimientoRegistro" (
			"IdLoteEnriquecimiento"
			,"IdOportunidad"
			,"IdAlumno"
			,"IdPais"
			,"PaisCodigo"
			,"IdLoteEnriquecimientoSegmento"
			,"Posicion"
			,"TieneCelular"
			,"TieneEmail"
			,"TieneNombre"
			,"TieneEmpresa"
			,"UsuarioCreacion"
			,"UsuarioModificacion"
		)
		VALUES (
			v_IdLote
			,(v_Elemento.Valor->>'idOportunidad')::INTEGER
			,(NULLIF(v_Elemento.Valor->>'idAlumno', ''))::INTEGER
			,v_IdPais
			,v_PaisCodigo
			,v_IdSegmento
			,COALESCE((NULLIF(v_Elemento.Valor->>'posicion', ''))::INTEGER, v_Elemento.Orden::INTEGER)
			,COALESCE((NULLIF(v_Elemento.Valor->>'tieneCelular', ''))::BOOLEAN, v_Falso)
			,COALESCE((NULLIF(v_Elemento.Valor->>'tieneEmail', ''))::BOOLEAN, v_Falso)
			,COALESCE((NULLIF(v_Elemento.Valor->>'tieneNombre', ''))::BOOLEAN, v_Falso)
			,COALESCE((NULLIF(v_Elemento.Valor->>'tieneEmpresa', ''))::BOOLEAN, v_Falso)
			,p_Usuario
			,p_Usuario
		)
		ON CONFLICT ("IdLoteEnriquecimiento", "IdOportunidad") DO NOTHING;

		GET DIAGNOSTICS v_FilaCantidad = ROW_COUNT;
		v_RegistroCantidad := v_RegistroCantidad + v_FilaCantidad;
	END LOOP;

	UPDATE scr."T_LoteEnriquecimiento" LE SET
		"RegistroCantidad" = v_RegistroCantidad
	WHERE LE."Id" = v_IdLote;

	RETURN QUERY
	SELECT
		R."IdLoteEnriquecimiento"
		,R."Id"
		,R."IdOportunidad"
		,R."Posicion"
	FROM scr."T_LoteEnriquecimientoRegistro" R
	WHERE R."IdLoteEnriquecimiento" = v_IdLote
		AND R."Estado" = TRUE;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Registra un intento de la cascada (una llamada a un proveedor con un metodo) para un registro del
--              lote. Si se informa la consulta cruda que guardo la respuesta, guarda tambien el perfil de persona
--              que produjo (primer perfil de T_ConsultaPerfilPersona; NULL si aun no se proceso o no hubo perfil).
--              Lanza un error si el registro, la consulta, el proveedor, el metodo o el resultado no existen.
-- Parametros entrada:
--     p_IdLoteEnriquecimientoRegistro INTEGER - Id de T_LoteEnriquecimientoRegistro
--     p_CodigoProveedor TEXT - enrichlayer o crustdata
--     p_CodigoMetodo TEXT - celular, email, nombre_empresa, nombre_pais o perfil
--     p_CodigoResultado TEXT - encontrado, requiere_revision, no_encontrado, error u omitido
--     p_Posicion INTEGER - Orden del intento dentro de la cascada del registro (desde 1)
--     p_CandidatoCantidad INTEGER - Candidatos devueltos; NULL equivale a 0
--     p_Confianza NUMERIC - Confianza del mejor candidato; opcional
--     p_CreditoUsado NUMERIC - Creditos gastados; NULL equivale a 0
--     p_EsCreditoEstimado BOOLEAN - Indica si el credito es una estimacion; NULL equivale a falso
--     p_DuracionMs INTEGER - Duracion de la llamada en milisegundos; opcional
--     p_CodigoHttp INTEGER - Codigo HTTP de la respuesta; opcional
--     p_ErrorTexto TEXT - Mensaje de error ya enmascarado (se recorta a 300 caracteres); opcional
--     p_IdConsulta INTEGER - Id de T_Consulta con la respuesta cruda; opcional
--     p_UrlPerfil TEXT - Url publica del perfil encontrado (se recorta a 500 caracteres); opcional
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoIntentoRegistrar"(
	p_IdLoteEnriquecimientoRegistro INTEGER
	,p_CodigoProveedor TEXT
	,p_CodigoMetodo TEXT
	,p_CodigoResultado TEXT
	,p_Posicion INTEGER
	,p_CandidatoCantidad INTEGER
	,p_Confianza NUMERIC
	,p_CreditoUsado NUMERIC
	,p_EsCreditoEstimado BOOLEAN
	,p_DuracionMs INTEGER
	,p_CodigoHttp INTEGER
	,p_ErrorTexto TEXT
	,p_IdConsulta INTEGER
	,p_UrlPerfil TEXT
	,p_Usuario TEXT
)
RETURNS TABLE ("IdLoteEnriquecimientoIntento" INTEGER)
LANGUAGE plpgsql
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
	v_IdIntento INTEGER;
	v_IdProveedor INTEGER;
	v_IdMetodo INTEGER;
	v_IdResultado INTEGER;
	v_IdPerfilPersona INTEGER;
	v_Existe BOOLEAN;
	v_ErrorTexto_LongitudMaxima CONSTANT INTEGER := 300;
	v_UrlPerfil_LongitudMaxima CONSTANT INTEGER := 500;
	v_Usuario_LongitudMaxima CONSTANT INTEGER := 50;
	v_Posicion_Primera CONSTANT INTEGER := 1;
	v_Cantidad_Cero CONSTANT INTEGER := 0;
	v_Falso CONSTANT BOOLEAN := FALSE;
BEGIN
	IF NULLIF(BTRIM(p_Usuario), '') IS NULL OR CHAR_LENGTH(p_Usuario) > v_Usuario_LongitudMaxima THEN
		RAISE EXCEPTION 'El usuario de auditoria es obligatorio y no puede superar % caracteres.', v_Usuario_LongitudMaxima;
	END IF;
	IF p_Posicion IS NULL OR p_Posicion < v_Posicion_Primera THEN
		RAISE EXCEPTION 'La posicion del intento es obligatoria y empieza en %.', v_Posicion_Primera;
	END IF;

	SELECT TRUE INTO v_Existe
	FROM scr."T_LoteEnriquecimientoRegistro" R
	WHERE R."Id" = p_IdLoteEnriquecimientoRegistro
		AND R."Estado" = TRUE;
	IF v_Existe IS NULL THEN
		RAISE EXCEPTION 'Registro de lote no encontrado: %', COALESCE(p_IdLoteEnriquecimientoRegistro::TEXT, 'NULL');
	END IF;

	v_IdProveedor := scr."F_ProveedorObtenerId"(p_CodigoProveedor);
	v_IdMetodo := scr."F_EnriquecimientoMetodoObtenerId"(p_CodigoMetodo);
	v_IdResultado := scr."F_EnriquecimientoResultadoObtenerId"(p_CodigoResultado);

	IF p_IdConsulta IS NOT NULL THEN
		v_Existe := NULL;
		SELECT TRUE INTO v_Existe
		FROM scr."T_Consulta" C
		WHERE C."Id" = p_IdConsulta
			AND C."Estado" = TRUE;
		IF v_Existe IS NULL THEN
			RAISE EXCEPTION 'Consulta no encontrada: %', p_IdConsulta;
		END IF;
		v_IdPerfilPersona := scr."F_ConsultaPerfilPersonaObtenerId"(p_IdConsulta);
	END IF;

	INSERT INTO scr."T_LoteEnriquecimientoIntento" (
		"IdLoteEnriquecimientoRegistro"
		,"IdProveedor"
		,"IdEnriquecimientoMetodo"
		,"IdEnriquecimientoResultado"
		,"Posicion"
		,"CandidatoCantidad"
		,"Confianza"
		,"CreditoUsado"
		,"EsCreditoEstimado"
		,"DuracionMs"
		,"CodigoHttp"
		,"ErrorTexto"
		,"IdConsulta"
		,"IdPerfilPersona"
		,"UrlPerfil"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		p_IdLoteEnriquecimientoRegistro
		,v_IdProveedor
		,v_IdMetodo
		,v_IdResultado
		,p_Posicion
		,COALESCE(p_CandidatoCantidad, v_Cantidad_Cero)
		,p_Confianza
		,COALESCE(p_CreditoUsado, v_Cantidad_Cero)
		,COALESCE(p_EsCreditoEstimado, v_Falso)
		,p_DuracionMs
		,p_CodigoHttp
		,LEFT(NULLIF(BTRIM(p_ErrorTexto), ''), v_ErrorTexto_LongitudMaxima)
		,p_IdConsulta
		,v_IdPerfilPersona
		,LEFT(NULLIF(BTRIM(p_UrlPerfil), ''), v_UrlPerfil_LongitudMaxima)
		,p_Usuario
		,p_Usuario
	)
	RETURNING "Id" INTO v_IdIntento;

	RETURN QUERY SELECT v_IdIntento;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Registra o reemplaza el resultado final de un registro del lote para un proveedor (una fila por
--              registro y proveedor; llamarla de nuevo, por ejemplo tras una revision manual, reemplaza los valores).
--              Si se informa la consulta cruda guarda tambien el perfil de persona que produjo. Lanza un error si el
--              registro, la consulta, el proveedor, el resultado o el metodo no existen.
-- Parametros entrada:
--     p_IdLoteEnriquecimientoRegistro INTEGER - Id de T_LoteEnriquecimientoRegistro
--     p_CodigoProveedor TEXT - enrichlayer o crustdata
--     p_CodigoResultado TEXT - encontrado, requiere_revision, no_encontrado, error u omitido
--     p_CodigoMetodo TEXT - Metodo con que se obtuvo el resultado; NULL si no hubo coincidencia
--     p_Confianza NUMERIC - Confianza del resultado; opcional
--     p_CreditoUsado NUMERIC - Creditos gastados con el proveedor en este registro; NULL equivale a 0
--     p_IdConsulta INTEGER - Id de T_Consulta del perfil elegido; opcional
--     p_UrlPerfil TEXT - Url publica del perfil elegido (se recorta a 500 caracteres); opcional
--     p_EsRevisadoManual BOOLEAN - Indica si una persona decidio el resultado; NULL equivale a falso
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoResultadoRegistrar"(
	p_IdLoteEnriquecimientoRegistro INTEGER
	,p_CodigoProveedor TEXT
	,p_CodigoResultado TEXT
	,p_CodigoMetodo TEXT
	,p_Confianza NUMERIC
	,p_CreditoUsado NUMERIC
	,p_IdConsulta INTEGER
	,p_UrlPerfil TEXT
	,p_EsRevisadoManual BOOLEAN
	,p_Usuario TEXT
)
RETURNS TABLE ("IdLoteEnriquecimientoResultado" INTEGER)
LANGUAGE plpgsql
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
	v_IdResultadoFila INTEGER;
	v_IdProveedor INTEGER;
	v_IdResultado INTEGER;
	v_IdMetodo INTEGER;
	v_IdPerfilPersona INTEGER;
	v_Existe BOOLEAN;
	v_UrlPerfil_LongitudMaxima CONSTANT INTEGER := 500;
	v_Usuario_LongitudMaxima CONSTANT INTEGER := 50;
	v_Cantidad_Cero CONSTANT INTEGER := 0;
	v_Falso CONSTANT BOOLEAN := FALSE;
	v_Verdadero CONSTANT BOOLEAN := TRUE;
BEGIN
	IF NULLIF(BTRIM(p_Usuario), '') IS NULL OR CHAR_LENGTH(p_Usuario) > v_Usuario_LongitudMaxima THEN
		RAISE EXCEPTION 'El usuario de auditoria es obligatorio y no puede superar % caracteres.', v_Usuario_LongitudMaxima;
	END IF;

	SELECT TRUE INTO v_Existe
	FROM scr."T_LoteEnriquecimientoRegistro" R
	WHERE R."Id" = p_IdLoteEnriquecimientoRegistro
		AND R."Estado" = TRUE;
	IF v_Existe IS NULL THEN
		RAISE EXCEPTION 'Registro de lote no encontrado: %', COALESCE(p_IdLoteEnriquecimientoRegistro::TEXT, 'NULL');
	END IF;

	v_IdProveedor := scr."F_ProveedorObtenerId"(p_CodigoProveedor);
	v_IdResultado := scr."F_EnriquecimientoResultadoObtenerId"(p_CodigoResultado);
	IF p_CodigoMetodo IS NOT NULL THEN
		v_IdMetodo := scr."F_EnriquecimientoMetodoObtenerId"(p_CodigoMetodo);
	END IF;

	IF p_IdConsulta IS NOT NULL THEN
		v_Existe := NULL;
		SELECT TRUE INTO v_Existe
		FROM scr."T_Consulta" C
		WHERE C."Id" = p_IdConsulta
			AND C."Estado" = TRUE;
		IF v_Existe IS NULL THEN
			RAISE EXCEPTION 'Consulta no encontrada: %', p_IdConsulta;
		END IF;
		v_IdPerfilPersona := scr."F_ConsultaPerfilPersonaObtenerId"(p_IdConsulta);
	END IF;

	INSERT INTO scr."T_LoteEnriquecimientoResultado" AS LR (
		"IdLoteEnriquecimientoRegistro"
		,"IdProveedor"
		,"IdEnriquecimientoResultado"
		,"IdEnriquecimientoMetodo"
		,"Confianza"
		,"CreditoUsado"
		,"IdConsulta"
		,"IdPerfilPersona"
		,"UrlPerfil"
		,"EsRevisadoManual"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		p_IdLoteEnriquecimientoRegistro
		,v_IdProveedor
		,v_IdResultado
		,v_IdMetodo
		,p_Confianza
		,COALESCE(p_CreditoUsado, v_Cantidad_Cero)
		,p_IdConsulta
		,v_IdPerfilPersona
		,LEFT(NULLIF(BTRIM(p_UrlPerfil), ''), v_UrlPerfil_LongitudMaxima)
		,COALESCE(p_EsRevisadoManual, v_Falso)
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("IdLoteEnriquecimientoRegistro", "IdProveedor") DO UPDATE SET
		"IdEnriquecimientoResultado" = EXCLUDED."IdEnriquecimientoResultado"
		,"IdEnriquecimientoMetodo" = EXCLUDED."IdEnriquecimientoMetodo"
		,"Confianza" = EXCLUDED."Confianza"
		,"CreditoUsado" = EXCLUDED."CreditoUsado"
		,"IdConsulta" = EXCLUDED."IdConsulta"
		,"IdPerfilPersona" = EXCLUDED."IdPerfilPersona"
		,"UrlPerfil" = EXCLUDED."UrlPerfil"
		,"EsRevisadoManual" = EXCLUDED."EsRevisadoManual"
		,"Estado" = v_Verdadero
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING LR."Id" INTO v_IdResultadoFila;

	RETURN QUERY SELECT v_IdResultadoFila;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Cambia el estado de un lote. FechaInicio se fija la primera vez que pasa a en_ejecucion y no se
--              vuelve a cambiar. FechaFin se fija al pasar a completado o cancelado y se limpia si el lote
--              vuelve a borrador, en_ejecucion o pausado. Lanza un error si el lote o el estado no existen.
-- Parametros entrada:
--     p_IdLoteEnriquecimiento INTEGER - Id de T_LoteEnriquecimiento
--     p_CodigoEstado TEXT - borrador, en_ejecucion, pausado, completado o cancelado
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoEstadoActualizar"(
	p_IdLoteEnriquecimiento INTEGER
	,p_CodigoEstado TEXT
	,p_Usuario TEXT
)
RETURNS TABLE ("IdLoteEnriquecimiento" INTEGER)
LANGUAGE plpgsql
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
	v_IdEstado INTEGER;
	v_FilaCantidad INTEGER;
	v_Fila_Ninguna CONSTANT INTEGER := 0;
	v_Estado_EnEjecucion CONSTANT TEXT := 'en_ejecucion';
	v_Estado_Completado CONSTANT TEXT := 'completado';
	v_Estado_Cancelado CONSTANT TEXT := 'cancelado';
	v_Usuario_LongitudMaxima CONSTANT INTEGER := 50;
BEGIN
	IF NULLIF(BTRIM(p_Usuario), '') IS NULL OR CHAR_LENGTH(p_Usuario) > v_Usuario_LongitudMaxima THEN
		RAISE EXCEPTION 'El usuario de auditoria es obligatorio y no puede superar % caracteres.', v_Usuario_LongitudMaxima;
	END IF;

	v_IdEstado := scr."F_LoteEnriquecimientoEstadoObtenerId"(p_CodigoEstado);

	UPDATE scr."T_LoteEnriquecimiento" LE SET
		"IdLoteEnriquecimientoEstado" = v_IdEstado
		,"FechaInicio" = CASE
			WHEN p_CodigoEstado = v_Estado_EnEjecucion AND LE."FechaInicio" IS NULL THEN NOW()
			ELSE LE."FechaInicio"
		END
		,"FechaFin" = CASE
			WHEN p_CodigoEstado IN (v_Estado_Completado, v_Estado_Cancelado) THEN NOW()
			ELSE NULL
		END
		,"UsuarioModificacion" = p_Usuario
		,"FechaModificacion" = NOW()
	WHERE LE."Id" = p_IdLoteEnriquecimiento
		AND LE."Estado" = TRUE;

	GET DIAGNOSTICS v_FilaCantidad = ROW_COUNT;
	IF v_FilaCantidad = v_Fila_Ninguna THEN
		RAISE EXCEPTION 'Lote no encontrado: %', COALESCE(p_IdLoteEnriquecimiento::TEXT, 'NULL');
	END IF;

	RETURN QUERY SELECT p_IdLoteEnriquecimiento;
END;
$$;

/** ==================== Procedimientos de lectura ==================== */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Lista los lotes activos creados desde una fecha, con su estado. No ordena: el servicio o el
--              cliente ordenan los resultados.
-- Parametros entrada:
--     p_FechaDesde TIMESTAMPTZ - Solo lotes creados desde esta fecha; NULL para todos
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoListar"(
	p_FechaDesde TIMESTAMPTZ
)
RETURNS TABLE (
	"IdLoteEnriquecimiento" INTEGER
	,"Nombre" TEXT
	,"CodigoEstado" TEXT
	,"EsSimulacion" BOOLEAN
	,"RegistroCantidad" INTEGER
	,"FechaCreacion" TIMESTAMPTZ
	,"FechaInicio" TIMESTAMPTZ
	,"FechaFin" TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
	SELECT
		LE."Id"
		,LE."Nombre"::TEXT
		,LES."Codigo"::TEXT
		,LE."EsSimulacion"
		,LE."RegistroCantidad"
		,LE."FechaCreacion"
		,LE."FechaInicio"
		,LE."FechaFin"
	FROM scr."T_LoteEnriquecimiento" LE
		INNER JOIN scr."T_LoteEnriquecimientoEstado" LES ON LES."Id" = LE."IdLoteEnriquecimientoEstado"
	WHERE LE."Estado" = TRUE
		AND (p_FechaDesde IS NULL OR LE."FechaCreacion" >= p_FechaDesde);
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Devuelve un lote activo con su estado y la configuracion con que se ejecuto.
-- Parametros entrada:
--     p_IdLoteEnriquecimiento INTEGER - Id de T_LoteEnriquecimiento
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoObtener"(
	p_IdLoteEnriquecimiento INTEGER
)
RETURNS TABLE (
	"IdLoteEnriquecimiento" INTEGER
	,"Nombre" TEXT
	,"CodigoEstado" TEXT
	,"EsSimulacion" BOOLEAN
	,"RegistroCantidad" INTEGER
	,"FechaCreacion" TIMESTAMPTZ
	,"FechaInicio" TIMESTAMPTZ
	,"FechaFin" TIMESTAMPTZ
	,"ConfiguracionJson" JSONB
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
	SELECT
		LE."Id"
		,LE."Nombre"::TEXT
		,LES."Codigo"::TEXT
		,LE."EsSimulacion"
		,LE."RegistroCantidad"
		,LE."FechaCreacion"
		,LE."FechaInicio"
		,LE."FechaFin"
		,LE."ConfiguracionJson"
	FROM scr."T_LoteEnriquecimiento" LE
		INNER JOIN scr."T_LoteEnriquecimientoEstado" LES ON LES."Id" = LE."IdLoteEnriquecimientoEstado"
	WHERE LE."Id" = p_IdLoteEnriquecimiento
		AND LE."Estado" = TRUE;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Lista los registros activos de un lote con su pais y segmento. No ordena: el cliente ordena por Posicion.
-- Parametros entrada:
--     p_IdLoteEnriquecimiento INTEGER - Id de T_LoteEnriquecimiento
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoRegistroListar"(
	p_IdLoteEnriquecimiento INTEGER
)
RETURNS TABLE (
	"IdLoteEnriquecimientoRegistro" INTEGER
	,"IdOportunidad" INTEGER
	,"IdAlumno" INTEGER
	,"PaisCodigo" TEXT
	,"Segmento" TEXT
	,"Posicion" INTEGER
	,"TieneCelular" BOOLEAN
	,"TieneEmail" BOOLEAN
	,"TieneNombre" BOOLEAN
	,"TieneEmpresa" BOOLEAN
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
	SELECT
		R."Id"
		,R."IdOportunidad"
		,R."IdAlumno"
		,R."PaisCodigo"::TEXT
		,S."Nombre"::TEXT
		,R."Posicion"
		,R."TieneCelular"
		,R."TieneEmail"
		,R."TieneNombre"
		,R."TieneEmpresa"
	FROM scr."T_LoteEnriquecimientoRegistro" R
		LEFT JOIN scr."T_LoteEnriquecimientoSegmento" S ON S."Id" = R."IdLoteEnriquecimientoSegmento"
	WHERE R."IdLoteEnriquecimiento" = p_IdLoteEnriquecimiento
		AND R."Estado" = TRUE;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Lista los resultados finales activos de los registros de un lote, una fila por registro y proveedor.
-- Parametros entrada:
--     p_IdLoteEnriquecimiento INTEGER - Id de T_LoteEnriquecimiento
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoResultadoListar"(
	p_IdLoteEnriquecimiento INTEGER
)
RETURNS TABLE (
	"IdLoteEnriquecimientoRegistro" INTEGER
	,"CodigoProveedor" TEXT
	,"CodigoResultado" TEXT
	,"CodigoMetodo" TEXT
	,"Confianza" NUMERIC
	,"CreditoUsado" NUMERIC
	,"IdConsulta" INTEGER
	,"UrlPerfil" TEXT
	,"EsRevisadoManual" BOOLEAN
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
	SELECT
		LR."IdLoteEnriquecimientoRegistro"
		,PV."Codigo"::TEXT
		,ER."Codigo"::TEXT
		,EM."Codigo"::TEXT
		,LR."Confianza"
		,LR."CreditoUsado"
		,LR."IdConsulta"
		,LR."UrlPerfil"::TEXT
		,LR."EsRevisadoManual"
	FROM scr."T_LoteEnriquecimientoResultado" LR
		INNER JOIN scr."T_LoteEnriquecimientoRegistro" R ON R."Id" = LR."IdLoteEnriquecimientoRegistro"
		INNER JOIN scr."T_Proveedor" PV ON PV."Id" = LR."IdProveedor"
		INNER JOIN scr."T_EnriquecimientoResultado" ER ON ER."Id" = LR."IdEnriquecimientoResultado"
		LEFT JOIN scr."T_EnriquecimientoMetodo" EM ON EM."Id" = LR."IdEnriquecimientoMetodo"
	WHERE R."IdLoteEnriquecimiento" = p_IdLoteEnriquecimiento
		AND R."Estado" = TRUE
		AND LR."Estado" = TRUE;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Lista los intentos activos de la cascada de todos los registros de un lote. No ordena: el cliente
--              ordena por FechaIntento y Posicion.
-- Parametros entrada:
--     p_IdLoteEnriquecimiento INTEGER - Id de T_LoteEnriquecimiento
-- =============================================
CREATE OR REPLACE FUNCTION scr."SP_LoteEnriquecimientoIntentoListar"(
	p_IdLoteEnriquecimiento INTEGER
)
RETURNS TABLE (
	"IdLoteEnriquecimientoIntento" INTEGER
	,"IdLoteEnriquecimientoRegistro" INTEGER
	,"CodigoProveedor" TEXT
	,"CodigoMetodo" TEXT
	,"CodigoResultado" TEXT
	,"Posicion" INTEGER
	,"CandidatoCantidad" INTEGER
	,"Confianza" NUMERIC
	,"CreditoUsado" NUMERIC
	,"EsCreditoEstimado" BOOLEAN
	,"DuracionMs" INTEGER
	,"CodigoHttp" INTEGER
	,"ErrorTexto" TEXT
	,"IdConsulta" INTEGER
	,"UrlPerfil" TEXT
	,"FechaIntento" TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
	SELECT
		LI."Id"
		,LI."IdLoteEnriquecimientoRegistro"
		,PV."Codigo"::TEXT
		,EM."Codigo"::TEXT
		,ER."Codigo"::TEXT
		,LI."Posicion"
		,LI."CandidatoCantidad"
		,LI."Confianza"
		,LI."CreditoUsado"
		,LI."EsCreditoEstimado"
		,LI."DuracionMs"
		,LI."CodigoHttp"
		,LI."ErrorTexto"::TEXT
		,LI."IdConsulta"
		,LI."UrlPerfil"::TEXT
		,LI."FechaIntento"
	FROM scr."T_LoteEnriquecimientoIntento" LI
		INNER JOIN scr."T_LoteEnriquecimientoRegistro" R ON R."Id" = LI."IdLoteEnriquecimientoRegistro"
		INNER JOIN scr."T_Proveedor" PV ON PV."Id" = LI."IdProveedor"
		INNER JOIN scr."T_EnriquecimientoMetodo" EM ON EM."Id" = LI."IdEnriquecimientoMetodo"
		INNER JOIN scr."T_EnriquecimientoResultado" ER ON ER."Id" = LI."IdEnriquecimientoResultado"
	WHERE R."IdLoteEnriquecimiento" = p_IdLoteEnriquecimiento
		AND R."Estado" = TRUE
		AND LI."Estado" = TRUE;
$$;

/** ==================== Vista de analisis de lotes ==================== */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-12-01
-- Descripcion: Resultado final de cada registro de un lote por proveedor, con el lote, el pais, el segmento, el
--              metodo y los creditos, y del perfil encontrado solo el titular, la ocupacion, la ciudad, el pais y
--              la url. No incluye nombres ni datos de contacto de los leads ni de las personas encontradas.
-- =============================================
CREATE OR REPLACE VIEW scr."V_LoteEnriquecimientoResultadoDetalle"
WITH (security_invoker = true)
AS
SELECT
	LE."Id" AS "IdLoteEnriquecimiento"
	,LE."Nombre" AS "LoteNombre"
	,LE."EsSimulacion" AS "LoteEsSimulacion"
	,LES."Codigo" AS "LoteEstadoCodigo"
	,R."Id" AS "IdLoteEnriquecimientoRegistro"
	,R."IdOportunidad"
	,R."PaisCodigo"
	,S."Nombre" AS "SegmentoNombre"
	,PV."Codigo" AS "ProveedorCodigo"
	,ER."Codigo" AS "ResultadoCodigo"
	,ER."EsCoincidencia" AS "ResultadoEsCoincidencia"
	,EM."Codigo" AS "MetodoCodigo"
	,LR."Confianza"
	,LR."CreditoUsado"
	,LR."EsRevisadoManual"
	,LR."IdConsulta"
	,LR."IdPerfilPersona"
	,PP."Titular"
	,PP."Ocupacion"
	,PP."Ciudad"
	,PP."PaisTexto"
	,COALESCE(PP."UrlPerfil", LR."UrlPerfil") AS "UrlPerfil"
FROM scr."T_LoteEnriquecimientoResultado" LR
	INNER JOIN scr."T_LoteEnriquecimientoRegistro" R ON R."Id" = LR."IdLoteEnriquecimientoRegistro" AND R."Estado" = TRUE
	INNER JOIN scr."T_LoteEnriquecimiento" LE ON LE."Id" = R."IdLoteEnriquecimiento" AND LE."Estado" = TRUE
	INNER JOIN scr."T_LoteEnriquecimientoEstado" LES ON LES."Id" = LE."IdLoteEnriquecimientoEstado"
	INNER JOIN scr."T_Proveedor" PV ON PV."Id" = LR."IdProveedor"
	INNER JOIN scr."T_EnriquecimientoResultado" ER ON ER."Id" = LR."IdEnriquecimientoResultado"
	LEFT JOIN scr."T_EnriquecimientoMetodo" EM ON EM."Id" = LR."IdEnriquecimientoMetodo"
	LEFT JOIN scr."T_LoteEnriquecimientoSegmento" S ON S."Id" = R."IdLoteEnriquecimientoSegmento"
	LEFT JOIN scr."T_PerfilPersona" PP ON PP."Id" = LR."IdPerfilPersona" AND PP."Estado" = TRUE
WHERE LR."Estado" = TRUE;

COMMENT ON VIEW scr."V_LoteEnriquecimientoResultadoDetalle" IS 'Resultado final por registro de lote y proveedor, con metodo, creditos y, del perfil encontrado, solo titular, ocupacion, ciudad, pais y url. Sin nombres ni datos de contacto.';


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
