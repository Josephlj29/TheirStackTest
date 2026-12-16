/*
	Base de Datos: integraDB
	Objeto: Consulta de extraccion (solo lectura) - muestra reciente de leads por segmento
	Tipo de Cambio: Ninguno - consulta SELECT; no crea ni modifica objetos ni datos
	Autor: Joseph Llanque
	Fecha: 2026-12-02
	Requerimiento: Integra Scraping Test - Pruebas de enriquecimiento de perfiles (solicitud del 2026-11-27)
	Descripcion: Devuelve una muestra reciente de oportunidades de Peru, Colombia y Mexico repartida en los
		tres segmentos pedidos (50% / 25% / 25%), en el formato de columnas que acepta la seccion "Lotes"
		del modulo Scraping Test (IdOportunidad, IdAlumno, Nombres, ApellidoPaterno, ApellidoMaterno,
		Celular, Email, Pais, Empresa, Cargo, Segmento).

		Criterio de cada segmento:
		1. Perfil limpio con transcripcion: el alumno tiene al menos una llamada contestada y transcrita
			(fila activa en com.T_TranscripcionLlamada) dentro de la ventana, de la duracion minima
			indicada, y su ficha esta completa: nombre, apellido, celular, email, cargo, area de
			formacion, area de trabajo e industria. Se toma su oportunidad mas reciente con llamada
			transcrita.
		2. Fase IP: oportunidad activa en fase IP (Interesado Potencial) creada dentro de la ventana.
		3. Nuevo sin llamadas: la oportunidad mas reciente del alumno, creada dentro de la ventana, cuando
			el alumno no tiene ninguna llamada registrada en com.T_LlamadaWebphoneCruceCentralTresCx.

		Los segmentos se llenan en ese orden y un alumno ya elegido no vuelve a entrar, asi que la muestra
		no repite personas ni oportunidades. En los segmentos 2 y 3 basta con nombre, apellido y un dato
		de contacto (celular o email).

		Uso: ajustar las cantidades y las ventanas de dias en el primer bloque de variables y ejecutar en
		SSMS. El primer resultado es la muestra: copiar la grilla con encabezados y pegarla en
		"Lotes > Pegar desde Excel", o guardarla como CSV UTF-8 y subir el archivo. El segundo resultado
		es un resumen de control con la cantidad obtenida por segmento y pais. Una cantidad en cero omite
		ese segmento.

		El resultado contiene datos personales: usarlo solo para la prueba y no compartirlo fuera del equipo.

	Rollback: No aplica (solo lectura).
*/

/** Tamano de la muestra: oportunidades por pais en cada segmento (50% / 25% / 25%). */
DECLARE @OportunidadCantidadPorPais_Transcripcion INT = 20;
DECLARE @OportunidadCantidadPorPais_FaseIP INT = 10;
DECLARE @OportunidadCantidadPorPais_Nuevo INT = 10;

/** Que tan reciente debe ser cada segmento: dias hacia atras contados desde hoy. */
DECLARE @DiaAntiguedadMaxima_Transcripcion INT = 60;
DECLARE @DiaAntiguedadMaxima_FaseIP INT = 90;
DECLARE @DiaAntiguedadMaxima_Nuevo INT = 15;

/** Segundos contestados que debe tener la llamada transcrita para considerar que deja un perfil. */
DECLARE @DuracionContestoMinimaSegundo INT = 120;

