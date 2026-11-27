/*
	Base de Datos: Supabase - proyecto de pruebas Integra Scraping Test (PostgreSQL)
	Objeto: esquema scr (41 tablas, 1 vista, funciones de carga y procesamiento)
	Tipo de Cambio: CREATE SCHEMA / CREATE TABLE / CREATE VIEW / CREATE FUNCTION - Modelo nuevo
	Autor: Joseph Llanque
	Fecha: 2026-11-27
	Requerimiento: Integra Scraping Test - Almacenamiento temporal de datos de TheirStack
	Descripcion: Guarda cada busqueda contra TheirStack en dos capas. Capa cruda: T_Consulta con la
		solicitud y la respuesta JSON completas (nada se pierde y se puede reprocesar sin gastar creditos).
		Capa normalizada: ofertas, empresas, ubicaciones, palabras clave, personas y catalogos, mas las
		tablas puente que registran que trajo cada consulta y las metricas de ese momento.

	Uso:
		1. SELECT * FROM scr."SP_ConsultaRegistrar"(...)  -> guarda la capa cruda y devuelve el Id.
		2. SELECT * FROM scr."SP_ConsultaProcesar"(Id, Usuario) -> normaliza (reejecutable).
		Por la API de datos (POST /rest/v1/rpc/SP_ConsultaRegistrar con Content-Profile: scr) las claves
		del JSON van en minusculas: p_codigoconsultatipo, p_cuerposolicitud, p_idconsulta, p_usuario, etc.
		(PostgreSQL guarda en minusculas los nombres de parametros declarados sin comillas).

	Este archivo se genera con db/generador (node generate.mjs functions.sql <salida>); no editarlo a mano.

	Adaptacion del estandar BSG (SQL Server) a PostgreSQL:
		- [schema].[T_Tabla] -> scr."T_Tabla". Los nombres PascalCase van SIEMPRE entre comillas dobles.
		- Schema propio (scr); nunca public (equivalente a nunca dbo).
		- IDENTITY(1,1) -> GENERATED ALWAYS AS IDENTITY; bit -> boolean; datetime -> timestamptz.
		- sp_addextendedproperty -> COMMENT ON TABLE / COLUMN.
		- RowVersion (timestamp) no existe en PostgreSQL: la columna de sistema xmin cumple esa funcion.
		- COLLATE Modern_Spanish_CI_AS no aplica; se usa la intercalacion de la base.
		- IF de existencia + PRINT -> CREATE ... IF NOT EXISTS (PostgreSQL emite NOTICE si ya existe).
		- Restricciones con nombre dentro del CREATE TABLE para que el script sea reejecutable.
		- SP -> FUNCTION (PostgREST solo invoca funciones). Parametros @Campo -> p_Campo.
		- Sin BOM: el editor SQL de Supabase y psql no lo eliminan.

	Seguridad: RLS activo en todas las tablas y sin politicas; solo service_role (servidor) lee y escribe.

	Rollback:
	DROP SCHEMA scr CASCADE;
*/

CREATE SCHEMA IF NOT EXISTS scr;
COMMENT ON SCHEMA scr IS 'Integra Scraping Test: datos obtenidos de TheirStack (capa cruda y normalizada).';

/** ==================== Tablas ==================== */

CREATE TABLE IF NOT EXISTS scr."T_ConsultaTipo"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(20) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	,"Endpoint" varchar(100) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaTipo" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_ConsultaTipo_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_PuestoNivel"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(30) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PuestoNivel" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_PuestoNivel_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_EmpleoTipo"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(30) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_EmpleoTipo" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_EmpleoTipo_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_SalarioPeriodo"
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
	,CONSTRAINT "PK_T_SalarioPeriodo" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_SalarioPeriodo_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_FinanciamientoEtapa"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(40) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_FinanciamientoEtapa" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_FinanciamientoEtapa_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_UbicacionTipo"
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
	,CONSTRAINT "PK_T_UbicacionTipo" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_UbicacionTipo_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_ConfianzaNivel"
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
	,CONSTRAINT "PK_T_ConfianzaNivel" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_ConfianzaNivel_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_CoincidenciaTipo"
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
	,CONSTRAINT "PK_T_CoincidenciaTipo" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_CoincidenciaTipo_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_PalabraClaveTipo"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(60) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PalabraClaveTipo" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_PalabraClaveTipo_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_PalabraClaveCategoria"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Slug" varchar(150) NOT NULL
	,"Nombre" varchar(200) NULL
	,"IdPalabraClaveCategoria_Padre" integer NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PalabraClaveCategoria" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PalabraClaveCategoria_IdPalabraClaveCategoria_Padre" FOREIGN KEY ("IdPalabraClaveCategoria_Padre") REFERENCES scr."T_PalabraClaveCategoria" ("Id")
	,CONSTRAINT "UQ_T_PalabraClaveCategoria_Slug" UNIQUE ("Slug")
);

CREATE TABLE IF NOT EXISTS scr."T_PalabraClave"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Slug" varchar(150) NOT NULL
	,"Nombre" varchar(200) NULL
	,"IdPalabraClaveTipo" integer NULL
	,"IdPalabraClaveCategoria" integer NULL
	,"LogoUrl" varchar(500) NULL
	,"LogoMiniaturaUrl" varchar(500) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_PalabraClave" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_PalabraClave_IdPalabraClaveTipo" FOREIGN KEY ("IdPalabraClaveTipo") REFERENCES scr."T_PalabraClaveTipo" ("Id")
	,CONSTRAINT "FK_T_PalabraClave_IdPalabraClaveCategoria" FOREIGN KEY ("IdPalabraClaveCategoria") REFERENCES scr."T_PalabraClaveCategoria" ("Id")
	,CONSTRAINT "UQ_T_PalabraClave_Slug" UNIQUE ("Slug")
);

CREATE TABLE IF NOT EXISTS scr."T_Continente"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(20) NOT NULL
	,"Nombre" varchar(100) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Continente" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Continente_Codigo" UNIQUE ("Codigo")
);

CREATE TABLE IF NOT EXISTS scr."T_Pais"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"CodigoIso2" varchar(2) NOT NULL
	,"Nombre" varchar(150) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Pais" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Pais_CodigoIso2" UNIQUE ("CodigoIso2")
);

CREATE TABLE IF NOT EXISTS scr."T_Industria"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Nombre" varchar(200) NOT NULL
	,"CodigoLinkedin" integer NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Industria" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Industria_Nombre" UNIQUE ("Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_Plataforma"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Dominio" varchar(200) NOT NULL
	,"Nombre" varchar(100) NULL
	,"EsAts" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Plataforma" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Plataforma_Dominio" UNIQUE ("Dominio")
);

CREATE TABLE IF NOT EXISTS scr."T_Ubicacion"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdGeoname" integer NULL
	,"Nombre" varchar(200) NULL
	,"IdUbicacionTipo" integer NULL
	,"CodigoCaracteristica" varchar(20) NULL
	,"IdPais" integer NULL
	,"Admin1Nombre" varchar(200) NULL
	,"Admin1Codigo" varchar(50) NULL
	,"Admin2Nombre" varchar(200) NULL
	,"Admin2Codigo" varchar(50) NULL
	,"IdContinente" integer NULL
	,"Latitud" double precision NULL
	,"Longitud" double precision NULL
	,"NombreVisible" varchar(300) NULL
	,"CodigoPostal" varchar(30) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Ubicacion" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_Ubicacion_IdUbicacionTipo" FOREIGN KEY ("IdUbicacionTipo") REFERENCES scr."T_UbicacionTipo" ("Id")
	,CONSTRAINT "FK_T_Ubicacion_IdPais" FOREIGN KEY ("IdPais") REFERENCES scr."T_Pais" ("Id")
	,CONSTRAINT "FK_T_Ubicacion_IdContinente" FOREIGN KEY ("IdContinente") REFERENCES scr."T_Continente" ("Id")
	,CONSTRAINT "UQ_T_Ubicacion_IdGeoname" UNIQUE ("IdGeoname")
);

CREATE TABLE IF NOT EXISTS scr."T_Inversionista"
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
	,CONSTRAINT "PK_T_Inversionista" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Inversionista_Nombre" UNIQUE ("Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_Etiqueta"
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
	,CONSTRAINT "PK_T_Etiqueta" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Etiqueta_Nombre" UNIQUE ("Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_Persona"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"NombreCompleto" varchar(300) NULL
	,"Nombre" varchar(150) NULL
	,"LinkedinUrl" varchar(500) NULL
	,"ImagenUrl" varchar(1000) NULL
	,"MiniaturaUrl" varchar(1000) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Persona" PRIMARY KEY ("Id")
	,CONSTRAINT "UQ_T_Persona_LinkedinUrl" UNIQUE ("LinkedinUrl")
);

CREATE TABLE IF NOT EXISTS scr."T_Empresa"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdExterno" varchar(100) NOT NULL
	,"Nombre" varchar(300) NOT NULL
	,"Dominio" varchar(200) NULL
	,"Url" varchar(500) NULL
	,"UrlOrigen" varchar(200) NULL
	,"LinkedinUrl" varchar(500) NULL
	,"LinkedinId" varchar(100) NULL
	,"ApolloId" varchar(100) NULL
	,"IdIndustria" integer NULL
	,"IdPais" integer NULL
	,"Ciudad" varchar(200) NULL
	,"CodigoPostal" varchar(30) NULL
	,"EmpleadoCantidad" integer NULL
	,"EmpleadoRango" varchar(50) NULL
	,"FundacionAnio" integer NULL
	,"IngresoAnualUsd" numeric(20,2) NULL
	,"IngresoAnualTexto" varchar(50) NULL
	,"FinanciamientoTotalUsd" bigint NULL
	,"IdFinanciamientoEtapa" integer NULL
	,"UltimaRondaFecha" date NULL
	,"UltimaRondaMontoTexto" varchar(50) NULL
	,"EsAgenciaReclutamiento" boolean NULL
	,"YcLote" varchar(20) NULL
	,"BolsaSimbolo" varchar(20) NULL
	,"BolsaMercado" varchar(50) NULL
	,"RankingAlexa" integer NULL
	,"LogoUrl" varchar(1000) NULL
	,"DescripcionLarga" text NULL
	,"DescripcionSeo" text NULL
	,"TieneDatoOculto" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Empresa" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_Empresa_IdIndustria" FOREIGN KEY ("IdIndustria") REFERENCES scr."T_Industria" ("Id")
	,CONSTRAINT "FK_T_Empresa_IdPais" FOREIGN KEY ("IdPais") REFERENCES scr."T_Pais" ("Id")
	,CONSTRAINT "FK_T_Empresa_IdFinanciamientoEtapa" FOREIGN KEY ("IdFinanciamientoEtapa") REFERENCES scr."T_FinanciamientoEtapa" ("Id")
	,CONSTRAINT "UQ_T_Empresa_IdExterno" UNIQUE ("IdExterno")
);

CREATE TABLE IF NOT EXISTS scr."T_EmpresaDominio"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdEmpresa" integer NOT NULL
	,"Dominio" varchar(200) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_EmpresaDominio" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_EmpresaDominio_IdEmpresa" FOREIGN KEY ("IdEmpresa") REFERENCES scr."T_Empresa" ("Id")
	,CONSTRAINT "UQ_T_EmpresaDominio_IdEmpresa_Dominio" UNIQUE ("IdEmpresa", "Dominio")
);

CREATE TABLE IF NOT EXISTS scr."T_EmpresaEtiqueta"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdEmpresa" integer NOT NULL
	,"IdEtiqueta" integer NOT NULL
	,"EsEtiquetaVigente" boolean NOT NULL DEFAULT false
	,"EsPalabraClaveObsoleta" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_EmpresaEtiqueta" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_EmpresaEtiqueta_IdEmpresa" FOREIGN KEY ("IdEmpresa") REFERENCES scr."T_Empresa" ("Id")
	,CONSTRAINT "FK_T_EmpresaEtiqueta_IdEtiqueta" FOREIGN KEY ("IdEtiqueta") REFERENCES scr."T_Etiqueta" ("Id")
	,CONSTRAINT "UQ_T_EmpresaEtiqueta_IdEmpresa_IdEtiqueta" UNIQUE ("IdEmpresa", "IdEtiqueta")
);

CREATE TABLE IF NOT EXISTS scr."T_EmpresaInversionista"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdEmpresa" integer NOT NULL
	,"IdInversionista" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_EmpresaInversionista" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_EmpresaInversionista_IdEmpresa" FOREIGN KEY ("IdEmpresa") REFERENCES scr."T_Empresa" ("Id")
	,CONSTRAINT "FK_T_EmpresaInversionista_IdInversionista" FOREIGN KEY ("IdInversionista") REFERENCES scr."T_Inversionista" ("Id")
	,CONSTRAINT "UQ_T_EmpresaInversionista_IdEmpresa_IdInversionista" UNIQUE ("IdEmpresa", "IdInversionista")
);

CREATE TABLE IF NOT EXISTS scr."T_EmpresaPalabraClave"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdEmpresa" integer NOT NULL
	,"IdPalabraClave" integer NOT NULL
	,"EsTecnologia" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_EmpresaPalabraClave" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_EmpresaPalabraClave_IdEmpresa" FOREIGN KEY ("IdEmpresa") REFERENCES scr."T_Empresa" ("Id")
	,CONSTRAINT "FK_T_EmpresaPalabraClave_IdPalabraClave" FOREIGN KEY ("IdPalabraClave") REFERENCES scr."T_PalabraClave" ("Id")
	,CONSTRAINT "UQ_T_EmpresaPalabraClave_IdEmpresa_IdPalabraClave" UNIQUE ("IdEmpresa", "IdPalabraClave")
);

CREATE TABLE IF NOT EXISTS scr."T_Oferta"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdExterno" bigint NOT NULL
	,"IdEmpresa" integer NULL
	,"Puesto" varchar(500) NULL
	,"PuestoNormalizado" varchar(500) NULL
	,"EmpresaNombrePublicado" varchar(300) NULL
	,"EmpresaDominio" varchar(200) NULL
	,"Url" varchar(2000) NULL
	,"UrlFinal" varchar(2000) NULL
	,"UrlOrigen" varchar(2000) NULL
	,"IdPlataforma" integer NULL
	,"FechaPublicacion" date NULL
	,"FechaDescubrimiento" timestamptz NULL
	,"FechaCierre" timestamptz NULL
	,"EsRepublicada" boolean NULL
	,"FechaRepublicacion" date NULL
	,"IdPuestoNivel" integer NULL
	,"EsRemoto" boolean NULL
	,"EsHibrido" boolean NULL
	,"EsPostulacionRapida" boolean NULL
	,"UbicacionTexto" varchar(300) NULL
	,"UbicacionCorta" varchar(300) NULL
	,"UbicacionLarga" varchar(500) NULL
	,"RegionCodigo" varchar(50) NULL
	,"CodigoPostal" varchar(30) NULL
	,"Latitud" double precision NULL
	,"Longitud" double precision NULL
	,"IdPais" integer NULL
	,"SalarioTexto" varchar(500) NULL
	,"SalarioMinimoAnual" numeric(18,2) NULL
	,"SalarioMaximoAnual" numeric(18,2) NULL
	,"SalarioMinimoAnualUsd" numeric(18,2) NULL
	,"SalarioMaximoAnualUsd" numeric(18,2) NULL
	,"SalarioPromedioAnualUsd" numeric(18,2) NULL
	,"MonedaCodigo" varchar(10) NULL
	,"IdSalarioPeriodo" integer NULL
	,"SalarioMinimo" numeric(18,2) NULL
	,"SalarioMaximo" numeric(18,2) NULL
	,"Descripcion" text NULL
	,"TieneDatoOculto" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Oferta" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_Oferta_IdEmpresa" FOREIGN KEY ("IdEmpresa") REFERENCES scr."T_Empresa" ("Id")
	,CONSTRAINT "FK_T_Oferta_IdPlataforma" FOREIGN KEY ("IdPlataforma") REFERENCES scr."T_Plataforma" ("Id")
	,CONSTRAINT "FK_T_Oferta_IdPuestoNivel" FOREIGN KEY ("IdPuestoNivel") REFERENCES scr."T_PuestoNivel" ("Id")
	,CONSTRAINT "FK_T_Oferta_IdPais" FOREIGN KEY ("IdPais") REFERENCES scr."T_Pais" ("Id")
	,CONSTRAINT "FK_T_Oferta_IdSalarioPeriodo" FOREIGN KEY ("IdSalarioPeriodo") REFERENCES scr."T_SalarioPeriodo" ("Id")
	,CONSTRAINT "UQ_T_Oferta_IdExterno" UNIQUE ("IdExterno")
);

