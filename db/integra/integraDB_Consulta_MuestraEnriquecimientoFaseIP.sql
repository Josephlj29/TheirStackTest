/*
	Base de Datos: integraDB
	Objeto: Consulta de extraccion (solo lectura) - muestra de oportunidades en fase IP
	Tipo de Cambio: Ninguno - consulta SELECT; no crea ni modifica objetos ni datos
	Autor: Joseph Llanque
	Fecha: 2026-12-01
	Requerimiento: Integra Scraping Test - Pruebas de enriquecimiento de perfiles (solicitud del 2026-11-27)
	Descripcion: Devuelve las oportunidades mas recientes en fase IP (Interesado Potencial) de Peru,
		Colombia y Mexico, con los datos de contacto del alumno, en el formato de columnas que acepta la
		seccion "Lotes" del modulo Scraping Test (IdOportunidad, IdAlumno, Nombres, ApellidoPaterno,
		ApellidoMaterno, Celular, Email, Pais, Empresa, Cargo, Segmento).
		Uso: ejecutar en SSMS, copiar la grilla con encabezados y pegarla en "Lotes > Pegar desde Excel",
		o guardarla como CSV UTF-8 y subir el archivo.
		Cubre solo el segmento "Fase IP" (25% de la muestra). Los segmentos "perfiles limpios con perfil
		completo por transcripcion" y "nuevos sin llamadas" requieren su criterio de seleccion.
		El resultado contiene datos personales: usarlo solo para la prueba y no compartirlo fuera del equipo.

	Rollback: No aplica (solo lectura).
*/

DECLARE @CodigoFaseOportunidad VARCHAR(10) = 'IP';
DECLARE @SegmentoNombre VARCHAR(50) = 'Fase IP';
DECLARE @CodigoPais_Peru INT = 51;
DECLARE @CodigoPais_Colombia INT = 57;
DECLARE @CodigoPais_Mexico INT = 52;
DECLARE @OportunidadCantidadPorPais INT = 30;
DECLARE @IdFaseOportunidad INT;

/** Paises de la muestra: una fila por codigo de pais del alumno (IdCodigoPais). */
DECLARE @PaisMuestra TABLE
(
	CodigoPais INT NOT NULL PRIMARY KEY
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
	@IdFaseOportunidad = FO.Id
FROM
	pla.T_FaseOportunidad FO
WHERE
	FO.Codigo = @CodigoFaseOportunidad
	AND FO.Estado = 1;

/** Las N oportunidades mas recientes en fase IP por cada pais de la muestra. */
SELECT
	OM.IdOportunidad
	,OM.IdAlumno
	,OM.Nombres
	,OM.ApellidoPaterno
	,OM.ApellidoMaterno
	,OM.Celular
	,OM.Email
	,PM.CodigoPais AS Pais
	,OM.Empresa
	,OM.Cargo
	,@SegmentoNombre AS Segmento
FROM
	@PaisMuestra PM
	CROSS APPLY
	(
		SELECT TOP (@OportunidadCantidadPorPais)
			O.Id AS IdOportunidad
			,A.Id AS IdAlumno
			,LTRIM(RTRIM(CONCAT(A.Nombre1, ' ', A.Nombre2))) AS Nombres
			,A.ApellidoPaterno
			,A.ApellidoMaterno
			,A.Celular
			,A.Email1 AS Email
			,A.Empresa
			,A.Cargo
		FROM
			com.T_Oportunidad O
			INNER JOIN mkt.T_Alumno A ON A.Id = O.IdAlumno
		WHERE
			O.IdFaseOportunidad = @IdFaseOportunidad
			AND O.Estado = 1
			AND A.Estado = 1
			AND A.IdCodigoPais = PM.CodigoPais
		ORDER BY
			O.FechaCreacion DESC
	) OM;
