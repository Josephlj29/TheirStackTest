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