CREATE TABLE IF NOT EXISTS scr."T_OfertaPais"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdOferta" integer NOT NULL
	,"IdPais" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_OfertaPais" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_OfertaPais_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "FK_T_OfertaPais_IdPais" FOREIGN KEY ("IdPais") REFERENCES scr."T_Pais" ("Id")
	,CONSTRAINT "UQ_T_OfertaPais_IdOferta_IdPais" UNIQUE ("IdOferta", "IdPais")
);

CREATE TABLE IF NOT EXISTS scr."T_OfertaCiudad"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdOferta" integer NOT NULL
	,"Nombre" varchar(200) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_OfertaCiudad" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_OfertaCiudad_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "UQ_T_OfertaCiudad_IdOferta_Nombre" UNIQUE ("IdOferta", "Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_OfertaContinente"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdOferta" integer NOT NULL
	,"IdContinente" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_OfertaContinente" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_OfertaContinente_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "FK_T_OfertaContinente_IdContinente" FOREIGN KEY ("IdContinente") REFERENCES scr."T_Continente" ("Id")
	,CONSTRAINT "UQ_T_OfertaContinente_IdOferta_IdContinente" UNIQUE ("IdOferta", "IdContinente")
);

CREATE TABLE IF NOT EXISTS scr."T_OfertaUbicacion"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdOferta" integer NOT NULL
	,"IdUbicacion" integer NOT NULL
	,"Posicion" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_OfertaUbicacion" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_OfertaUbicacion_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "FK_T_OfertaUbicacion_IdUbicacion" FOREIGN KEY ("IdUbicacion") REFERENCES scr."T_Ubicacion" ("Id")
	,CONSTRAINT "UQ_T_OfertaUbicacion_IdOferta_IdUbicacion" UNIQUE ("IdOferta", "IdUbicacion")
);

CREATE TABLE IF NOT EXISTS scr."T_OfertaEmpleoTipo"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdOferta" integer NOT NULL
	,"IdEmpleoTipo" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_OfertaEmpleoTipo" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_OfertaEmpleoTipo_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "FK_T_OfertaEmpleoTipo_IdEmpleoTipo" FOREIGN KEY ("IdEmpleoTipo") REFERENCES scr."T_EmpleoTipo" ("Id")
	,CONSTRAINT "UQ_T_OfertaEmpleoTipo_IdOferta_IdEmpleoTipo" UNIQUE ("IdOferta", "IdEmpleoTipo")
);

CREATE TABLE IF NOT EXISTS scr."T_OfertaPalabraClave"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdOferta" integer NOT NULL
	,"IdPalabraClave" integer NOT NULL
	,"EsTecnologia" boolean NOT NULL DEFAULT false
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_OfertaPalabraClave" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_OfertaPalabraClave_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "FK_T_OfertaPalabraClave_IdPalabraClave" FOREIGN KEY ("IdPalabraClave") REFERENCES scr."T_PalabraClave" ("Id")
	,CONSTRAINT "UQ_T_OfertaPalabraClave_IdOferta_IdPalabraClave" UNIQUE ("IdOferta", "IdPalabraClave")
);

CREATE TABLE IF NOT EXISTS scr."T_OfertaEquipoContratacion"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdOferta" integer NOT NULL
	,"IdPersona" integer NOT NULL
	,"Rol" varchar(300) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_OfertaEquipoContratacion" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_OfertaEquipoContratacion_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "FK_T_OfertaEquipoContratacion_IdPersona" FOREIGN KEY ("IdPersona") REFERENCES scr."T_Persona" ("Id")
	,CONSTRAINT "UQ_T_OfertaEquipoContratacion_IdOferta_IdPersona" UNIQUE ("IdOferta", "IdPersona")
);

CREATE TABLE IF NOT EXISTS scr."T_OfertaJefaturaRol"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdOferta" integer NOT NULL
	,"Descripcion" varchar(300) NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_OfertaJefaturaRol" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_OfertaJefaturaRol_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "UQ_T_OfertaJefaturaRol_IdOferta_Descripcion" UNIQUE ("IdOferta", "Descripcion")
);

CREATE TABLE IF NOT EXISTS scr."T_Consulta"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsultaTipo" integer NOT NULL
	,"CodigoPreset" varchar(20) NULL
	,"CuerpoSolicitud" jsonb NOT NULL
	,"RespuestaJson" jsonb NOT NULL
	,"ResultadoTotal" integer NULL
	,"EmpresaTotal" integer NULL
	,"ResultadoTruncado" integer NULL
	,"EmpresaTruncada" integer NULL
	,"RegistroCantidad" integer NOT NULL
	,"DuracionMs" integer NULL
	,"FechaEjecucion" timestamptz NOT NULL
	,"EsProcesada" boolean NOT NULL DEFAULT false
	,"FechaProcesamiento" timestamptz NULL
	,"ProcesamientoError" text NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_Consulta" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_Consulta_IdConsultaTipo" FOREIGN KEY ("IdConsultaTipo") REFERENCES scr."T_ConsultaTipo" ("Id")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaParametro"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsulta" integer NOT NULL
	,"Nombre" varchar(200) NOT NULL
	,"TipoDato" varchar(20) NOT NULL
	,"ValorJson" jsonb NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaParametro" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaParametro_IdConsulta" FOREIGN KEY ("IdConsulta") REFERENCES scr."T_Consulta" ("Id")
	,CONSTRAINT "UQ_T_ConsultaParametro_IdConsulta_Nombre" UNIQUE ("IdConsulta", "Nombre")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaParametroValor"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsultaParametro" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"Valor" text NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaParametroValor" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaParametroValor_IdConsultaParametro" FOREIGN KEY ("IdConsultaParametro") REFERENCES scr."T_ConsultaParametro" ("Id")
	,CONSTRAINT "UQ_T_ConsultaParametroValor_IdConsultaParametro_Posicion" UNIQUE ("IdConsultaParametro", "Posicion")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaOferta"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsulta" integer NOT NULL
	,"IdOferta" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"SegmentoCoincidenteJson" jsonb NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaOferta" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaOferta_IdConsulta" FOREIGN KEY ("IdConsulta") REFERENCES scr."T_Consulta" ("Id")
	,CONSTRAINT "FK_T_ConsultaOferta_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "UQ_T_ConsultaOferta_IdConsulta_IdOferta" UNIQUE ("IdConsulta", "IdOferta")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaOfertaCoincidencia"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsultaOferta" integer NOT NULL
	,"IdCoincidenciaTipo" integer NOT NULL
	,"Posicion" integer NOT NULL
	,"Texto" text NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaOfertaCoincidencia" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaOfertaCoincidencia_IdConsultaOferta" FOREIGN KEY ("IdConsultaOferta") REFERENCES scr."T_ConsultaOferta" ("Id")
	,CONSTRAINT "FK_T_ConsultaOfertaCoincidencia_IdCoincidenciaTipo" FOREIGN KEY ("IdCoincidenciaTipo") REFERENCES scr."T_CoincidenciaTipo" ("Id")
	,CONSTRAINT "UQ_T_ConsultaOfertaCoincidencia_ClaveNatural" UNIQUE ("IdConsultaOferta", "IdCoincidenciaTipo", "Posicion")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaEmpresa"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsulta" integer NOT NULL
	,"IdEmpresa" integer NOT NULL
	,"Posicion" integer NULL
	,"EsResultadoDirecto" boolean NOT NULL DEFAULT false
	,"OfertaTotal" integer NULL
	,"Oferta30DiaCantidad" integer NULL
	,"OfertaEncontradaCantidad" integer NULL
	,"TecnologiaCantidad" integer NULL
	,"PalabraClaveCantidad" integer NULL
	,"InteresCompraTemaCantidad" integer NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaEmpresa" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaEmpresa_IdConsulta" FOREIGN KEY ("IdConsulta") REFERENCES scr."T_Consulta" ("Id")
	,CONSTRAINT "FK_T_ConsultaEmpresa_IdEmpresa" FOREIGN KEY ("IdEmpresa") REFERENCES scr."T_Empresa" ("Id")
	,CONSTRAINT "UQ_T_ConsultaEmpresa_IdConsulta_IdEmpresa" UNIQUE ("IdConsulta", "IdEmpresa")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaEmpresaPalabraClave"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsultaEmpresa" integer NOT NULL
	,"IdPalabraClave" integer NOT NULL
	,"EsTecnologiaEncontrada" boolean NOT NULL DEFAULT false
	,"EsPalabraClaveEncontrada" boolean NOT NULL DEFAULT false
	,"IdConfianzaNivel" integer NULL
	,"OfertaCantidad" integer NULL
	,"Oferta7DiaCantidad" integer NULL
	,"Oferta30DiaCantidad" integer NULL
	,"Oferta180DiaCantidad" integer NULL
	,"PrimeraDeteccionFecha" date NULL
	,"UltimaDeteccionFecha" date NULL
	,"CategoriaRanking" integer NULL
	,"CategoriaOcurrenciaRelativa" numeric(12,6) NULL
	,"PuntajeTheirStack" numeric(12,6) NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaEmpresaPalabraClave" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaEmpresaPalabraClave_IdConsultaEmpresa" FOREIGN KEY ("IdConsultaEmpresa") REFERENCES scr."T_ConsultaEmpresa" ("Id")
	,CONSTRAINT "FK_T_ConsultaEmpresaPalabraClave_IdPalabraClave" FOREIGN KEY ("IdPalabraClave") REFERENCES scr."T_PalabraClave" ("Id")
	,CONSTRAINT "FK_T_ConsultaEmpresaPalabraClave_IdConfianzaNivel" FOREIGN KEY ("IdConfianzaNivel") REFERENCES scr."T_ConfianzaNivel" ("Id")
	,CONSTRAINT "UQ_T_ConsultaEmpresaPalabraClave_ClaveNatural" UNIQUE ("IdConsultaEmpresa", "IdPalabraClave")
);

CREATE TABLE IF NOT EXISTS scr."T_ConsultaEmpresaOferta"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"IdConsultaEmpresa" integer NOT NULL
	,"IdOferta" integer NOT NULL
	,"Posicion" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaEmpresaOferta" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaEmpresaOferta_IdConsultaEmpresa" FOREIGN KEY ("IdConsultaEmpresa") REFERENCES scr."T_ConsultaEmpresa" ("Id")
	,CONSTRAINT "FK_T_ConsultaEmpresaOferta_IdOferta" FOREIGN KEY ("IdOferta") REFERENCES scr."T_Oferta" ("Id")
	,CONSTRAINT "UQ_T_ConsultaEmpresaOferta_IdConsultaEmpresa_IdOferta" UNIQUE ("IdConsultaEmpresa", "IdOferta")
);

/** ==================== Indices ==================== */

CREATE INDEX IF NOT EXISTS "INC_T_PalabraClaveCategoria_IdPalabraClaveCategoria_Padre" ON scr."T_PalabraClaveCategoria" ("IdPalabraClaveCategoria_Padre");
CREATE INDEX IF NOT EXISTS "INC_T_PalabraClave_IdPalabraClaveTipo" ON scr."T_PalabraClave" ("IdPalabraClaveTipo");
CREATE INDEX IF NOT EXISTS "INC_T_PalabraClave_IdPalabraClaveCategoria" ON scr."T_PalabraClave" ("IdPalabraClaveCategoria");
CREATE INDEX IF NOT EXISTS "INC_T_Ubicacion_IdUbicacionTipo" ON scr."T_Ubicacion" ("IdUbicacionTipo");
CREATE INDEX IF NOT EXISTS "INC_T_Ubicacion_IdPais" ON scr."T_Ubicacion" ("IdPais");
CREATE INDEX IF NOT EXISTS "INC_T_Ubicacion_IdContinente" ON scr."T_Ubicacion" ("IdContinente");
CREATE INDEX IF NOT EXISTS "INC_T_Empresa_IdIndustria" ON scr."T_Empresa" ("IdIndustria");
CREATE INDEX IF NOT EXISTS "INC_T_Empresa_IdPais" ON scr."T_Empresa" ("IdPais");
CREATE INDEX IF NOT EXISTS "INC_T_Empresa_IdFinanciamientoEtapa" ON scr."T_Empresa" ("IdFinanciamientoEtapa");
CREATE INDEX IF NOT EXISTS "INC_T_EmpresaEtiqueta_IdEtiqueta" ON scr."T_EmpresaEtiqueta" ("IdEtiqueta");
CREATE INDEX IF NOT EXISTS "INC_T_EmpresaInversionista_IdInversionista" ON scr."T_EmpresaInversionista" ("IdInversionista");
CREATE INDEX IF NOT EXISTS "INC_T_EmpresaPalabraClave_IdPalabraClave" ON scr."T_EmpresaPalabraClave" ("IdPalabraClave");
CREATE INDEX IF NOT EXISTS "INC_T_Oferta_IdEmpresa" ON scr."T_Oferta" ("IdEmpresa");
CREATE INDEX IF NOT EXISTS "INC_T_Oferta_IdPlataforma" ON scr."T_Oferta" ("IdPlataforma");
CREATE INDEX IF NOT EXISTS "INC_T_Oferta_IdPuestoNivel" ON scr."T_Oferta" ("IdPuestoNivel");
CREATE INDEX IF NOT EXISTS "INC_T_Oferta_IdPais" ON scr."T_Oferta" ("IdPais");
CREATE INDEX IF NOT EXISTS "INC_T_Oferta_IdSalarioPeriodo" ON scr."T_Oferta" ("IdSalarioPeriodo");
CREATE INDEX IF NOT EXISTS "INC_T_OfertaPais_IdPais" ON scr."T_OfertaPais" ("IdPais");
CREATE INDEX IF NOT EXISTS "INC_T_OfertaContinente_IdContinente" ON scr."T_OfertaContinente" ("IdContinente");
CREATE INDEX IF NOT EXISTS "INC_T_OfertaUbicacion_IdUbicacion" ON scr."T_OfertaUbicacion" ("IdUbicacion");
CREATE INDEX IF NOT EXISTS "INC_T_OfertaEmpleoTipo_IdEmpleoTipo" ON scr."T_OfertaEmpleoTipo" ("IdEmpleoTipo");
CREATE INDEX IF NOT EXISTS "INC_T_OfertaPalabraClave_IdPalabraClave" ON scr."T_OfertaPalabraClave" ("IdPalabraClave");
CREATE INDEX IF NOT EXISTS "INC_T_OfertaEquipoContratacion_IdPersona" ON scr."T_OfertaEquipoContratacion" ("IdPersona");
CREATE INDEX IF NOT EXISTS "INC_T_Consulta_IdConsultaTipo" ON scr."T_Consulta" ("IdConsultaTipo");
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaOferta_IdOferta" ON scr."T_ConsultaOferta" ("IdOferta");
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaOfertaCoincidencia_IdCoincidenciaTipo" ON scr."T_ConsultaOfertaCoincidencia" ("IdCoincidenciaTipo");
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaEmpresa_IdEmpresa" ON scr."T_ConsultaEmpresa" ("IdEmpresa");
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaEmpresaPalabraClave_IdPalabraClave" ON scr."T_ConsultaEmpresaPalabraClave" ("IdPalabraClave");
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaEmpresaPalabraClave_IdConfianzaNivel" ON scr."T_ConsultaEmpresaPalabraClave" ("IdConfianzaNivel");
CREATE INDEX IF NOT EXISTS "INC_T_ConsultaEmpresaOferta_IdOferta" ON scr."T_ConsultaEmpresaOferta" ("IdOferta");
CREATE INDEX IF NOT EXISTS "INC_T_Oferta_FechaPublicacion" ON scr."T_Oferta" ("FechaPublicacion");
CREATE INDEX IF NOT EXISTS "INC_T_Consulta_FechaEjecucion" ON scr."T_Consulta" ("FechaEjecucion");
CREATE INDEX IF NOT EXISTS "INC_T_Ubicacion_NombreVisible" ON scr."T_Ubicacion" ("NombreVisible");
CREATE INDEX IF NOT EXISTS "INC_T_Persona_NombreCompleto" ON scr."T_Persona" ("NombreCompleto");

