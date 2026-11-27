# Integra · Scraping Test

Submódulo de prueba de Integra, el sistema interno de BSG Institute, para evaluar la extracción de ofertas de empleo y empresas con la API de [TheirStack](https://theirstack.com): ofertas (`POST /v1/jobs/search`) y empresas (`POST /v1/companies/search`). No rastrea sitios web directamente; consulta la API.

## Puesta en marcha

1. Instalar dependencias:

   ```bash
   npm install
   ```

2. Copiar `.env.example` como `.env` y pegar la clave en `THEIRSTACK_API_KEY=` (se obtiene en app.theirstack.com → Settings → API key).

3. Levantar el servidor:

   ```bash
   npm run dev
   ```

   La app queda en `http://localhost:5180`.

La clave **nunca llega al navegador**: el servidor de Vite actúa como proxy de `/api/*` hacia `https://api.theirstack.com` y agrega el encabezado `Authorization`. Por eso la app funciona solo con `npm run dev` (o un proxy equivalente si se despliega).

## Cómo se usa

- **Preguntas guardadas (presets)**: cada una tiene un código (`P-01`, `E-01`…) y carga combinaciones de filtros listas.
- **Combos**: país, antigüedad, área del puesto, seniority, modalidad, tipo de empleo, habilidades, salario, tamaño y tipo de empresa, financiamiento, orden y cantidad de resultados. «Ver cuerpo de la solicitud» muestra el JSON exacto que se enviará.
- **Plataforma de origen**: filtra o excluye ofertas por dominio (`url_domain_or` / `url_domain_not`), con un combo de plataformas conocidas y un campo para otros dominios. TheirStack guarda cada oferta solo con la primera fuente donde la encontró, así que este filtro puede dejar fuera ofertas vistas antes en otro sitio.
- **Parámetros de la API**: «Todos los parámetros de la API» lista cada parámetro que acepta el endpoint (leído del OpenAPI oficial) y permite fijar cualquiera a mano; el valor manual tiene prioridad sobre el combo.
- **Créditos**: cada registro devuelto consume 1 crédito. El medidor muestra el costo antes de ejecutar y el saldo se consulta en `GET /v1/billing/credit-balance`.
- **Resultados**: gráficos de distribución, tabla ordenable, pestaña «JSON crudo» y la nota «Fuente» con la solicitud, la respuesta y el comando cURL.
- **Ficha (modal)**: clic en una fila para ver la clasificación de la oferta o empresa y su JSON individual.
- **Datos de ejemplo**: el botón «Ver con datos de ejemplo» carga registros **sintéticos** (empresas ficticias) para recorrer la interfaz sin gastar créditos.

## Base de pruebas (Supabase)

Cada búsqueda en vivo (no los datos de ejemplo) se guarda sola en una base de pruebas, desde el servidor de Vite; la clave secreta nunca llega al navegador. Sin esta configuración la app funciona igual, solo que no guarda.

1. Ejecutar `db/supabase_scr_TheirStack_Create.sql` en el SQL Editor de Supabase (o con el MCP de Supabase).
2. En Project Settings > Data API > Exposed schemas, agregar `scr`.
3. Completar en `.env` las variables `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (también se acepta `SUPABASE_SERVICE_ROLE_KEY`), `SUPABASE_SCHEMA` y `REGISTRO_USUARIO`, y reiniciar `npm run dev`.

Funciona en dos capas: `scr."SP_ConsultaRegistrar"` guarda la solicitud y la respuesta cruda en `T_Consulta` (JSON completo) y `scr."SP_ConsultaProcesar"` la normaliza en tablas de ofertas, empresas y sus relaciones. El servidor llama a ambas, en ese orden, por PostgREST (`POST /__guardar`). `SP_ConsultaProcesar(Id, Usuario)` puede reprocesar cualquier consulta ya guardada sin gastar créditos de TheirStack. El script se regenera con `db/generador`: `node generate.mjs functions.sql ../supabase_scr_TheirStack_Create.sql`.

## Estructura

| Ruta | Contenido |
|------|-----------|
| `vite.config.ts` | Proxy hacia TheirStack y endpoint `/__guardar` que guarda cada búsqueda en la base de pruebas |
| `src/components/SaveStatus.tsx` | Estado del guardado en la base de pruebas (guardando, guardado, error) |
| `db/` | Script SQL del esquema `scr` y su generador (`db/generador`) |
| `src/api/theirstack.ts` | Cliente HTTP, tipos de respuesta y mensajes de error |
| `src/lib/options.ts` | Valores predefinidos de cada combo |
| `src/lib/filters.ts` | Presets y traducción de filtros al cuerpo de la API |
| `src/lib/classify.ts` | Agregaciones para gráficos y formato |
| `src/lib/sample.ts` | Datos de ejemplo sintéticos |
| `src/components/` | Interfaz (combos, tabla, gráficos, modales, visor JSON) |

## Notas

- Los nombres de filtros y enums salen del OpenAPI oficial: `https://api.theirstack.com/openapi.json`.
- Plan gratuito de TheirStack: 4 solicitudes/s, 10/min, 50/h y 400/día.
- El modo «vista previa» (`blur_company_data`) aparece en la documentación pero no en el esquema OpenAPI, que rechaza campos adicionales; no está implementado.