DECLARE @CodigoFaseOportunidad_IP VARCHAR(10) = 'IP';
DECLARE @CodigoPais_Peru INT = 51;
DECLARE @CodigoPais_Colombia INT = 57;
DECLARE @CodigoPais_Mexico INT = 52;
DECLARE @SegmentoOrden_Transcripcion TINYINT = 1;
DECLARE @SegmentoOrden_FaseIP TINYINT = 2;
DECLARE @SegmentoOrden_Nuevo TINYINT = 3;
DECLARE @SegmentoNombre_Transcripcion VARCHAR(50) = 'Perfil limpio con transcripcion';
DECLARE @SegmentoNombre_FaseIP VARCHAR(50) = 'Fase IP';
DECLARE @SegmentoNombre_Nuevo VARCHAR(50) = 'Nuevo sin llamadas';
DECLARE @TextoVacio NVARCHAR(1) = N'';
DECLARE @TextoSeparadorNombre NVARCHAR(1) = N' ';
DECLARE @FechaActual DATETIME = GETDATE();
DECLARE @FechaTranscripcion_Inicio DATETIME = DATEADD(DAY, -@DiaAntiguedadMaxima_Transcripcion, @FechaActual);
DECLARE @FechaCreacion_InicioFaseIP DATETIME = DATEADD(DAY, -@DiaAntiguedadMaxima_FaseIP, @FechaActual);
DECLARE @FechaCreacion_InicioNuevo DATETIME = DATEADD(DAY, -@DiaAntiguedadMaxima_Nuevo, @FechaActual);
DECLARE @IdFaseOportunidad_IP INT;

/** Paises de la muestra: una fila por codigo de pais del alumno (IdCodigoPais). */
DECLARE @PaisMuestra TABLE
(
	CodigoPais INT NOT NULL PRIMARY KEY
);

/** Alumnos con llamada transcrita en la ventana: su oportunidad mas reciente y la fecha de la ultima llamada. */
DECLARE @AlumnoTranscrito TABLE
(
	IdAlumno INT NOT NULL PRIMARY KEY
	,IdOportunidad INT NOT NULL
	,FechaLlamadaTranscrita_Ultima DATETIME NOT NULL
);

/** Oportunidades elegidas: una por alumno, con el segmento que la selecciono. */
DECLARE @OportunidadMuestra TABLE
(
	IdOportunidad INT NOT NULL PRIMARY KEY
	,IdAlumno INT NOT NULL UNIQUE
	,CodigoPais INT NOT NULL
	,SegmentoOrden TINYINT NOT NULL
	,SegmentoNombre VARCHAR(50) NOT NULL
);

INSERT INTO @PaisMuestra
(
	CodigoPais
)
VALUES
	(@CodigoPais_Peru)
	,(@CodigoPais_Colombia)
	,(@CodigoPais_Mexico);

SELECT
	@IdFaseOportunidad_IP = FO.Id
FROM
	pla.T_FaseOportunidad FO
WHERE
	FO.Codigo = @CodigoFaseOportunidad_IP
	AND FO.Estado = 1;

/** Segmento 1, paso previo: alumnos con al menos una llamada contestada y transcrita en la ventana. */
INSERT INTO @AlumnoTranscrito
(
	IdAlumno
	,IdOportunidad
	,FechaLlamadaTranscrita_Ultima
)
SELECT
	O.IdAlumno
	,MAX(O.Id) AS IdOportunidad
	,MAX(LWCCT.FechaInicioLlamadaCentral) AS FechaLlamadaTranscrita_Ultima
FROM
	com.T_TranscripcionLlamada TL
	INNER JOIN com.T_LlamadaWebphoneCruceCentralTresCx LWCCT ON LWCCT.Id = TL.IdLlamadaWebphoneCruceCentralTresCx
	INNER JOIN com.T_ActividadDetalle AD ON AD.Id = LWCCT.IdActividadDetalle
	INNER JOIN com.T_Oportunidad O ON O.Id = AD.IdOportunidad
WHERE
	TL.Estado = 1
	AND TL.FechaCreacion >= @FechaTranscripcion_Inicio
	AND LWCCT.Estado = 1
	AND LWCCT.DuracionContestoCentral >= @DuracionContestoMinimaSegundo
	AND AD.Estado = 1
	AND O.Estado = 1
	AND O.IdAlumno IS NOT NULL
GROUP BY
	O.IdAlumno;