/** ==================== Documentacion (COMMENT ON) ==================== */

COMMENT ON TABLE scr."T_ConsultaTipo" IS 'Catalogo de tipos de consulta al servicio TheirStack (busqueda de ofertas o de empresas).';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Codigo" IS 'Codigo del tipo de consulta: jobs o companies.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Nombre" IS 'Nombre legible del tipo de consulta.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Endpoint" IS 'Ruta del servicio consultado, por ejemplo /v1/jobs/search.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaTipo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaTipo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PuestoNivel" IS 'Catalogo de niveles de seniority del puesto (enum Seniority de TheirStack).';
COMMENT ON COLUMN scr."T_PuestoNivel"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PuestoNivel"."Codigo" IS 'Codigo del nivel tal como lo devuelve TheirStack (junior, mid_level, senior, staff, c_level).';
COMMENT ON COLUMN scr."T_PuestoNivel"."Nombre" IS 'Nombre del nivel en espanol.';
COMMENT ON COLUMN scr."T_PuestoNivel"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PuestoNivel"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PuestoNivel"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PuestoNivel"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PuestoNivel"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PuestoNivel"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_EmpleoTipo" IS 'Catalogo de tipos de empleo (enum Commitment de TheirStack).';
COMMENT ON COLUMN scr."T_EmpleoTipo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_EmpleoTipo"."Codigo" IS 'Codigo del tipo de empleo tal como lo devuelve TheirStack (full_time, part_time, contract, etc.).';
COMMENT ON COLUMN scr."T_EmpleoTipo"."Nombre" IS 'Nombre del tipo de empleo en espanol.';
COMMENT ON COLUMN scr."T_EmpleoTipo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_EmpleoTipo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpleoTipo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpleoTipo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpleoTipo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpleoTipo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_SalarioPeriodo" IS 'Catalogo de periodos en que la fuente publica el salario (enum SalaryPeriod).';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."Codigo" IS 'Codigo del periodo (hour, day, week, biweek, month, quarter, year).';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."Nombre" IS 'Nombre del periodo en espanol.';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_SalarioPeriodo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_FinanciamientoEtapa" IS 'Catalogo de etapas de financiamiento de una empresa (enum FundingStage).';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."Codigo" IS 'Codigo de la etapa tal como lo devuelve TheirStack (seed, series_a, etc.).';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."Nombre" IS 'Nombre de la etapa en espanol.';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_FinanciamientoEtapa"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_UbicacionTipo" IS 'Catalogo de tipos de ubicacion GeoNames (enum GeonameType).';
COMMENT ON COLUMN scr."T_UbicacionTipo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_UbicacionTipo"."Codigo" IS 'Codigo del tipo (city, region, country, continent).';
COMMENT ON COLUMN scr."T_UbicacionTipo"."Nombre" IS 'Nombre del tipo en espanol.';
COMMENT ON COLUMN scr."T_UbicacionTipo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_UbicacionTipo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_UbicacionTipo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_UbicacionTipo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_UbicacionTipo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_UbicacionTipo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConfianzaNivel" IS 'Catalogo del nivel de confianza con que TheirStack detecta una tecnologia en una empresa.';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."Codigo" IS 'Codigo del nivel (low, medium, high).';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."Nombre" IS 'Nombre del nivel en espanol.';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConfianzaNivel"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_CoincidenciaTipo" IS 'Catalogo de tipos de coincidencia textual devueltos por la busqueda (frase o palabra).';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."Codigo" IS 'Codigo del tipo: frase (matching_phrases) o palabra (matching_words).';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."Nombre" IS 'Nombre del tipo en espanol.';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_CoincidenciaTipo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PalabraClaveTipo" IS 'Catalogo de tipos de palabra clave (technology, operational_activity, etc.). Se completa con lo que devuelve el servicio.';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."Codigo" IS 'Codigo del tipo tal como lo devuelve TheirStack.';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."Nombre" IS 'Nombre del tipo; inicialmente igual al codigo.';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClaveTipo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PalabraClaveCategoria" IS 'Categorias jerarquicas de palabras clave (categoria y categoria padre de TheirStack).';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."Slug" IS 'Identificador textual de la categoria en TheirStack.';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."Nombre" IS 'Nombre de la categoria.';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."IdPalabraClaveCategoria_Padre" IS 'Categoria padre. Es clave foranea de T_PalabraClaveCategoria.';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClaveCategoria"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_PalabraClave" IS 'Palabras clave detectadas por TheirStack: tecnologias y temas de intencion de compra.';
COMMENT ON COLUMN scr."T_PalabraClave"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_PalabraClave"."Slug" IS 'Identificador textual de la palabra clave en TheirStack.';
COMMENT ON COLUMN scr."T_PalabraClave"."Nombre" IS 'Nombre legible de la palabra clave.';
COMMENT ON COLUMN scr."T_PalabraClave"."IdPalabraClaveTipo" IS 'Tipo de palabra clave. Es clave foranea de T_PalabraClaveTipo.';
COMMENT ON COLUMN scr."T_PalabraClave"."IdPalabraClaveCategoria" IS 'Categoria de la palabra clave. Es clave foranea de T_PalabraClaveCategoria.';
COMMENT ON COLUMN scr."T_PalabraClave"."LogoUrl" IS 'Url del logo de la tecnologia.';
COMMENT ON COLUMN scr."T_PalabraClave"."LogoMiniaturaUrl" IS 'Url de la miniatura del logo.';
COMMENT ON COLUMN scr."T_PalabraClave"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_PalabraClave"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClave"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClave"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClave"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_PalabraClave"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Continente" IS 'Catalogo de continentes que aparecen en las ofertas.';
COMMENT ON COLUMN scr."T_Continente"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Continente"."Codigo" IS 'Codigo o nombre del continente tal como lo devuelve TheirStack.';
COMMENT ON COLUMN scr."T_Continente"."Nombre" IS 'Nombre del continente.';
COMMENT ON COLUMN scr."T_Continente"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Continente"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Continente"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Continente"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Continente"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Continente"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Pais" IS 'Catalogo de paises (ISO 3166-1 alfa-2) que aparecen en ofertas, ubicaciones y empresas.';
COMMENT ON COLUMN scr."T_Pais"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Pais"."CodigoIso2" IS 'Codigo ISO 3166-1 alfa-2 del pais.';
COMMENT ON COLUMN scr."T_Pais"."Nombre" IS 'Nombre del pais segun TheirStack.';
COMMENT ON COLUMN scr."T_Pais"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Pais"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Pais"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Pais"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Pais"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Pais"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Industria" IS 'Catalogo de industrias de las empresas (codigos de industria V2 de LinkedIn).';
COMMENT ON COLUMN scr."T_Industria"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Industria"."Nombre" IS 'Nombre de la industria.';
COMMENT ON COLUMN scr."T_Industria"."CodigoLinkedin" IS 'Codigo de industria V2 de LinkedIn (industry_id).';
COMMENT ON COLUMN scr."T_Industria"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Industria"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Industria"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Industria"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Industria"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Industria"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Plataforma" IS 'Plataformas o sitios de origen de las ofertas (dominio de la url donde TheirStack encontro la oferta).';
COMMENT ON COLUMN scr."T_Plataforma"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Plataforma"."Dominio" IS 'Dominio base de la plataforma, por ejemplo linkedin.com o computrabajo.com.';
COMMENT ON COLUMN scr."T_Plataforma"."Nombre" IS 'Nombre legible de la plataforma; nulo si es un dominio no catalogado.';
COMMENT ON COLUMN scr."T_Plataforma"."EsAts" IS 'Indica si es un sistema de seleccion (ATS) de empresas y no un portal de empleo.';
COMMENT ON COLUMN scr."T_Plataforma"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Plataforma"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Plataforma"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Plataforma"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Plataforma"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Plataforma"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Ubicacion" IS 'Ubicaciones normalizadas GeoNames asociadas a ofertas.';
COMMENT ON COLUMN scr."T_Ubicacion"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Ubicacion"."IdGeoname" IS 'Identificador GeoNames de la ubicacion (id de TheirStack).';
COMMENT ON COLUMN scr."T_Ubicacion"."Nombre" IS 'Nombre de la ubicacion.';
COMMENT ON COLUMN scr."T_Ubicacion"."IdUbicacionTipo" IS 'Tipo de ubicacion. Es clave foranea de T_UbicacionTipo.';
COMMENT ON COLUMN scr."T_Ubicacion"."CodigoCaracteristica" IS 'Codigo de caracteristica GeoNames (feature_code), por ejemplo PPL o ADM1.';
COMMENT ON COLUMN scr."T_Ubicacion"."IdPais" IS 'Pais de la ubicacion. Es clave foranea de T_Pais.';
COMMENT ON COLUMN scr."T_Ubicacion"."Admin1Nombre" IS 'Nombre de la division administrativa de primer nivel (region o departamento).';
COMMENT ON COLUMN scr."T_Ubicacion"."Admin1Codigo" IS 'Codigo de la division administrativa de primer nivel.';
COMMENT ON COLUMN scr."T_Ubicacion"."Admin2Nombre" IS 'Nombre de la division administrativa de segundo nivel (provincia).';
COMMENT ON COLUMN scr."T_Ubicacion"."Admin2Codigo" IS 'Codigo de la division administrativa de segundo nivel.';
COMMENT ON COLUMN scr."T_Ubicacion"."IdContinente" IS 'Continente de la ubicacion. Es clave foranea de T_Continente.';
COMMENT ON COLUMN scr."T_Ubicacion"."Latitud" IS 'Latitud geografica.';
COMMENT ON COLUMN scr."T_Ubicacion"."Longitud" IS 'Longitud geografica.';
COMMENT ON COLUMN scr."T_Ubicacion"."NombreVisible" IS 'Nombre legible completo de la ubicacion (display_name).';
COMMENT ON COLUMN scr."T_Ubicacion"."CodigoPostal" IS 'Codigo postal, cuando la fuente lo informa.';
COMMENT ON COLUMN scr."T_Ubicacion"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Ubicacion"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Ubicacion"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Ubicacion"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Ubicacion"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Ubicacion"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Inversionista" IS 'Catalogo de inversionistas de las empresas.';
COMMENT ON COLUMN scr."T_Inversionista"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Inversionista"."Nombre" IS 'Nombre del inversionista.';
COMMENT ON COLUMN scr."T_Inversionista"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Inversionista"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Inversionista"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Inversionista"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Inversionista"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Inversionista"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Etiqueta" IS 'Catalogo de etiquetas que describen a que se dedican las empresas (company_tags y company_keywords).';
COMMENT ON COLUMN scr."T_Etiqueta"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Etiqueta"."Nombre" IS 'Texto de la etiqueta.';
COMMENT ON COLUMN scr."T_Etiqueta"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Etiqueta"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Etiqueta"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Etiqueta"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Etiqueta"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Etiqueta"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Persona" IS 'Personas del equipo de contratacion detectadas en las ofertas.';
COMMENT ON COLUMN scr."T_Persona"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Persona"."NombreCompleto" IS 'Nombre completo de la persona.';
COMMENT ON COLUMN scr."T_Persona"."Nombre" IS 'Primer nombre de la persona.';
COMMENT ON COLUMN scr."T_Persona"."LinkedinUrl" IS 'Url del perfil de LinkedIn de la persona.';
COMMENT ON COLUMN scr."T_Persona"."ImagenUrl" IS 'Url de la imagen de la persona.';
COMMENT ON COLUMN scr."T_Persona"."MiniaturaUrl" IS 'Url de la miniatura de la imagen de la persona.';
COMMENT ON COLUMN scr."T_Persona"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Persona"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Persona"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Persona"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Persona"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Persona"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Empresa" IS 'Empresas devueltas por TheirStack, como resultado directo o como empresa que publica una oferta.';
COMMENT ON COLUMN scr."T_Empresa"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Empresa"."IdExterno" IS 'Identificador de la empresa en TheirStack (id).';
COMMENT ON COLUMN scr."T_Empresa"."Nombre" IS 'Nombre de la empresa.';
COMMENT ON COLUMN scr."T_Empresa"."Dominio" IS 'Dominio web principal de la empresa.';
COMMENT ON COLUMN scr."T_Empresa"."Url" IS 'Url de la empresa (campo url, equivalente al dominio).';
COMMENT ON COLUMN scr."T_Empresa"."UrlOrigen" IS 'Fuente de la que TheirStack obtuvo la url de la empresa (url_source).';
COMMENT ON COLUMN scr."T_Empresa"."LinkedinUrl" IS 'Url de la pagina de LinkedIn de la empresa.';
COMMENT ON COLUMN scr."T_Empresa"."LinkedinId" IS 'Identificador de la empresa en LinkedIn.';
COMMENT ON COLUMN scr."T_Empresa"."ApolloId" IS 'Identificador de la empresa en Apollo.';
COMMENT ON COLUMN scr."T_Empresa"."IdIndustria" IS 'Industria de la empresa. Es clave foranea de T_Industria.';
COMMENT ON COLUMN scr."T_Empresa"."IdPais" IS 'Pais de la sede principal. Es clave foranea de T_Pais.';
COMMENT ON COLUMN scr."T_Empresa"."Ciudad" IS 'Ciudad de la sede principal.';
COMMENT ON COLUMN scr."T_Empresa"."CodigoPostal" IS 'Codigo postal de la sede principal.';
COMMENT ON COLUMN scr."T_Empresa"."EmpleadoCantidad" IS 'Numero de empleados.';
COMMENT ON COLUMN scr."T_Empresa"."EmpleadoRango" IS 'Rango de numero de empleados.';
COMMENT ON COLUMN scr."T_Empresa"."FundacionAnio" IS 'Anio de fundacion.';
COMMENT ON COLUMN scr."T_Empresa"."IngresoAnualUsd" IS 'Ingreso anual en dolares.';
COMMENT ON COLUMN scr."T_Empresa"."IngresoAnualTexto" IS 'Ingreso anual en dolares en formato legible.';
COMMENT ON COLUMN scr."T_Empresa"."FinanciamientoTotalUsd" IS 'Financiamiento total recibido en dolares.';
COMMENT ON COLUMN scr."T_Empresa"."IdFinanciamientoEtapa" IS 'Ultima etapa de financiamiento. Es clave foranea de T_FinanciamientoEtapa.';
COMMENT ON COLUMN scr."T_Empresa"."UltimaRondaFecha" IS 'Fecha de la ultima ronda de financiamiento.';
COMMENT ON COLUMN scr."T_Empresa"."UltimaRondaMontoTexto" IS 'Monto de la ultima ronda de financiamiento en formato legible.';
COMMENT ON COLUMN scr."T_Empresa"."EsAgenciaReclutamiento" IS 'Indica si la empresa es una agencia de reclutamiento.';
COMMENT ON COLUMN scr."T_Empresa"."YcLote" IS 'Lote de Y Combinator, si la empresa paso por esa aceleradora.';
COMMENT ON COLUMN scr."T_Empresa"."BolsaSimbolo" IS 'Simbolo bursatil, si cotiza en bolsa.';
COMMENT ON COLUMN scr."T_Empresa"."BolsaMercado" IS 'Mercado bursatil donde cotiza.';
COMMENT ON COLUMN scr."T_Empresa"."RankingAlexa" IS 'Ranking Alexa del sitio web.';
COMMENT ON COLUMN scr."T_Empresa"."LogoUrl" IS 'Url del logo de la empresa.';
COMMENT ON COLUMN scr."T_Empresa"."DescripcionLarga" IS 'Descripcion de la empresa (long_description).';
COMMENT ON COLUMN scr."T_Empresa"."DescripcionSeo" IS 'Descripcion SEO extraida del sitio web de la empresa.';
COMMENT ON COLUMN scr."T_Empresa"."TieneDatoOculto" IS 'Indica si TheirStack devolvio datos identificatorios ocultos (has_blurred_data).';
COMMENT ON COLUMN scr."T_Empresa"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Empresa"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Empresa"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Empresa"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Empresa"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Empresa"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_EmpresaDominio" IS 'Dominios alternativos posibles de una empresa (possible_domains).';
COMMENT ON COLUMN scr."T_EmpresaDominio"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_EmpresaDominio"."IdEmpresa" IS 'Empresa. Es clave foranea de T_Empresa.';
COMMENT ON COLUMN scr."T_EmpresaDominio"."Dominio" IS 'Dominio alternativo.';
COMMENT ON COLUMN scr."T_EmpresaDominio"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_EmpresaDominio"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaDominio"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaDominio"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaDominio"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaDominio"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_EmpresaEtiqueta" IS 'Etiquetas que describen a que se dedica cada empresa.';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."IdEmpresa" IS 'Empresa. Es clave foranea de T_Empresa.';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."IdEtiqueta" IS 'Etiqueta. Es clave foranea de T_Etiqueta.';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."EsEtiquetaVigente" IS 'La etiqueta vino en company_tags (campo vigente).';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."EsPalabraClaveObsoleta" IS 'La etiqueta vino en company_keywords (campo obsoleto de TheirStack).';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaEtiqueta"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_EmpresaInversionista" IS 'Inversionistas de cada empresa.';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."IdEmpresa" IS 'Empresa. Es clave foranea de T_Empresa.';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."IdInversionista" IS 'Inversionista. Es clave foranea de T_Inversionista.';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaInversionista"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_EmpresaPalabraClave" IS 'Palabras clave (tecnologias y temas) detectadas en las ofertas de cada empresa.';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."IdEmpresa" IS 'Empresa. Es clave foranea de T_Empresa.';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."IdPalabraClave" IS 'Palabra clave. Es clave foranea de T_PalabraClave.';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."EsTecnologia" IS 'La palabra clave tambien vino en technology_slugs (es una tecnologia).';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_EmpresaPalabraClave"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Oferta" IS 'Ofertas de empleo devueltas por TheirStack.';
COMMENT ON COLUMN scr."T_Oferta"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Oferta"."IdExterno" IS 'Identificador de la oferta en TheirStack (id).';
COMMENT ON COLUMN scr."T_Oferta"."IdEmpresa" IS 'Empresa que publica la oferta. Es clave foranea de T_Empresa.';
COMMENT ON COLUMN scr."T_Oferta"."Puesto" IS 'Titulo del puesto tal como lo publico la empresa (job_title). Nulo solo si la fuente no lo informa.';
COMMENT ON COLUMN scr."T_Oferta"."PuestoNormalizado" IS 'Titulo del puesto normalizado por TheirStack.';
COMMENT ON COLUMN scr."T_Oferta"."EmpresaNombrePublicado" IS 'Nombre de la empresa tal como aparece en la oferta (campo company, obsoleto en TheirStack).';
COMMENT ON COLUMN scr."T_Oferta"."EmpresaDominio" IS 'Dominio web de la empresa informado en la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."Url" IS 'Url de la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."UrlFinal" IS 'Url de la oferta en la pagina de carreras de la empresa.';
COMMENT ON COLUMN scr."T_Oferta"."UrlOrigen" IS 'Url que TheirStack uso para obtener la oferta (source_url).';
COMMENT ON COLUMN scr."T_Oferta"."IdPlataforma" IS 'Plataforma de origen derivada de UrlOrigen. Es clave foranea de T_Plataforma.';
COMMENT ON COLUMN scr."T_Oferta"."FechaPublicacion" IS 'Fecha de publicacion de la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."FechaDescubrimiento" IS 'Fecha y hora en que TheirStack descubrio la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."FechaCierre" IS 'Fecha y hora (UTC) en que TheirStack detecto que la oferta se cerro.';
COMMENT ON COLUMN scr."T_Oferta"."EsRepublicada" IS 'Indica si el empleador volvio a publicar la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."FechaRepublicacion" IS 'Fecha en que se volvio a publicar la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."IdPuestoNivel" IS 'Nivel de seniority del puesto. Es clave foranea de T_PuestoNivel.';
COMMENT ON COLUMN scr."T_Oferta"."EsRemoto" IS 'Indica si la oferta es remota.';
COMMENT ON COLUMN scr."T_Oferta"."EsHibrido" IS 'Indica si la oferta es hibrida.';
COMMENT ON COLUMN scr."T_Oferta"."EsPostulacionRapida" IS 'Indica si se postula dentro del portal con el perfil del candidato (easy_apply).';
COMMENT ON COLUMN scr."T_Oferta"."UbicacionTexto" IS 'Ciudad de la oferta (location).';
COMMENT ON COLUMN scr."T_Oferta"."UbicacionCorta" IS 'Ciudad y region de la oferta (short_location).';
COMMENT ON COLUMN scr."T_Oferta"."UbicacionLarga" IS 'Ciudad, region y codigo postal de la oferta (long_location).';
COMMENT ON COLUMN scr."T_Oferta"."RegionCodigo" IS 'Codigo de la region o estado de la oferta (state_code).';
COMMENT ON COLUMN scr."T_Oferta"."CodigoPostal" IS 'Codigo postal de la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."Latitud" IS 'Latitud de la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."Longitud" IS 'Longitud de la oferta.';
COMMENT ON COLUMN scr."T_Oferta"."IdPais" IS 'Pais principal de la oferta (country_code). Es clave foranea de T_Pais.';
COMMENT ON COLUMN scr."T_Oferta"."SalarioTexto" IS 'Salario tal como lo publico la fuente, en moneda local (salary_string).';
COMMENT ON COLUMN scr."T_Oferta"."SalarioMinimoAnual" IS 'Salario anual minimo en moneda local.';
COMMENT ON COLUMN scr."T_Oferta"."SalarioMaximoAnual" IS 'Salario anual maximo en moneda local.';
COMMENT ON COLUMN scr."T_Oferta"."SalarioMinimoAnualUsd" IS 'Salario anual minimo en dolares.';
COMMENT ON COLUMN scr."T_Oferta"."SalarioMaximoAnualUsd" IS 'Salario anual maximo en dolares.';
COMMENT ON COLUMN scr."T_Oferta"."SalarioPromedioAnualUsd" IS 'Salario anual promedio en dolares calculado por TheirStack.';
COMMENT ON COLUMN scr."T_Oferta"."MonedaCodigo" IS 'Codigo de la moneda del salario (salary_currency).';
COMMENT ON COLUMN scr."T_Oferta"."IdSalarioPeriodo" IS 'Periodo en que la fuente publico el salario. Es clave foranea de T_SalarioPeriodo.';
COMMENT ON COLUMN scr."T_Oferta"."SalarioMinimo" IS 'Salario minimo tal como lo publico la fuente, en su periodo y moneda.';
COMMENT ON COLUMN scr."T_Oferta"."SalarioMaximo" IS 'Salario maximo tal como lo publico la fuente, en su periodo y moneda.';
COMMENT ON COLUMN scr."T_Oferta"."Descripcion" IS 'Descripcion completa de la oferta en formato markdown.';
COMMENT ON COLUMN scr."T_Oferta"."TieneDatoOculto" IS 'Indica si TheirStack devolvio datos identificatorios ocultos (has_blurred_data).';
COMMENT ON COLUMN scr."T_Oferta"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Oferta"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Oferta"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Oferta"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Oferta"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Oferta"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_OfertaPais" IS 'Paises asociados a cada oferta (country_codes y countries).';
COMMENT ON COLUMN scr."T_OfertaPais"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_OfertaPais"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_OfertaPais"."IdPais" IS 'Pais. Es clave foranea de T_Pais.';
COMMENT ON COLUMN scr."T_OfertaPais"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_OfertaPais"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaPais"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaPais"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaPais"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaPais"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_OfertaCiudad" IS 'Ciudades asociadas a cada oferta (cities).';
COMMENT ON COLUMN scr."T_OfertaCiudad"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_OfertaCiudad"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_OfertaCiudad"."Nombre" IS 'Nombre de la ciudad.';
COMMENT ON COLUMN scr."T_OfertaCiudad"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_OfertaCiudad"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaCiudad"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaCiudad"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaCiudad"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaCiudad"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_OfertaContinente" IS 'Continentes asociados a cada oferta (continents).';
COMMENT ON COLUMN scr."T_OfertaContinente"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_OfertaContinente"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_OfertaContinente"."IdContinente" IS 'Continente. Es clave foranea de T_Continente.';
COMMENT ON COLUMN scr."T_OfertaContinente"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_OfertaContinente"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaContinente"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaContinente"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaContinente"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaContinente"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_OfertaUbicacion" IS 'Ubicaciones GeoNames posibles de cada oferta (locations).';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."IdUbicacion" IS 'Ubicacion. Es clave foranea de T_Ubicacion.';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."Posicion" IS 'Orden de la ubicacion dentro de la oferta.';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaUbicacion"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_OfertaEmpleoTipo" IS 'Tipos de empleo de cada oferta (employment_statuses).';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."IdEmpleoTipo" IS 'Tipo de empleo. Es clave foranea de T_EmpleoTipo.';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaEmpleoTipo"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_OfertaPalabraClave" IS 'Palabras clave (tecnologias y temas) detectadas en el titulo, descripcion o url de cada oferta.';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."IdPalabraClave" IS 'Palabra clave. Es clave foranea de T_PalabraClave.';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."EsTecnologia" IS 'La palabra clave tambien vino en technology_slugs (es una tecnologia).';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaPalabraClave"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_OfertaEquipoContratacion" IS 'Personas del equipo que contrata en cada oferta (hiring_team).';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."IdPersona" IS 'Persona. Es clave foranea de T_Persona.';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."Rol" IS 'Rol de la persona en el equipo de contratacion.';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaEquipoContratacion"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_OfertaJefaturaRol" IS 'Roles de las jefaturas a las que reportaria la persona contratada (manager_roles).';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."Descripcion" IS 'Rol de la jefatura detectado en la descripcion.';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_OfertaJefaturaRol"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_Consulta" IS 'Cada busqueda ejecutada contra TheirStack: solicitud y respuesta cruda completas (capa cruda).';
COMMENT ON COLUMN scr."T_Consulta"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Consulta"."IdConsultaTipo" IS 'Tipo de consulta. Es clave foranea de T_ConsultaTipo.';
COMMENT ON COLUMN scr."T_Consulta"."CodigoPreset" IS 'Codigo de la pregunta guardada usada (P-01, E-01, etc.), si aplica.';
COMMENT ON COLUMN scr."T_Consulta"."CuerpoSolicitud" IS 'Cuerpo exacto de la solicitud enviada al servicio.';
COMMENT ON COLUMN scr."T_Consulta"."RespuestaJson" IS 'Respuesta cruda completa del servicio, sin modificar.';
COMMENT ON COLUMN scr."T_Consulta"."ResultadoTotal" IS 'Total de resultados informado por el servicio (metadata.total_results).';
COMMENT ON COLUMN scr."T_Consulta"."EmpresaTotal" IS 'Total de empresas informado por el servicio (metadata.total_companies).';
COMMENT ON COLUMN scr."T_Consulta"."ResultadoTruncado" IS 'Resultados no devueltos por falta de creditos (metadata.truncated_results).';
COMMENT ON COLUMN scr."T_Consulta"."EmpresaTruncada" IS 'Empresas no devueltas por falta de creditos (metadata.truncated_companies).';
COMMENT ON COLUMN scr."T_Consulta"."RegistroCantidad" IS 'Cantidad de registros devueltos en data.';
COMMENT ON COLUMN scr."T_Consulta"."DuracionMs" IS 'Duracion de la llamada al servicio en milisegundos.';
COMMENT ON COLUMN scr."T_Consulta"."FechaEjecucion" IS 'Fecha y hora en que se ejecuto la busqueda.';
COMMENT ON COLUMN scr."T_Consulta"."EsProcesada" IS 'Indica si la respuesta ya se normalizo en las tablas de detalle.';
COMMENT ON COLUMN scr."T_Consulta"."FechaProcesamiento" IS 'Fecha y hora del ultimo procesamiento.';
COMMENT ON COLUMN scr."T_Consulta"."ProcesamientoError" IS 'Mensaje del ultimo error de procesamiento, si hubo.';
COMMENT ON COLUMN scr."T_Consulta"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_Consulta"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_Consulta"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_Consulta"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_Consulta"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_Consulta"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaParametro" IS 'Cada parametro enviado en la solicitud de una consulta (incluye los anidados como job_filters.x).';
COMMENT ON COLUMN scr."T_ConsultaParametro"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."IdConsulta" IS 'Consulta. Es clave foranea de T_Consulta.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."Nombre" IS 'Nombre del parametro; los anidados usan ruta con punto.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."TipoDato" IS 'Tipo JSON del valor: string, number, boolean, array, object o null.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."ValorJson" IS 'Valor enviado, en JSON.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaParametro"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaParametro"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaParametroValor" IS 'Cada elemento de los parametros de tipo lista (un valor por fila).';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."IdConsultaParametro" IS 'Parametro. Es clave foranea de T_ConsultaParametro.';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."Posicion" IS 'Posicion del valor dentro de la lista.';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."Valor" IS 'Valor como texto; los objetos se guardan como JSON en texto.';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaParametroValor"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaOferta" IS 'Ofertas devueltas por cada consulta de ofertas, en su posicion de respuesta.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."IdConsulta" IS 'Consulta. Es clave foranea de T_Consulta.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."Posicion" IS 'Posicion de la oferta dentro de la respuesta.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."SegmentoCoincidenteJson" IS 'Segmentos exactos de texto que coinciden con la busqueda (matching_phrase_segments).';
COMMENT ON COLUMN scr."T_ConsultaOferta"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaOferta"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaOferta"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaOfertaCoincidencia" IS 'Frases y palabras de la descripcion que coinciden con el patron buscado, por consulta y oferta.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."IdConsultaOferta" IS 'Oferta dentro de la consulta. Es clave foranea de T_ConsultaOferta.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."IdCoincidenciaTipo" IS 'Tipo de coincidencia (frase o palabra). Es clave foranea de T_CoincidenciaTipo.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."Posicion" IS 'Posicion del texto dentro de la lista devuelta.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."Texto" IS 'Texto que coincide.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaOfertaCoincidencia"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaEmpresa" IS 'Empresas presentes en cada consulta con sus metricas tal como estaban al momento de la consulta.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."IdConsulta" IS 'Consulta. Es clave foranea de T_Consulta.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."IdEmpresa" IS 'Empresa. Es clave foranea de T_Empresa.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."Posicion" IS 'Posicion de la empresa en la respuesta; nulo si llego como empresa de una oferta.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."EsResultadoDirecto" IS 'Verdadero si la empresa es resultado de una busqueda de empresas; falso si llego dentro de una oferta.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."OfertaTotal" IS 'Ofertas de la empresa en la base de TheirStack (num_jobs).';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."Oferta30DiaCantidad" IS 'Ofertas publicadas en los ultimos 30 dias (num_jobs_last_30_days).';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."OfertaEncontradaCantidad" IS 'Ofertas que coinciden con los filtros de la busqueda (num_jobs_found).';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."TecnologiaCantidad" IS 'Tecnologias mencionadas en sus ofertas (num_technologies).';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."PalabraClaveCantidad" IS 'Palabras clave distintas en sus ofertas (num_keywords).';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."InteresCompraTemaCantidad" IS 'Temas de intencion de compra distintos en sus ofertas (num_buying_intent_topics).';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresa"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaEmpresaPalabraClave" IS 'Tecnologias y palabras clave encontradas para una empresa en una consulta, con sus metricas (technologies_found y keywords_found).';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."IdConsultaEmpresa" IS 'Empresa dentro de la consulta. Es clave foranea de T_ConsultaEmpresa.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."IdPalabraClave" IS 'Palabra clave. Es clave foranea de T_PalabraClave.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."EsTecnologiaEncontrada" IS 'Vino en technologies_found.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."EsPalabraClaveEncontrada" IS 'Vino en keywords_found.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."IdConfianzaNivel" IS 'Confianza de la deteccion. Es clave foranea de T_ConfianzaNivel.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."OfertaCantidad" IS 'Ofertas de la empresa que mencionan la palabra clave (jobs).';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."Oferta7DiaCantidad" IS 'Ofertas que la mencionan en los ultimos 7 dias.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."Oferta30DiaCantidad" IS 'Ofertas que la mencionan en los ultimos 30 dias.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."Oferta180DiaCantidad" IS 'Ofertas que la mencionan en los ultimos 180 dias.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."PrimeraDeteccionFecha" IS 'Primera fecha en que la empresa la menciono en una oferta.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."UltimaDeteccionFecha" IS 'Ultima fecha en que la empresa la menciono en una oferta.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."CategoriaRanking" IS 'Ranking de la palabra clave dentro de su categoria para la empresa (1 = la mas usada).';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."CategoriaOcurrenciaRelativa" IS 'Ocurrencia relativa dentro de su categoria (relative_occurrence_within_category).';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."PuntajeTheirStack" IS 'Puntaje de TheirStack (campo obsoleto en el servicio).';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaPalabraClave"."IdMigracion" IS 'Id de la tabla original al migrar.';

