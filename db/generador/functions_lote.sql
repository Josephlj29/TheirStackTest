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