/** Segmento 1: perfil limpio con transcripcion. Los N alumnos con la llamada transcrita mas reciente por pais. */
INSERT INTO @OportunidadMuestra
(
	IdOportunidad
	,IdAlumno
	,CodigoPais
	,SegmentoOrden
	,SegmentoNombre
)
SELECT
	OS.IdOportunidad
	,OS.IdAlumno
	,PM.CodigoPais
	,@SegmentoOrden_Transcripcion
	,@SegmentoNombre_Transcripcion
FROM
	@PaisMuestra PM
	CROSS APPLY
	(
		SELECT TOP (@OportunidadCantidadPorPais_Transcripcion)
			ATR.IdOportunidad
			,ATR.IdAlumno
		FROM
			@AlumnoTranscrito ATR
			INNER JOIN mkt.T_Alumno A ON A.Id = ATR.IdAlumno
		WHERE
			A.Estado = 1
			AND A.IdCodigoPais = PM.CodigoPais
			AND A.IdCargo IS NOT NULL
			AND A.IdAFormacion IS NOT NULL
			AND A.IdATrabajo IS NOT NULL
			AND A.IdIndustria IS NOT NULL
			AND A.Nombre1 <> @TextoVacio
			AND A.ApellidoPaterno <> @TextoVacio
			AND A.Celular <> @TextoVacio
			AND A.Email1 <> @TextoVacio
		ORDER BY
			ATR.FechaLlamadaTranscrita_Ultima DESC
	) OS
OPTION (RECOMPILE);

/** Segmento 2: fase IP. Las N oportunidades en fase IP mas recientes por pais, de alumnos aun no elegidos. */
INSERT INTO @OportunidadMuestra
(
	IdOportunidad
	,IdAlumno
	,CodigoPais
	,SegmentoOrden
	,SegmentoNombre
)
SELECT
	OS.IdOportunidad
	,OS.IdAlumno
	,PM.CodigoPais
	,@SegmentoOrden_FaseIP
	,@SegmentoNombre_FaseIP
FROM
	@PaisMuestra PM
	CROSS APPLY
	(
		SELECT TOP (@OportunidadCantidadPorPais_FaseIP)
			O.Id AS IdOportunidad
			,A.Id AS IdAlumno
		FROM
			com.T_Oportunidad O
			INNER JOIN mkt.T_Alumno A ON A.Id = O.IdAlumno
		WHERE
			O.IdFaseOportunidad = @IdFaseOportunidad_IP
			AND O.Estado = 1
			AND O.FechaCreacion >= @FechaCreacion_InicioFaseIP
			AND O.Id =
			(
				SELECT
					MAX(O_Ultima.Id)
				FROM
					com.T_Oportunidad O_Ultima
				WHERE
					O_Ultima.IdAlumno = O.IdAlumno
					AND O_Ultima.IdFaseOportunidad = @IdFaseOportunidad_IP
					AND O_Ultima.Estado = 1
			)
			AND A.Estado = 1
			AND A.IdCodigoPais = PM.CodigoPais
			AND A.Nombre1 <> @TextoVacio
			AND A.ApellidoPaterno <> @TextoVacio
			AND
			(
				A.Celular <> @TextoVacio
				OR A.Email1 <> @TextoVacio
			)
			AND NOT EXISTS
			(
				SELECT
					OM.IdAlumno
				FROM
					@OportunidadMuestra OM
				WHERE
					OM.IdAlumno = A.Id
			)
		ORDER BY
			O.FechaCreacion DESC
	) OS
OPTION (RECOMPILE);

/** Segmento 3: nuevo sin llamadas. Las N oportunidades mas recientes por pais de alumnos sin ninguna llamada. */
INSERT INTO @OportunidadMuestra
(
	IdOportunidad
	,IdAlumno
	,CodigoPais
	,SegmentoOrden
	,SegmentoNombre
)
SELECT
	OS.IdOportunidad
	,OS.IdAlumno
	,PM.CodigoPais
	,@SegmentoOrden_Nuevo
	,@SegmentoNombre_Nuevo