COMMENT ON TABLE scr."T_ConsultaEmpresaOferta" IS 'Ultimas ofertas relevantes de cada empresa devueltas por una busqueda de empresas (jobs_found).';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."IdConsultaEmpresa" IS 'Empresa dentro de la consulta. Es clave foranea de T_ConsultaEmpresa.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."IdOferta" IS 'Oferta. Es clave foranea de T_Oferta.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."Posicion" IS 'Posicion de la oferta dentro de jobs_found.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."Estado" IS 'Estado del registro (creado o eliminado).';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."UsuarioCreacion" IS 'Usuario de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."UsuarioModificacion" IS 'Usuario de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."FechaCreacion" IS 'Fecha de creacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."FechaModificacion" IS 'Fecha de modificacion del registro.';
COMMENT ON COLUMN scr."T_ConsultaEmpresaOferta"."IdMigracion" IS 'Id de la tabla original al migrar.';

/** ==================== Datos de catalogo ==================== */

/** Usuario de auditoria para la carga inicial de catalogos. */
INSERT INTO scr."T_ConsultaTipo" ("Codigo", "Nombre", "Endpoint", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('jobs', 'Busqueda de ofertas', '/v1/jobs/search', 'carga.inicial', 'carga.inicial')
,	('companies', 'Busqueda de empresas', '/v1/companies/search', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_PuestoNivel" ("Codigo", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('junior', 'Junior', 'carga.inicial', 'carga.inicial')
,	('mid_level', 'Semi senior', 'carga.inicial', 'carga.inicial')
,	('senior', 'Senior', 'carga.inicial', 'carga.inicial')
,	('staff', 'Staff / Lider', 'carga.inicial', 'carga.inicial')
,	('c_level', 'Gerencia (C-level)', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_EmpleoTipo" ("Codigo", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('full_time', 'Tiempo completo', 'carga.inicial', 'carga.inicial')
,	('part_time', 'Medio tiempo', 'carga.inicial', 'carga.inicial')
,	('temporary', 'Temporal', 'carga.inicial', 'carga.inicial')
,	('internship', 'Practicas', 'carga.inicial', 'carga.inicial')
,	('contract', 'Contrato', 'carga.inicial', 'carga.inicial')
,	('freelance', 'Freelance', 'carga.inicial', 'carga.inicial')
,	('co_founder', 'Cofundador', 'carga.inicial', 'carga.inicial')
,	('apprenticeship', 'Aprendiz', 'carga.inicial', 'carga.inicial')
,	('seasonal', 'De temporada', 'carga.inicial', 'carga.inicial')
,	('volunteer', 'Voluntariado', 'carga.inicial', 'carga.inicial')
,	('other', 'Otro', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_SalarioPeriodo" ("Codigo", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('hour', 'Por hora', 'carga.inicial', 'carga.inicial')
,	('day', 'Por dia', 'carga.inicial', 'carga.inicial')
,	('week', 'Semanal', 'carga.inicial', 'carga.inicial')
,	('biweek', 'Quincenal', 'carga.inicial', 'carga.inicial')
,	('month', 'Mensual', 'carga.inicial', 'carga.inicial')
,	('quarter', 'Trimestral', 'carga.inicial', 'carga.inicial')
,	('year', 'Anual', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_FinanciamientoEtapa" ("Codigo", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('pre_seed', 'Pre-seed', 'carga.inicial', 'carga.inicial')
,	('seed', 'Seed', 'carga.inicial', 'carga.inicial')
,	('angel', 'Angel', 'carga.inicial', 'carga.inicial')
,	('series_a', 'Serie A', 'carga.inicial', 'carga.inicial')
,	('series_b', 'Serie B', 'carga.inicial', 'carga.inicial')
,	('series_c', 'Serie C', 'carga.inicial', 'carga.inicial')
,	('series_d', 'Serie D', 'carga.inicial', 'carga.inicial')
,	('series_e', 'Serie E', 'carga.inicial', 'carga.inicial')
,	('series_f', 'Serie F', 'carga.inicial', 'carga.inicial')
,	('series_g', 'Serie G', 'carga.inicial', 'carga.inicial')
,	('series_h', 'Serie H', 'carga.inicial', 'carga.inicial')
,	('series_i', 'Serie I', 'carga.inicial', 'carga.inicial')
,	('series_j', 'Serie J', 'carga.inicial', 'carga.inicial')
,	('series_unknown', 'Serie no especificada', 'carga.inicial', 'carga.inicial')
,	('venture_round_not_specified', 'Ronda de capital de riesgo no especificada', 'carga.inicial', 'carga.inicial')
,	('early_vc', 'Capital de riesgo temprano', 'carga.inicial', 'carga.inicial')
,	('late_vc', 'Capital de riesgo tardio', 'carga.inicial', 'carga.inicial')
,	('growth_equity_vc', 'Capital de crecimiento', 'carga.inicial', 'carga.inicial')
,	('private_equity', 'Private equity', 'carga.inicial', 'carga.inicial')
,	('corporate_round', 'Ronda corporativa', 'carga.inicial', 'carga.inicial')
,	('convertible_note', 'Nota convertible', 'carga.inicial', 'carga.inicial')
,	('debt_financing', 'Financiamiento por deuda', 'carga.inicial', 'carga.inicial')
,	('equity_crowdfunding', 'Crowdfunding de capital', 'carga.inicial', 'carga.inicial')
,	('product_crowdfunding', 'Crowdfunding de producto', 'carga.inicial', 'carga.inicial')
,	('grant', 'Subvencion', 'carga.inicial', 'carga.inicial')
,	('non_equity_assistance', 'Asistencia sin capital', 'carga.inicial', 'carga.inicial')
,	('initial_coin_offering', 'Oferta inicial de monedas (ICO)', 'carga.inicial', 'carga.inicial')
,	('secondary_market', 'Mercado secundario', 'carga.inicial', 'carga.inicial')
,	('post_ipo_equity', 'Capital post-IPO', 'carga.inicial', 'carga.inicial')
,	('post_ipo_debt', 'Deuda post-IPO', 'carga.inicial', 'carga.inicial')
,	('post_ipo_secondary', 'Secundario post-IPO', 'carga.inicial', 'carga.inicial')
,	('undisclosed', 'No revelado', 'carga.inicial', 'carga.inicial')
,	('other', 'Otro', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_UbicacionTipo" ("Codigo", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('city', 'Ciudad', 'carga.inicial', 'carga.inicial')
,	('region', 'Region', 'carga.inicial', 'carga.inicial')
,	('country', 'Pais', 'carga.inicial', 'carga.inicial')
,	('continent', 'Continente', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_ConfianzaNivel" ("Codigo", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('low', 'Baja', 'carga.inicial', 'carga.inicial')
,	('medium', 'Media', 'carga.inicial', 'carga.inicial')
,	('high', 'Alta', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_CoincidenciaTipo" ("Codigo", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('frase', 'Frase coincidente', 'carga.inicial', 'carga.inicial')
,	('palabra', 'Palabra coincidente', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_Plataforma" ("Dominio", "Nombre", "EsAts", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('linkedin.com', 'LinkedIn', false, 'carga.inicial', 'carga.inicial')
,	('indeed.com', 'Indeed', false, 'carga.inicial', 'carga.inicial')
,	('computrabajo.com', 'Computrabajo', false, 'carga.inicial', 'carga.inicial')
,	('glassdoor.com', 'Glassdoor', false, 'carga.inicial', 'carga.inicial')
,	('occ.com.mx', 'OCCMundial', false, 'carga.inicial', 'carga.inicial')
,	('infojobs.net', 'InfoJobs', false, 'carga.inicial', 'carga.inicial')
,	('bumeran.com.pe', 'Bumeran Peru', false, 'carga.inicial', 'carga.inicial')
,	('greenhouse.io', 'Greenhouse', true, 'carga.inicial', 'carga.inicial')
,	('lever.co', 'Lever', true, 'carga.inicial', 'carga.inicial')
,	('workable.com', 'Workable', true, 'carga.inicial', 'carga.inicial')
,	('ashbyhq.com', 'Ashby', true, 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Dominio") DO NOTHING;

/** ==================== Funciones auxiliares de normalizacion ==================== */
/** Cada F_<Entidad>Asegurar inserta o actualiza una fila de catalogo/entidad y devuelve su Id. */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura un pais por su codigo ISO2 y devuelve su Id. Nulo si el codigo viene vacio.
-- Parametros entrada:
--     p_CodigoIso2 TEXT - Codigo ISO 3166-1 alfa-2
--     p_Nombre TEXT - Nombre del pais (opcional)
--     p_Usuario TEXT - Usuario de auditoria
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PaisAsegurar"(
	p_CodigoIso2 TEXT
	,p_Nombre TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdPais INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_CodigoIso2), '') IS NULL OR LENGTH(BTRIM(p_CodigoIso2)) <> 2 THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_Pais" AS P (
		"CodigoIso2"
		,"Nombre"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		UPPER(BTRIM(p_CodigoIso2))
		,NULLIF(BTRIM(p_Nombre), '')
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("CodigoIso2") DO UPDATE SET
		"Nombre" = COALESCE(EXCLUDED."Nombre", P."Nombre")
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING P."Id" INTO v_IdPais;

	RETURN v_IdPais;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura un continente por su codigo y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_ContinenteAsegurar"(
	p_Codigo TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdContinente INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Codigo), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_Continente" AS C (
		"Codigo"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Codigo)
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Codigo") DO UPDATE SET
		"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING C."Id" INTO v_IdContinente;

	RETURN v_IdContinente;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una industria por su nombre y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_IndustriaAsegurar"(
	p_Nombre TEXT
	,p_CodigoLinkedin INTEGER
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdIndustria INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Nombre), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_Industria" AS I (
		"Nombre"
		,"CodigoLinkedin"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Nombre)
		,p_CodigoLinkedin
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Nombre") DO UPDATE SET
		"CodigoLinkedin" = COALESCE(EXCLUDED."CodigoLinkedin", I."CodigoLinkedin")
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING I."Id" INTO v_IdIndustria;

	RETURN v_IdIndustria;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una fila de un catalogo simple Codigo/Nombre (tipo de palabra clave) y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PalabraClaveTipoAsegurar"(
	p_Codigo TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdPalabraClaveTipo INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Codigo), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_PalabraClaveTipo" AS PCT (
		"Codigo"
		,"Nombre"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Codigo)
		,BTRIM(p_Codigo)
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Codigo") DO UPDATE SET
		"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING PCT."Id" INTO v_IdPalabraClaveTipo;

	RETURN v_IdPalabraClaveTipo;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una categoria de palabra clave (con su padre opcional) y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PalabraClaveCategoriaAsegurar"(
	p_Slug TEXT
	,p_Nombre TEXT
	,p_IdPalabraClaveCategoria_Padre INTEGER
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdPalabraClaveCategoria INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Slug), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_PalabraClaveCategoria" AS PCC (
		"Slug"
		,"Nombre"
		,"IdPalabraClaveCategoria_Padre"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Slug)
		,NULLIF(BTRIM(p_Nombre), '')
		,p_IdPalabraClaveCategoria_Padre
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Slug") DO UPDATE SET
		"Nombre" = COALESCE(EXCLUDED."Nombre", PCC."Nombre")
		,"IdPalabraClaveCategoria_Padre" = COALESCE(EXCLUDED."IdPalabraClaveCategoria_Padre", PCC."IdPalabraClaveCategoria_Padre")
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING PCC."Id" INTO v_IdPalabraClaveCategoria;

	RETURN v_IdPalabraClaveCategoria;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una palabra clave por su slug y devuelve su Id. Los datos nulos no pisan los existentes.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PalabraClaveAsegurar"(
	p_Slug TEXT
	,p_Nombre TEXT
	,p_IdPalabraClaveTipo INTEGER
	,p_IdPalabraClaveCategoria INTEGER
	,p_LogoUrl TEXT
	,p_LogoMiniaturaUrl TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdPalabraClave INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Slug), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_PalabraClave" AS PC (
		"Slug"
		,"Nombre"
		,"IdPalabraClaveTipo"
		,"IdPalabraClaveCategoria"
		,"LogoUrl"
		,"LogoMiniaturaUrl"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		BTRIM(p_Slug)
		,NULLIF(BTRIM(p_Nombre), '')
		,p_IdPalabraClaveTipo
		,p_IdPalabraClaveCategoria
		,NULLIF(p_LogoUrl, '')
		,NULLIF(p_LogoMiniaturaUrl, '')
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Slug") DO UPDATE SET
		"Nombre" = COALESCE(EXCLUDED."Nombre", PC."Nombre")
		,"IdPalabraClaveTipo" = COALESCE(EXCLUDED."IdPalabraClaveTipo", PC."IdPalabraClaveTipo")
		,"IdPalabraClaveCategoria" = COALESCE(EXCLUDED."IdPalabraClaveCategoria", PC."IdPalabraClaveCategoria")
		,"LogoUrl" = COALESCE(EXCLUDED."LogoUrl", PC."LogoUrl")
		,"LogoMiniaturaUrl" = COALESCE(EXCLUDED."LogoMiniaturaUrl", PC."LogoMiniaturaUrl")
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING PC."Id" INTO v_IdPalabraClave;

	RETURN v_IdPalabraClave;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una palabra clave a partir del objeto KeywordExtended de TheirStack
