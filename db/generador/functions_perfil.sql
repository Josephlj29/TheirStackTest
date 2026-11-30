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
