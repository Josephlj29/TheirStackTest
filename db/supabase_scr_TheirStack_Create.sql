/*
	Base de Datos: Supabase - proyecto de pruebas Integra Scraping Test (PostgreSQL)
	Objeto: esquema scr (65 tablas, 2 vistas, funciones de carga, procesamiento y lectura)
	Tipo de Cambio: CREATE SCHEMA / CREATE TABLE / CREATE VIEW / CREATE FUNCTION - Modelo nuevo
	Autor: Joseph Llanque
	Fecha: 2026-11-27
	Requerimiento: Integra Scraping Test - Almacenamiento temporal de datos de TheirStack, EnrichLayer y Crustdata
	Modificado por: Joseph Llanque - 2026-11-30 - Se agrega el modulo de perfiles de personas y empresas (EnrichLayer y Crustdata).
	Modificado por: Joseph Llanque - 2026-12-01 - Se agrega el modulo de lotes de enriquecimiento de perfiles (T_LoteEnriquecimiento*, catalogos y funciones SP_LoteEnriquecimiento*).
	Descripcion: Guarda cada consulta a TheirStack, EnrichLayer o Crustdata en dos capas. Capa cruda: T_Consulta con la
		solicitud y la respuesta JSON completas (nada se pierde y se puede reprocesar sin gastar creditos).
		Capa normalizada: ofertas, empresas, ubicaciones, palabras clave, personas y catalogos, mas las
		tablas puente que registran que trajo cada consulta y las metricas de ese momento. Los perfiles de
		personas y empresas de EnrichLayer y Crustdata se normalizan en T_PerfilPersona y T_PerfilEmpresa. Los lotes de
		enriquecimiento (T_LoteEnriquecimiento y sus registros, intentos y resultados) guardan la cascada por proveedor
		sin celulares, correos ni nombres de los leads.

	Uso:
		1. SELECT * FROM scr."SP_ConsultaRegistrar"(...)  -> guarda la capa cruda y devuelve el Id.
		2. SELECT * FROM scr."SP_ConsultaProcesar"(Id, Usuario) -> normaliza (reejecutable).
		Por la API de datos (POST /rest/v1/rpc/SP_ConsultaRegistrar con Content-Profile: scr) las claves
		del JSON van en minusculas: p_codigoconsultatipo, p_cuerposolicitud, p_idconsulta, p_usuario, etc.
		(PostgreSQL guarda en minusculas los nombres de parametros declarados sin comillas).

	Este archivo se genera con db/generador (node generate.mjs functions.sql functions_perfil.sql functions_lote.sql <salida>); no editarlo a mano.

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
COMMENT ON SCHEMA scr IS 'Integra Scraping Test: datos obtenidos de TheirStack, EnrichLayer y Crustdata (capa cruda y normalizada).';

/** ==================== Tablas ==================== */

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