--              (tipo, categoria padre, categoria y palabra) y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PalabraClaveDesdeObjetoAsegurar"(
	p_PalabraClaveJson JSONB
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdPalabraClaveTipo INTEGER;
	v_IdCategoria_Padre INTEGER;
	v_IdCategoria INTEGER;
BEGIN
	IF p_PalabraClaveJson IS NULL OR JSONB_TYPEOF(p_PalabraClaveJson) <> 'object' THEN
		RETURN NULL;
	END IF;

	v_IdPalabraClaveTipo := scr."F_PalabraClaveTipoAsegurar"(p_PalabraClaveJson->>'type', p_Usuario);
	v_IdCategoria_Padre := scr."F_PalabraClaveCategoriaAsegurar"(
		p_PalabraClaveJson->>'parent_category_slug'
		,p_PalabraClaveJson->>'parent_category'
		,NULL
		,p_Usuario
	);
	v_IdCategoria := scr."F_PalabraClaveCategoriaAsegurar"(
		p_PalabraClaveJson->>'category_slug'
		,p_PalabraClaveJson->>'category'
		,v_IdCategoria_Padre
		,p_Usuario
	);

	RETURN scr."F_PalabraClaveAsegurar"(
		p_PalabraClaveJson->>'slug'
		,p_PalabraClaveJson->>'name'
		,v_IdPalabraClaveTipo
		,v_IdCategoria
		,p_PalabraClaveJson->>'logo'
		,p_PalabraClaveJson->>'logo_thumbnail'
		,p_Usuario
	);
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Devuelve el Id de la plataforma de origen de una url. Busca el dominio catalogado
--              mas especifico recorriendo los sufijos del host (pe.computrabajo.com -> computrabajo.com).
--              Si ninguno esta catalogado, registra el host como plataforma nueva sin nombre.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PlataformaObtenerId"(
	p_Url TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_Host TEXT;
	v_Candidato TEXT;
	v_IdPlataforma INTEGER;