FROM
	@PaisMuestra PM
	CROSS APPLY
	(
		SELECT TOP (@OportunidadCantidadPorPais_Nuevo)
			O.Id AS IdOportunidad
			,A.Id AS IdAlumno
		FROM
			com.T_Oportunidad O
			INNER JOIN mkt.T_Alumno A ON A.Id = O.IdAlumno
		WHERE
			O.Estado = 1
			AND O.FechaCreacion >= @FechaCreacion_InicioNuevo
			AND O.Id =
			(
				SELECT
					MAX(O_Ultima.Id)
				FROM
					com.T_Oportunidad O_Ultima
				WHERE
					O_Ultima.IdAlumno = O.IdAlumno
					AND O_Ultima.Estado = 1
			)
			AND A.Estado = 1
			AND A.IdCodigoPais = PM.CodigoPais
			AND A.Nombre1 <> @TextoVacio
			AND A.ApellidoPaterno <> @TextoVacio
			AND
			(
				A.Celular <> @TextoVacio
				OR A.Email1 <> @TextoVacio
			)
			AND NOT EXISTS
			(
				SELECT
					LWCCT.Id
				FROM
					com.T_LlamadaWebphoneCruceCentralTresCx LWCCT
				WHERE
					LWCCT.IdAlumno = A.Id
					AND LWCCT.Estado = 1
			)
			AND NOT EXISTS
			(
				SELECT
					LWCCT_Actividad.Id
				FROM
					com.T_ActividadDetalle AD
					INNER JOIN com.T_LlamadaWebphoneCruceCentralTresCx LWCCT_Actividad ON LWCCT_Actividad.IdActividadDetalle = AD.Id
				WHERE
					AD.IdAlumno = A.Id
					AND AD.Estado = 1
					AND LWCCT_Actividad.Estado = 1
			)
			AND NOT EXISTS
			(
				SELECT
					OM.IdAlumno
				FROM
					@OportunidadMuestra OM
				WHERE
					OM.IdAlumno = A.Id
			)
		ORDER BY
			O.FechaCreacion DESC
	) OS
OPTION (RECOMPILE);

/** Primer resultado: la muestra, en el formato de columnas de la seccion "Lotes". Los vacios salen como texto vacio, no como NULL. */
SELECT
	OM.IdOportunidad
	,OM.IdAlumno
	,LTRIM(RTRIM(CONCAT(A.Nombre1, @TextoSeparadorNombre, A.Nombre2))) AS Nombres
	,A.ApellidoPaterno
	,ISNULL(A.ApellidoMaterno, @TextoVacio) AS ApellidoMaterno
	,ISNULL(A.Celular, @TextoVacio) AS Celular
	,ISNULL(A.Email1, @TextoVacio) AS Email
	,OM.CodigoPais AS Pais
	,ISNULL(A.Empresa, @TextoVacio) AS Empresa
	,ISNULL(A.Cargo, @TextoVacio) AS Cargo
	,OM.SegmentoNombre AS Segmento
FROM
	@OportunidadMuestra OM
	INNER JOIN mkt.T_Alumno A ON A.Id = OM.IdAlumno
ORDER BY
	OM.SegmentoOrden
	,OM.CodigoPais
	,OM.IdOportunidad DESC;

/** Segundo resultado: resumen de control con la cantidad obtenida por segmento y pais. */
SELECT
	OM.SegmentoNombre AS Segmento
	,OM.CodigoPais AS Pais
	,COUNT(OM.IdOportunidad) AS OportunidadCantidad
FROM
	@OportunidadMuestra OM
GROUP BY
	OM.SegmentoOrden
	,OM.SegmentoNombre
	,OM.CodigoPais
ORDER BY
	OM.SegmentoOrden
	,OM.CodigoPais;