CREATE TABLE IF NOT EXISTS scr."T_ConsultaTipo"
(
	"Id" integer GENERATED ALWAYS AS IDENTITY
	,"Codigo" varchar(20) NOT NULL
	,"Nombre" varchar(100) NOT NULL
	,"Endpoint" varchar(100) NOT NULL
	,"IdProveedor" integer NOT NULL
	/** Auditoria obligatoria */
	,"Estado" boolean NOT NULL DEFAULT true
	,"UsuarioCreacion" varchar(50) NOT NULL
	,"UsuarioModificacion" varchar(50) NOT NULL
	,"FechaCreacion" timestamptz NOT NULL DEFAULT now()
	,"FechaModificacion" timestamptz NOT NULL DEFAULT now()
	,"IdMigracion" integer NULL
	,CONSTRAINT "PK_T_ConsultaTipo" PRIMARY KEY ("Id")
	,CONSTRAINT "FK_T_ConsultaTipo_IdProveedor" FOREIGN KEY ("IdProveedor") REFERENCES scr."T_Proveedor" ("Id")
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

CREATE INDEX IF NOT EXISTS "INC_T_ConsultaTipo_IdProveedor" ON scr."T_ConsultaTipo" ("IdProveedor");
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
CREATE INDEX IF NOT EXISTS "INC_T_Oferta_FechaPublicacion" ON scr."T_Oferta" ("FechaPublicacion");
CREATE INDEX IF NOT EXISTS "INC_T_Consulta_FechaEjecucion" ON scr."T_Consulta" ("FechaEjecucion");
CREATE INDEX IF NOT EXISTS "INC_T_Ubicacion_NombreVisible" ON scr."T_Ubicacion" ("NombreVisible");
CREATE INDEX IF NOT EXISTS "INC_T_Persona_NombreCompleto" ON scr."T_Persona" ("NombreCompleto");

/** ==================== Documentacion (COMMENT ON) ==================== */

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

COMMENT ON TABLE scr."T_Consulta" IS 'Cada consulta ejecutada contra un proveedor (TheirStack, EnrichLayer o Crustdata): solicitud y respuesta cruda completas (capa cruda).';
COMMENT ON COLUMN scr."T_Consulta"."Id" IS 'Es primary key.';
COMMENT ON COLUMN scr."T_Consulta"."IdConsultaTipo" IS 'Tipo de consulta. Es clave foranea de T_ConsultaTipo.';
COMMENT ON COLUMN scr."T_Consulta"."CodigoPreset" IS 'Codigo de la pregunta guardada usada (P-01, E-01, etc.), si aplica.';
COMMENT ON COLUMN scr."T_Consulta"."CuerpoSolicitud" IS 'Cuerpo exacto de la solicitud enviada al servicio.';
COMMENT ON COLUMN scr."T_Consulta"."RespuestaJson" IS 'Respuesta cruda completa del servicio, sin modificar.';
COMMENT ON COLUMN scr."T_Consulta"."ResultadoTotal" IS 'Total de resultados informado por el servicio (metadata.total_results).';
COMMENT ON COLUMN scr."T_Consulta"."EmpresaTotal" IS 'Total de empresas informado por el servicio (metadata.total_companies).';
COMMENT ON COLUMN scr."T_Consulta"."ResultadoTruncado" IS 'Resultados no devueltos por falta de creditos (metadata.truncated_results).';
COMMENT ON COLUMN scr."T_Consulta"."EmpresaTruncada" IS 'Empresas no devueltas por falta de creditos (metadata.truncated_companies).';
COMMENT ON COLUMN scr."T_Consulta"."RegistroCantidad" IS 'Cantidad de registros devueltos: elementos de data (TheirStack), perfiles coincidentes (Crustdata) o 1 por perfil (EnrichLayer).';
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

/** Usuario de auditoria para la carga inicial de catalogos. */
INSERT INTO scr."T_Proveedor" ("Codigo", "Nombre", "UrlBase", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('theirstack', 'TheirStack', 'https://api.theirstack.com', 'carga.inicial', 'carga.inicial')
,	('enrichlayer', 'EnrichLayer', 'https://enrichlayer.com', 'carga.inicial', 'carga.inicial')
,	('crustdata', 'Crustdata', 'https://api.crustdata.com', 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

INSERT INTO scr."T_ConsultaTipo" ("Codigo", "Nombre", "Endpoint", "IdProveedor", "UsuarioCreacion", "UsuarioModificacion")
VALUES
	('jobs', 'Busqueda de ofertas', '/v1/jobs/search', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'theirstack'), 'carga.inicial', 'carga.inicial')
,	('companies', 'Busqueda de empresas', '/v1/companies/search', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'theirstack'), 'carga.inicial', 'carga.inicial')
,	('enrichlayer.persona', 'Perfil de persona (EnrichLayer)', '/api/v2/profile', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'enrichlayer'), 'carga.inicial', 'carga.inicial')
,	('enrichlayer.empresa', 'Perfil de empresa (EnrichLayer)', '/api/v2/company', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'enrichlayer'), 'carga.inicial', 'carga.inicial')
,	('crustdata.persona', 'Perfil de persona (Crustdata)', '/person/enrich', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'crustdata'), 'carga.inicial', 'carga.inicial')
,	('crustdata.empresa', 'Perfil de empresa (Crustdata)', '/company/enrich', (SELECT R."Id" FROM scr."T_Proveedor" R WHERE R."Codigo" = 'crustdata'), 'carga.inicial', 'carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;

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