BEGIN
	v_Host := LOWER(SUBSTRING(p_Url FROM '^[A-Za-z][A-Za-z0-9+.-]*://([^/:?#]+)'));
	IF v_Host IS NULL THEN
		RETURN NULL;
	END IF;
	v_Host := REGEXP_REPLACE(v_Host, '^www\.', '');

	v_Candidato := v_Host;
	WHILE v_Candidato LIKE '%.%' LOOP
		SELECT P."Id" INTO v_IdPlataforma
		FROM scr."T_Plataforma" P
		WHERE P."Dominio" = v_Candidato
			AND P."Estado" = TRUE;
		IF v_IdPlataforma IS NOT NULL THEN
			RETURN v_IdPlataforma;
		END IF;
		v_Candidato := SUBSTRING(v_Candidato FROM POSITION('.' IN v_Candidato) + 1);
	END LOOP;

	INSERT INTO scr."T_Plataforma" AS P (
		"Dominio"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		v_Host
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("Dominio") DO UPDATE SET
		"FechaModificacion" = NOW()
	RETURNING P."Id" INTO v_IdPlataforma;

	RETURN v_IdPlataforma;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura un inversionista por su nombre y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_InversionistaAsegurar"(
	p_Nombre TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdInversionista INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Nombre), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_Inversionista" AS I (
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
	RETURNING I."Id" INTO v_IdInversionista;

	RETURN v_IdInversionista;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una etiqueta de empresa por su texto y devuelve su Id.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_EtiquetaAsegurar"(
	p_Nombre TEXT
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdEtiqueta INTEGER;
BEGIN
	IF NULLIF(BTRIM(p_Nombre), '') IS NULL THEN
		RETURN NULL;
	END IF;

	INSERT INTO scr."T_Etiqueta" AS E (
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
	RETURNING E."Id" INTO v_IdEtiqueta;

	RETURN v_IdEtiqueta;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una persona del equipo de contratacion (objeto PersonBase) y devuelve su Id.
--              Se identifica por su url de LinkedIn; sin ella, por su nombre completo.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_PersonaAsegurar"(
	p_PersonaJson JSONB
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdPersona INTEGER;
	v_LinkedinUrl TEXT := NULLIF(BTRIM(p_PersonaJson->>'linkedin_url'), '');
	v_NombreCompleto TEXT := NULLIF(BTRIM(p_PersonaJson->>'full_name'), '');
BEGIN
	IF v_LinkedinUrl IS NULL AND v_NombreCompleto IS NULL THEN
		RETURN NULL;
	END IF;

	IF v_LinkedinUrl IS NULL THEN
		SELECT P."Id" INTO v_IdPersona
		FROM scr."T_Persona" P
		WHERE P."NombreCompleto" = v_NombreCompleto
			AND P."LinkedinUrl" IS NULL
		LIMIT 1;
		IF v_IdPersona IS NOT NULL THEN
			RETURN v_IdPersona;
		END IF;
	END IF;

	INSERT INTO scr."T_Persona" AS P (
		"NombreCompleto"
		,"Nombre"
		,"LinkedinUrl"
		,"ImagenUrl"
		,"MiniaturaUrl"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		v_NombreCompleto
		,NULLIF(BTRIM(p_PersonaJson->>'first_name'), '')
		,v_LinkedinUrl
		,NULLIF(p_PersonaJson->>'image_url', '')
		,NULLIF(p_PersonaJson->>'thumbnail_url', '')
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("LinkedinUrl") DO UPDATE SET
		"NombreCompleto" = COALESCE(EXCLUDED."NombreCompleto", P."NombreCompleto")
		,"Nombre" = COALESCE(EXCLUDED."Nombre", P."Nombre")
		,"ImagenUrl" = COALESCE(EXCLUDED."ImagenUrl", P."ImagenUrl")
		,"MiniaturaUrl" = COALESCE(EXCLUDED."MiniaturaUrl", P."MiniaturaUrl")
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING P."Id" INTO v_IdPersona;

	RETURN v_IdPersona;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una ubicacion GeoNames (objeto JobLocation) y devuelve su Id.
--              Se identifica por su id GeoNames; sin el, por su nombre visible.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_UbicacionAsegurar"(
	p_UbicacionJson JSONB
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdUbicacion INTEGER;
	v_IdGeoname INTEGER := (p_UbicacionJson->>'id')::INTEGER;
	v_NombreVisible TEXT := NULLIF(BTRIM(p_UbicacionJson->>'display_name'), '');
	v_IdUbicacionTipo INTEGER;
	v_IdPais INTEGER;
	v_IdContinente INTEGER;
BEGIN
	IF v_IdGeoname IS NULL AND v_NombreVisible IS NULL THEN
		RETURN NULL;
	END IF;

	IF v_IdGeoname IS NULL THEN
		SELECT U."Id" INTO v_IdUbicacion
		FROM scr."T_Ubicacion" U
		WHERE U."NombreVisible" = v_NombreVisible
			AND U."IdGeoname" IS NULL
		LIMIT 1;
		IF v_IdUbicacion IS NOT NULL THEN
			RETURN v_IdUbicacion;
		END IF;
	END IF;

	SELECT UT."Id" INTO v_IdUbicacionTipo
	FROM scr."T_UbicacionTipo" UT
	WHERE UT."Codigo" = p_UbicacionJson->>'type';

	v_IdPais := scr."F_PaisAsegurar"(p_UbicacionJson->>'country_code', p_UbicacionJson->>'country_name', p_Usuario);
	v_IdContinente := scr."F_ContinenteAsegurar"(p_UbicacionJson->>'continent', p_Usuario);

	INSERT INTO scr."T_Ubicacion" AS U (
		"IdGeoname"
		,"Nombre"
		,"IdUbicacionTipo"
		,"CodigoCaracteristica"
		,"IdPais"
		,"Admin1Nombre"
		,"Admin1Codigo"
		,"Admin2Nombre"
		,"Admin2Codigo"
		,"IdContinente"
		,"Latitud"
		,"Longitud"
		,"NombreVisible"
		,"CodigoPostal"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		v_IdGeoname
		,NULLIF(p_UbicacionJson->>'name', '')
		,v_IdUbicacionTipo
		,NULLIF(p_UbicacionJson->>'feature_code', '')
		,v_IdPais
		,NULLIF(p_UbicacionJson->>'admin1_name', '')
		,NULLIF(p_UbicacionJson->>'admin1_code', '')
		,NULLIF(p_UbicacionJson->>'admin2_name', '')
		,NULLIF(p_UbicacionJson->>'admin2_code', '')
		,v_IdContinente
		,(p_UbicacionJson->>'latitude')::DOUBLE PRECISION
		,(p_UbicacionJson->>'longitude')::DOUBLE PRECISION
		,v_NombreVisible
		,NULLIF(p_UbicacionJson->>'postal_code', '')
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("IdGeoname") DO UPDATE SET
		"Nombre" = COALESCE(EXCLUDED."Nombre", U."Nombre")
		,"IdUbicacionTipo" = COALESCE(EXCLUDED."IdUbicacionTipo", U."IdUbicacionTipo")
		,"CodigoCaracteristica" = COALESCE(EXCLUDED."CodigoCaracteristica", U."CodigoCaracteristica")
		,"IdPais" = COALESCE(EXCLUDED."IdPais", U."IdPais")
		,"Admin1Nombre" = COALESCE(EXCLUDED."Admin1Nombre", U."Admin1Nombre")
		,"Admin1Codigo" = COALESCE(EXCLUDED."Admin1Codigo", U."Admin1Codigo")
		,"Admin2Nombre" = COALESCE(EXCLUDED."Admin2Nombre", U."Admin2Nombre")
		,"Admin2Codigo" = COALESCE(EXCLUDED."Admin2Codigo", U."Admin2Codigo")
		,"IdContinente" = COALESCE(EXCLUDED."IdContinente", U."IdContinente")
		,"Latitud" = COALESCE(EXCLUDED."Latitud", U."Latitud")
		,"Longitud" = COALESCE(EXCLUDED."Longitud", U."Longitud")
		,"NombreVisible" = COALESCE(EXCLUDED."NombreVisible", U."NombreVisible")
		,"CodigoPostal" = COALESCE(EXCLUDED."CodigoPostal", U."CodigoPostal")
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING U."Id" INTO v_IdUbicacion;

	RETURN v_IdUbicacion;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una empresa (objeto company de TheirStack) y sus listas: dominios posibles,
--              etiquetas, inversionistas y palabras clave. Devuelve el Id de T_Empresa.
--              Los valores nulos nunca pisan datos ya guardados; cada lista se reemplaza solo
--              si viene en el JSON, para no borrarla con respuestas parciales.
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_EmpresaAsegurar"(
	p_EmpresaJson JSONB
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdEmpresa INTEGER;
	v_IdExterno TEXT := NULLIF(BTRIM(p_EmpresaJson->>'id'), '');
	v_IdIndustria INTEGER;
	v_IdPais INTEGER;
	v_IdFinanciamientoEtapa INTEGER;
	v_Elemento TEXT;
	v_IdRelacionado INTEGER;
BEGIN
	IF p_EmpresaJson IS NULL OR JSONB_TYPEOF(p_EmpresaJson) <> 'object' OR v_IdExterno IS NULL THEN
		RETURN NULL;
	END IF;

	v_IdIndustria := scr."F_IndustriaAsegurar"(p_EmpresaJson->>'industry', (p_EmpresaJson->>'industry_id')::INTEGER, p_Usuario);
	v_IdPais := scr."F_PaisAsegurar"(p_EmpresaJson->>'country_code', p_EmpresaJson->>'country', p_Usuario);

	SELECT FE."Id" INTO v_IdFinanciamientoEtapa
	FROM scr."T_FinanciamientoEtapa" FE
	WHERE FE."Codigo" = p_EmpresaJson->>'funding_stage';

	INSERT INTO scr."T_Empresa" AS E (
		"IdExterno"
		,"Nombre"
		,"Dominio"
		,"Url"
		,"UrlOrigen"
		,"LinkedinUrl"
		,"LinkedinId"
		,"ApolloId"
		,"IdIndustria"
		,"IdPais"
		,"Ciudad"
		,"CodigoPostal"
		,"EmpleadoCantidad"
		,"EmpleadoRango"
		,"FundacionAnio"
		,"IngresoAnualUsd"
		,"IngresoAnualTexto"
		,"FinanciamientoTotalUsd"
		,"IdFinanciamientoEtapa"
		,"UltimaRondaFecha"
		,"UltimaRondaMontoTexto"
		,"EsAgenciaReclutamiento"
		,"YcLote"
		,"BolsaSimbolo"
		,"BolsaMercado"
		,"RankingAlexa"
		,"LogoUrl"
		,"DescripcionLarga"
		,"DescripcionSeo"
		,"TieneDatoOculto"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		v_IdExterno
		,COALESCE(NULLIF(BTRIM(p_EmpresaJson->>'name'), ''), v_IdExterno)
		,NULLIF(p_EmpresaJson->>'domain', '')
		,NULLIF(p_EmpresaJson->>'url', '')
		,NULLIF(p_EmpresaJson->>'url_source', '')
		,NULLIF(p_EmpresaJson->>'linkedin_url', '')
		,NULLIF(p_EmpresaJson->>'linkedin_id', '')
		,NULLIF(p_EmpresaJson->>'apollo_id', '')
		,v_IdIndustria
		,v_IdPais
		,NULLIF(p_EmpresaJson->>'city', '')
		,NULLIF(p_EmpresaJson->>'postal_code', '')
		,(p_EmpresaJson->>'employee_count')::INTEGER
		,NULLIF(p_EmpresaJson->>'employee_count_range', '')
		,(p_EmpresaJson->>'founded_year')::INTEGER
		,(p_EmpresaJson->>'annual_revenue_usd')::NUMERIC
		,NULLIF(p_EmpresaJson->>'annual_revenue_usd_readable', '')
		,(p_EmpresaJson->>'total_funding_usd')::BIGINT
		,v_IdFinanciamientoEtapa
		,(p_EmpresaJson->>'last_funding_round_date')::DATE
		,NULLIF(p_EmpresaJson->>'last_funding_round_amount_readable', '')
		,(p_EmpresaJson->>'is_recruiting_agency')::BOOLEAN
		,NULLIF(p_EmpresaJson->>'yc_batch', '')
		,NULLIF(p_EmpresaJson->>'publicly_traded_symbol', '')
		,NULLIF(p_EmpresaJson->>'publicly_traded_exchange', '')
		,(p_EmpresaJson->>'alexa_ranking')::INTEGER
		,NULLIF(p_EmpresaJson->>'logo', '')
		,NULLIF(p_EmpresaJson->>'long_description', '')
		,NULLIF(p_EmpresaJson->>'seo_description', '')
		,COALESCE((p_EmpresaJson->>'has_blurred_data')::BOOLEAN, FALSE)
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("IdExterno") DO UPDATE SET
		"Nombre" = COALESCE(NULLIF(BTRIM(p_EmpresaJson->>'name'), ''), E."Nombre")
		,"Dominio" = COALESCE(EXCLUDED."Dominio", E."Dominio")
		,"Url" = COALESCE(EXCLUDED."Url", E."Url")
		,"UrlOrigen" = COALESCE(EXCLUDED."UrlOrigen", E."UrlOrigen")
		,"LinkedinUrl" = COALESCE(EXCLUDED."LinkedinUrl", E."LinkedinUrl")
		,"LinkedinId" = COALESCE(EXCLUDED."LinkedinId", E."LinkedinId")
		,"ApolloId" = COALESCE(EXCLUDED."ApolloId", E."ApolloId")
		,"IdIndustria" = COALESCE(EXCLUDED."IdIndustria", E."IdIndustria")
		,"IdPais" = COALESCE(EXCLUDED."IdPais", E."IdPais")
		,"Ciudad" = COALESCE(EXCLUDED."Ciudad", E."Ciudad")
		,"CodigoPostal" = COALESCE(EXCLUDED."CodigoPostal", E."CodigoPostal")
		,"EmpleadoCantidad" = COALESCE(EXCLUDED."EmpleadoCantidad", E."EmpleadoCantidad")
		,"EmpleadoRango" = COALESCE(EXCLUDED."EmpleadoRango", E."EmpleadoRango")
		,"FundacionAnio" = COALESCE(EXCLUDED."FundacionAnio", E."FundacionAnio")
		,"IngresoAnualUsd" = COALESCE(EXCLUDED."IngresoAnualUsd", E."IngresoAnualUsd")
		,"IngresoAnualTexto" = COALESCE(EXCLUDED."IngresoAnualTexto", E."IngresoAnualTexto")
		,"FinanciamientoTotalUsd" = COALESCE(EXCLUDED."FinanciamientoTotalUsd", E."FinanciamientoTotalUsd")
		,"IdFinanciamientoEtapa" = COALESCE(EXCLUDED."IdFinanciamientoEtapa", E."IdFinanciamientoEtapa")
		,"UltimaRondaFecha" = COALESCE(EXCLUDED."UltimaRondaFecha", E."UltimaRondaFecha")
		,"UltimaRondaMontoTexto" = COALESCE(EXCLUDED."UltimaRondaMontoTexto", E."UltimaRondaMontoTexto")
		,"EsAgenciaReclutamiento" = COALESCE(EXCLUDED."EsAgenciaReclutamiento", E."EsAgenciaReclutamiento")
		,"YcLote" = COALESCE(EXCLUDED."YcLote", E."YcLote")
		,"BolsaSimbolo" = COALESCE(EXCLUDED."BolsaSimbolo", E."BolsaSimbolo")
		,"BolsaMercado" = COALESCE(EXCLUDED."BolsaMercado", E."BolsaMercado")
		,"RankingAlexa" = COALESCE(EXCLUDED."RankingAlexa", E."RankingAlexa")
		,"LogoUrl" = COALESCE(EXCLUDED."LogoUrl", E."LogoUrl")
		,"DescripcionLarga" = COALESCE(EXCLUDED."DescripcionLarga", E."DescripcionLarga")
		,"DescripcionSeo" = COALESCE(EXCLUDED."DescripcionSeo", E."DescripcionSeo")
		,"TieneDatoOculto" = EXCLUDED."TieneDatoOculto"
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING E."Id" INTO v_IdEmpresa;

	/** Dominios posibles */
	IF JSONB_TYPEOF(p_EmpresaJson->'possible_domains') = 'array' THEN
		DELETE FROM scr."T_EmpresaDominio" ED WHERE ED."IdEmpresa" = v_IdEmpresa;
		FOR v_Elemento IN SELECT DISTINCT BTRIM(EL.Valor) FROM JSONB_ARRAY_ELEMENTS_TEXT(p_EmpresaJson->'possible_domains') AS EL(Valor) WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL LOOP
			INSERT INTO scr."T_EmpresaDominio" ("IdEmpresa", "Dominio", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (v_IdEmpresa, v_Elemento, p_Usuario, p_Usuario);
		END LOOP;
	END IF;

	/** Etiquetas: company_tags (vigente) y company_keywords (obsoleto) */
	IF JSONB_TYPEOF(p_EmpresaJson->'company_tags') = 'array' OR JSONB_TYPEOF(p_EmpresaJson->'company_keywords') = 'array' THEN
		DELETE FROM scr."T_EmpresaEtiqueta" EE WHERE EE."IdEmpresa" = v_IdEmpresa;
		IF JSONB_TYPEOF(p_EmpresaJson->'company_tags') = 'array' THEN
			FOR v_Elemento IN SELECT DISTINCT BTRIM(EL.Valor) FROM JSONB_ARRAY_ELEMENTS_TEXT(p_EmpresaJson->'company_tags') AS EL(Valor) WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL LOOP
				v_IdRelacionado := scr."F_EtiquetaAsegurar"(v_Elemento, p_Usuario);
				INSERT INTO scr."T_EmpresaEtiqueta" AS EE ("IdEmpresa", "IdEtiqueta", "EsEtiquetaVigente", "UsuarioCreacion", "UsuarioModificacion")
				VALUES (v_IdEmpresa, v_IdRelacionado, TRUE, p_Usuario, p_Usuario)
				ON CONFLICT ("IdEmpresa", "IdEtiqueta") DO UPDATE SET "EsEtiquetaVigente" = TRUE;
			END LOOP;
		END IF;
		IF JSONB_TYPEOF(p_EmpresaJson->'company_keywords') = 'array' THEN
			FOR v_Elemento IN SELECT DISTINCT BTRIM(EL.Valor) FROM JSONB_ARRAY_ELEMENTS_TEXT(p_EmpresaJson->'company_keywords') AS EL(Valor) WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL LOOP
				v_IdRelacionado := scr."F_EtiquetaAsegurar"(v_Elemento, p_Usuario);
				INSERT INTO scr."T_EmpresaEtiqueta" AS EE ("IdEmpresa", "IdEtiqueta", "EsPalabraClaveObsoleta", "UsuarioCreacion", "UsuarioModificacion")
				VALUES (v_IdEmpresa, v_IdRelacionado, TRUE, p_Usuario, p_Usuario)
				ON CONFLICT ("IdEmpresa", "IdEtiqueta") DO UPDATE SET "EsPalabraClaveObsoleta" = TRUE;
			END LOOP;
		END IF;
	END IF;

	/** Inversionistas */
	IF JSONB_TYPEOF(p_EmpresaJson->'investors') = 'array' THEN
		DELETE FROM scr."T_EmpresaInversionista" EI WHERE EI."IdEmpresa" = v_IdEmpresa;
		FOR v_Elemento IN SELECT DISTINCT BTRIM(EL.Valor) FROM JSONB_ARRAY_ELEMENTS_TEXT(p_EmpresaJson->'investors') AS EL(Valor) WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL LOOP
			v_IdRelacionado := scr."F_InversionistaAsegurar"(v_Elemento, p_Usuario);
			INSERT INTO scr."T_EmpresaInversionista" ("IdEmpresa", "IdInversionista", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (v_IdEmpresa, v_IdRelacionado, p_Usuario, p_Usuario)
			ON CONFLICT ("IdEmpresa", "IdInversionista") DO NOTHING;
		END LOOP;
	END IF;

	/** Palabras clave y tecnologias detectadas en las ofertas de la empresa */
	IF JSONB_TYPEOF(p_EmpresaJson->'keyword_slugs') = 'array' OR JSONB_TYPEOF(p_EmpresaJson->'technology_slugs') = 'array' THEN
		DELETE FROM scr."T_EmpresaPalabraClave" EPC WHERE EPC."IdEmpresa" = v_IdEmpresa;
		FOR v_Elemento IN
			SELECT DISTINCT BTRIM(EL.Valor)
			FROM JSONB_ARRAY_ELEMENTS_TEXT(COALESCE(p_EmpresaJson->'keyword_slugs', '[]'::JSONB) || COALESCE(NULLIF(p_EmpresaJson->'technology_slugs', 'null'::JSONB), '[]'::JSONB)) AS EL(Valor)
			WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL
		LOOP
			v_IdRelacionado := scr."F_PalabraClaveAsegurar"(v_Elemento, NULL, NULL, NULL, NULL, NULL, p_Usuario);
			INSERT INTO scr."T_EmpresaPalabraClave" ("IdEmpresa", "IdPalabraClave", "EsTecnologia", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (
				v_IdEmpresa
				,v_IdRelacionado
				,COALESCE(p_EmpresaJson->'technology_slugs', '[]'::JSONB) @> TO_JSONB(v_Elemento)
				,p_Usuario
				,p_Usuario
			);
		END LOOP;
	END IF;

	RETURN v_IdEmpresa;
END;
$$;

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Asegura una oferta (objeto job de TheirStack, completo o resumido) y sus listas:
--              paises, ciudades, continentes, ubicaciones, tipos de empleo, palabras clave,
--              equipo de contratacion y roles de jefatura. Devuelve el Id de T_Oferta.
--              Los valores nulos nunca pisan datos ya guardados; cada lista se reemplaza solo
--              si viene en el JSON (las ofertas resumidas de jobs_found no borran el detalle).
-- =============================================
CREATE OR REPLACE FUNCTION scr."F_OfertaAsegurar"(
	p_OfertaJson JSONB
	,p_IdEmpresa INTEGER
	,p_Usuario TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
	v_IdOferta INTEGER;
	v_IdExterno BIGINT := (p_OfertaJson->>'id')::BIGINT;
	v_UrlOrigen TEXT := COALESCE(NULLIF(p_OfertaJson->>'source_url', ''), NULLIF(p_OfertaJson->>'url', ''));
	v_IdPuestoNivel INTEGER;
	v_IdSalarioPeriodo INTEGER;
	v_Elemento TEXT;
	v_ElementoJson JSONB;
	v_Posicion INTEGER;
	v_IdRelacionado INTEGER;
BEGIN
	IF p_OfertaJson IS NULL OR v_IdExterno IS NULL THEN
		RETURN NULL;
	END IF;

	SELECT PN."Id" INTO v_IdPuestoNivel FROM scr."T_PuestoNivel" PN WHERE PN."Codigo" = p_OfertaJson->>'seniority';
	SELECT SP."Id" INTO v_IdSalarioPeriodo FROM scr."T_SalarioPeriodo" SP WHERE SP."Codigo" = p_OfertaJson->>'salary_period';

	INSERT INTO scr."T_Oferta" AS O (
		"IdExterno"
		,"IdEmpresa"
		,"Puesto"
		,"PuestoNormalizado"
		,"EmpresaNombrePublicado"
		,"EmpresaDominio"
		,"Url"
		,"UrlFinal"
		,"UrlOrigen"
		,"IdPlataforma"
		,"FechaPublicacion"
		,"FechaDescubrimiento"
		,"FechaCierre"
		,"EsRepublicada"
		,"FechaRepublicacion"
		,"IdPuestoNivel"
		,"EsRemoto"
		,"EsHibrido"
		,"EsPostulacionRapida"
		,"UbicacionTexto"
		,"UbicacionCorta"
		,"UbicacionLarga"
		,"RegionCodigo"
		,"CodigoPostal"
		,"Latitud"
		,"Longitud"
		,"IdPais"
		,"SalarioTexto"
		,"SalarioMinimoAnual"
		,"SalarioMaximoAnual"
		,"SalarioMinimoAnualUsd"
		,"SalarioMaximoAnualUsd"
		,"SalarioPromedioAnualUsd"
		,"MonedaCodigo"
		,"IdSalarioPeriodo"
		,"SalarioMinimo"
		,"SalarioMaximo"
		,"Descripcion"
		,"TieneDatoOculto"
		,"UsuarioCreacion"
		,"UsuarioModificacion"
	)
	VALUES (
		v_IdExterno
		,p_IdEmpresa
		,NULLIF(BTRIM(p_OfertaJson->>'job_title'), '')
		,NULLIF(p_OfertaJson->>'normalized_title', '')
		,NULLIF(p_OfertaJson->>'company', '')
		,NULLIF(p_OfertaJson->>'company_domain', '')
		,NULLIF(p_OfertaJson->>'url', '')
		,NULLIF(p_OfertaJson->>'final_url', '')
		,v_UrlOrigen
		,scr."F_PlataformaObtenerId"(v_UrlOrigen, p_Usuario)
		,(p_OfertaJson->>'date_posted')::DATE
		,(p_OfertaJson->>'discovered_at')::TIMESTAMPTZ
		,(p_OfertaJson->>'closed_at')::TIMESTAMPTZ
		,(p_OfertaJson->>'reposted')::BOOLEAN
		,(p_OfertaJson->>'date_reposted')::DATE
		,v_IdPuestoNivel
		,(p_OfertaJson->>'remote')::BOOLEAN
		,(p_OfertaJson->>'hybrid')::BOOLEAN
		,(p_OfertaJson->>'easy_apply')::BOOLEAN
		,NULLIF(p_OfertaJson->>'location', '')
		,NULLIF(p_OfertaJson->>'short_location', '')
		,NULLIF(p_OfertaJson->>'long_location', '')
		,NULLIF(p_OfertaJson->>'state_code', '')
		,NULLIF(p_OfertaJson->>'postal_code', '')
		,(p_OfertaJson->>'latitude')::DOUBLE PRECISION
		,(p_OfertaJson->>'longitude')::DOUBLE PRECISION
		,scr."F_PaisAsegurar"(p_OfertaJson->>'country_code', p_OfertaJson->>'country', p_Usuario)
		,NULLIF(p_OfertaJson->>'salary_string', '')
		,(p_OfertaJson->>'min_annual_salary')::NUMERIC
		,(p_OfertaJson->>'max_annual_salary')::NUMERIC
		,(p_OfertaJson->>'min_annual_salary_usd')::NUMERIC
		,(p_OfertaJson->>'max_annual_salary_usd')::NUMERIC
		,(p_OfertaJson->>'avg_annual_salary_usd')::NUMERIC
		,NULLIF(p_OfertaJson->>'salary_currency', '')
		,v_IdSalarioPeriodo
		,(p_OfertaJson->>'min_salary')::NUMERIC
		,(p_OfertaJson->>'max_salary')::NUMERIC
		,NULLIF(p_OfertaJson->>'description', '')
		,COALESCE((p_OfertaJson->>'has_blurred_data')::BOOLEAN, FALSE)
		,p_Usuario
		,p_Usuario
	)
	ON CONFLICT ("IdExterno") DO UPDATE SET
		"IdEmpresa" = COALESCE(EXCLUDED."IdEmpresa", O."IdEmpresa")
		,"Puesto" = COALESCE(EXCLUDED."Puesto", O."Puesto")
		,"PuestoNormalizado" = COALESCE(EXCLUDED."PuestoNormalizado", O."PuestoNormalizado")
		,"EmpresaNombrePublicado" = COALESCE(EXCLUDED."EmpresaNombrePublicado", O."EmpresaNombrePublicado")
		,"EmpresaDominio" = COALESCE(EXCLUDED."EmpresaDominio", O."EmpresaDominio")
		,"Url" = COALESCE(EXCLUDED."Url", O."Url")
		,"UrlFinal" = COALESCE(EXCLUDED."UrlFinal", O."UrlFinal")
		,"UrlOrigen" = COALESCE(EXCLUDED."UrlOrigen", O."UrlOrigen")
		,"IdPlataforma" = COALESCE(EXCLUDED."IdPlataforma", O."IdPlataforma")
		,"FechaPublicacion" = COALESCE(EXCLUDED."FechaPublicacion", O."FechaPublicacion")
		,"FechaDescubrimiento" = COALESCE(EXCLUDED."FechaDescubrimiento", O."FechaDescubrimiento")
		,"FechaCierre" = COALESCE(EXCLUDED."FechaCierre", O."FechaCierre")
		,"EsRepublicada" = COALESCE(EXCLUDED."EsRepublicada", O."EsRepublicada")
		,"FechaRepublicacion" = COALESCE(EXCLUDED."FechaRepublicacion", O."FechaRepublicacion")
		,"IdPuestoNivel" = COALESCE(EXCLUDED."IdPuestoNivel", O."IdPuestoNivel")
		,"EsRemoto" = COALESCE(EXCLUDED."EsRemoto", O."EsRemoto")
		,"EsHibrido" = COALESCE(EXCLUDED."EsHibrido", O."EsHibrido")
		,"EsPostulacionRapida" = COALESCE(EXCLUDED."EsPostulacionRapida", O."EsPostulacionRapida")
		,"UbicacionTexto" = COALESCE(EXCLUDED."UbicacionTexto", O."UbicacionTexto")
		,"UbicacionCorta" = COALESCE(EXCLUDED."UbicacionCorta", O."UbicacionCorta")
		,"UbicacionLarga" = COALESCE(EXCLUDED."UbicacionLarga", O."UbicacionLarga")
		,"RegionCodigo" = COALESCE(EXCLUDED."RegionCodigo", O."RegionCodigo")
		,"CodigoPostal" = COALESCE(EXCLUDED."CodigoPostal", O."CodigoPostal")
		,"Latitud" = COALESCE(EXCLUDED."Latitud", O."Latitud")
		,"Longitud" = COALESCE(EXCLUDED."Longitud", O."Longitud")
		,"IdPais" = COALESCE(EXCLUDED."IdPais", O."IdPais")
		,"SalarioTexto" = COALESCE(EXCLUDED."SalarioTexto", O."SalarioTexto")
		,"SalarioMinimoAnual" = COALESCE(EXCLUDED."SalarioMinimoAnual", O."SalarioMinimoAnual")
		,"SalarioMaximoAnual" = COALESCE(EXCLUDED."SalarioMaximoAnual", O."SalarioMaximoAnual")
		,"SalarioMinimoAnualUsd" = COALESCE(EXCLUDED."SalarioMinimoAnualUsd", O."SalarioMinimoAnualUsd")
		,"SalarioMaximoAnualUsd" = COALESCE(EXCLUDED."SalarioMaximoAnualUsd", O."SalarioMaximoAnualUsd")
		,"SalarioPromedioAnualUsd" = COALESCE(EXCLUDED."SalarioPromedioAnualUsd", O."SalarioPromedioAnualUsd")
		,"MonedaCodigo" = COALESCE(EXCLUDED."MonedaCodigo", O."MonedaCodigo")
		,"IdSalarioPeriodo" = COALESCE(EXCLUDED."IdSalarioPeriodo", O."IdSalarioPeriodo")
		,"SalarioMinimo" = COALESCE(EXCLUDED."SalarioMinimo", O."SalarioMinimo")
		,"SalarioMaximo" = COALESCE(EXCLUDED."SalarioMaximo", O."SalarioMaximo")
		,"Descripcion" = COALESCE(EXCLUDED."Descripcion", O."Descripcion")
		,"TieneDatoOculto" = EXCLUDED."TieneDatoOculto"
		,"UsuarioModificacion" = EXCLUDED."UsuarioModificacion"
		,"FechaModificacion" = NOW()
	RETURNING O."Id" INTO v_IdOferta;

	/** Paises (country_codes) */
	IF JSONB_TYPEOF(p_OfertaJson->'country_codes') = 'array' THEN
		DELETE FROM scr."T_OfertaPais" OP WHERE OP."IdOferta" = v_IdOferta;
		FOR v_Elemento IN SELECT DISTINCT UPPER(BTRIM(EL.Valor)) FROM JSONB_ARRAY_ELEMENTS_TEXT(p_OfertaJson->'country_codes') AS EL(Valor) WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL LOOP
			v_IdRelacionado := scr."F_PaisAsegurar"(v_Elemento, NULL, p_Usuario);
			IF v_IdRelacionado IS NOT NULL THEN
				INSERT INTO scr."T_OfertaPais" ("IdOferta", "IdPais", "UsuarioCreacion", "UsuarioModificacion")
				VALUES (v_IdOferta, v_IdRelacionado, p_Usuario, p_Usuario)
				ON CONFLICT ("IdOferta", "IdPais") DO NOTHING;
			END IF;
		END LOOP;
	END IF;

	/** Ciudades (cities) */
	IF JSONB_TYPEOF(p_OfertaJson->'cities') = 'array' THEN
		DELETE FROM scr."T_OfertaCiudad" OC WHERE OC."IdOferta" = v_IdOferta;
		FOR v_Elemento IN SELECT DISTINCT BTRIM(EL.Valor) FROM JSONB_ARRAY_ELEMENTS_TEXT(p_OfertaJson->'cities') AS EL(Valor) WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL LOOP
			INSERT INTO scr."T_OfertaCiudad" ("IdOferta", "Nombre", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (v_IdOferta, v_Elemento, p_Usuario, p_Usuario);
		END LOOP;
	END IF;

	/** Continentes (continents) */
	IF JSONB_TYPEOF(p_OfertaJson->'continents') = 'array' THEN
		DELETE FROM scr."T_OfertaContinente" OCO WHERE OCO."IdOferta" = v_IdOferta;
		FOR v_Elemento IN SELECT DISTINCT BTRIM(EL.Valor) FROM JSONB_ARRAY_ELEMENTS_TEXT(p_OfertaJson->'continents') AS EL(Valor) WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL LOOP
			v_IdRelacionado := scr."F_ContinenteAsegurar"(v_Elemento, p_Usuario);
			INSERT INTO scr."T_OfertaContinente" ("IdOferta", "IdContinente", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (v_IdOferta, v_IdRelacionado, p_Usuario, p_Usuario)
			ON CONFLICT ("IdOferta", "IdContinente") DO NOTHING;
		END LOOP;
	END IF;

	/** Ubicaciones GeoNames (locations) */
	IF JSONB_TYPEOF(p_OfertaJson->'locations') = 'array' THEN
		DELETE FROM scr."T_OfertaUbicacion" OU WHERE OU."IdOferta" = v_IdOferta;
		FOR v_ElementoJson, v_Posicion IN SELECT EL.Valor, EL.Posicion FROM JSONB_ARRAY_ELEMENTS(p_OfertaJson->'locations') WITH ORDINALITY AS EL(Valor, Posicion) LOOP
			v_IdRelacionado := scr."F_UbicacionAsegurar"(v_ElementoJson, p_Usuario);
			IF v_IdRelacionado IS NOT NULL THEN
				INSERT INTO scr."T_OfertaUbicacion" ("IdOferta", "IdUbicacion", "Posicion", "UsuarioCreacion", "UsuarioModificacion")
				VALUES (v_IdOferta, v_IdRelacionado, v_Posicion, p_Usuario, p_Usuario)
				ON CONFLICT ("IdOferta", "IdUbicacion") DO NOTHING;
			END IF;
		END LOOP;
	END IF;

	/** Tipos de empleo (employment_statuses) */
	IF JSONB_TYPEOF(p_OfertaJson->'employment_statuses') = 'array' THEN
		DELETE FROM scr."T_OfertaEmpleoTipo" OET WHERE OET."IdOferta" = v_IdOferta;
		INSERT INTO scr."T_OfertaEmpleoTipo" ("IdOferta", "IdEmpleoTipo", "UsuarioCreacion", "UsuarioModificacion")
		SELECT DISTINCT
			v_IdOferta
			,ET."Id"
			,p_Usuario
			,p_Usuario
		FROM JSONB_ARRAY_ELEMENTS_TEXT(p_OfertaJson->'employment_statuses') AS EL(Valor)
			INNER JOIN scr."T_EmpleoTipo" ET ON ET."Codigo" = EL.Valor;
	END IF;

	/** Palabras clave y tecnologias (keyword_slugs y technology_slugs) */
	IF JSONB_TYPEOF(p_OfertaJson->'keyword_slugs') = 'array' OR JSONB_TYPEOF(p_OfertaJson->'technology_slugs') = 'array' THEN
		DELETE FROM scr."T_OfertaPalabraClave" OPC WHERE OPC."IdOferta" = v_IdOferta;
		FOR v_Elemento IN
			SELECT DISTINCT BTRIM(EL.Valor)
			FROM JSONB_ARRAY_ELEMENTS_TEXT(COALESCE(p_OfertaJson->'keyword_slugs', '[]'::JSONB) || COALESCE(p_OfertaJson->'technology_slugs', '[]'::JSONB)) AS EL(Valor)
			WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL
		LOOP
			v_IdRelacionado := scr."F_PalabraClaveAsegurar"(v_Elemento, NULL, NULL, NULL, NULL, NULL, p_Usuario);
			INSERT INTO scr."T_OfertaPalabraClave" ("IdOferta", "IdPalabraClave", "EsTecnologia", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (
				v_IdOferta
				,v_IdRelacionado
				,COALESCE(p_OfertaJson->'technology_slugs', '[]'::JSONB) @> TO_JSONB(v_Elemento)
				,p_Usuario
				,p_Usuario
			);
		END LOOP;
	END IF;

	/** Equipo de contratacion (hiring_team) */
	IF JSONB_TYPEOF(p_OfertaJson->'hiring_team') = 'array' THEN
		DELETE FROM scr."T_OfertaEquipoContratacion" OEC WHERE OEC."IdOferta" = v_IdOferta;
		FOR v_ElementoJson IN SELECT EL.Valor FROM JSONB_ARRAY_ELEMENTS(p_OfertaJson->'hiring_team') AS EL(Valor) LOOP
			v_IdRelacionado := scr."F_PersonaAsegurar"(v_ElementoJson, p_Usuario);
			IF v_IdRelacionado IS NOT NULL THEN
				INSERT INTO scr."T_OfertaEquipoContratacion" AS OEC ("IdOferta", "IdPersona", "Rol", "UsuarioCreacion", "UsuarioModificacion")
				VALUES (v_IdOferta, v_IdRelacionado, NULLIF(v_ElementoJson->>'role', ''), p_Usuario, p_Usuario)
				ON CONFLICT ("IdOferta", "IdPersona") DO UPDATE SET "Rol" = COALESCE(EXCLUDED."Rol", OEC."Rol");
			END IF;
		END LOOP;
	END IF;

	/** Roles de jefatura (manager_roles) */
	IF JSONB_TYPEOF(p_OfertaJson->'manager_roles') = 'array' THEN
		DELETE FROM scr."T_OfertaJefaturaRol" OJR WHERE OJR."IdOferta" = v_IdOferta;
		FOR v_Elemento IN SELECT DISTINCT BTRIM(EL.Valor) FROM JSONB_ARRAY_ELEMENTS_TEXT(p_OfertaJson->'manager_roles') AS EL(Valor) WHERE NULLIF(BTRIM(EL.Valor), '') IS NOT NULL LOOP
			INSERT INTO scr."T_OfertaJefaturaRol" ("IdOferta", "Descripcion", "UsuarioCreacion", "UsuarioModificacion")
			VALUES (v_IdOferta, v_Elemento, p_Usuario, p_Usuario);
		END LOOP;
	END IF;

	RETURN v_IdOferta;
END;
$$;

/** ==================== Procedimientos (funciones invocables por la API) ==================== */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Registra una busqueda en la capa cruda: guarda la solicitud y la respuesta completas en
--              T_Consulta y descompone la solicitud en T_ConsultaParametro y T_ConsultaParametroValor.
--              Devuelve el Id de la consulta creada.
-- Parametros entrada:
--     p_CodigoConsultaTipo TEXT - jobs o companies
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
	v_IdConsultaParametro INTEGER;
	v_Parametro RECORD;
BEGIN
	SELECT CT."Id" INTO v_IdConsultaTipo
	FROM scr."T_ConsultaTipo" CT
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
		,COALESCE(JSONB_ARRAY_LENGTH(CASE WHEN JSONB_TYPEOF(p_RespuestaJson->'data') = 'array' THEN p_RespuestaJson->'data' END), 0)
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

/** ==================== Vista de consulta para analisis ==================== */

-- =============================================
-- Author: Joseph Llanque
-- Fecha Creacion: 2026-11-27
-- Descripcion: Ofertas con su empresa, nivel, plataforma de origen, pais y periodo de salario
--              resueltos a texto, listas para analizar o exportar.
-- =============================================
CREATE OR REPLACE VIEW scr."V_OfertaDetalle"
WITH (security_invoker = true)
AS
SELECT
	O."Id" AS "IdOferta"
	,O."IdExterno" AS "IdExternoOferta"
	,O."Puesto"
	,O."PuestoNormalizado"
	,E."Id" AS "IdEmpresa"
	,E."Nombre" AS "EmpresaNombre"
	,E."Dominio" AS "EmpresaDominio"
	,I."Nombre" AS "IndustriaNombre"
	,PN."Nombre" AS "PuestoNivelNombre"
	,O."EsRemoto"
	,O."EsHibrido"
	,P."CodigoIso2" AS "PaisCodigo"
	,P."Nombre" AS "PaisNombre"
	,O."UbicacionCorta"
	,PL."Dominio" AS "PlataformaDominio"
	,PL."Nombre" AS "PlataformaNombre"
	,PL."EsAts" AS "PlataformaEsAts"
	,O."FechaPublicacion"
	,O."FechaDescubrimiento"
	,O."FechaCierre"
	,O."SalarioMinimoAnualUsd"
	,O."SalarioMaximoAnualUsd"
	,O."SalarioPromedioAnualUsd"
	,O."MonedaCodigo"
	,SP."Nombre" AS "SalarioPeriodoNombre"
	,O."Url"
	,O."UrlOrigen"
FROM scr."T_Oferta" O
	LEFT JOIN scr."T_Empresa" E ON E."Id" = O."IdEmpresa" AND E."Estado" = TRUE
	LEFT JOIN scr."T_Industria" I ON I."Id" = E."IdIndustria" AND I."Estado" = TRUE
	LEFT JOIN scr."T_PuestoNivel" PN ON PN."Id" = O."IdPuestoNivel" AND PN."Estado" = TRUE
	LEFT JOIN scr."T_Pais" P ON P."Id" = O."IdPais" AND P."Estado" = TRUE
	LEFT JOIN scr."T_Plataforma" PL ON PL."Id" = O."IdPlataforma" AND PL."Estado" = TRUE
	LEFT JOIN scr."T_SalarioPeriodo" SP ON SP."Id" = O."IdSalarioPeriodo" AND SP."Estado" = TRUE
WHERE O."Estado" = TRUE;

COMMENT ON VIEW scr."V_OfertaDetalle" IS 'Ofertas con empresa, industria, nivel, pais, plataforma de origen y salario resueltos a texto.';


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
