# Integra · Scraping Test

Submódulo de prueba de Integra, el sistema interno de BSG Institute, para evaluar proveedores de datos del mercado laboral. Es **multiproveedor**: desde el riel se elige el proveedor y cada uno se prueba por separado.

- **TheirStack**: ofertas (`POST /v1/jobs/search`) y empresas (`POST /v1/companies/search`), con filtros, presets, gráficos y guardado en la base de pruebas.
- **EnrichLayer**: enriquecimiento de empresas, personas, ofertas e instituciones educativas (29 operaciones `GET`, leídas de su OpenAPI).
- **Crustdata**: datos B2B de empresas, personas, ofertas de empleo, publicaciones y la web (17 operaciones síncronas, casi todas `POST` con cuerpo JSON y casos de ejemplo listos).

No rastrea sitios web directamente; consulta la API de cada proveedor.

## Puesta en marcha

1. Instalar dependencias:

   ```bash
   npm install
   ```

2. Copiar `.env.example` como `.env` y pegar las claves de los proveedores que se quieran probar: `THEIRSTACK_API_KEY=` (app.theirstack.com → Settings → API key), `ENRICH_LAYER_API_KEY=` (ver «EnrichLayer» más abajo) y `CRUSTDATA_API_KEY=` (ver «Crustdata»). Un proveedor sin clave funciona igual en modo simulado (ver «Datos simulados y reales»); solo queda deshabilitada la opción «Reales».

3. Levantar el servidor:

   ```bash
   npm run dev
   ```

   La app queda en `http://localhost:5180`.

Las claves **nunca llegan al navegador**: el servidor de Vite actúa como proxy de `/api/*` hacia `https://api.theirstack.com`, de `/api-enrichlayer/*` hacia `https://enrichlayer.com` y de `/api-crustdata/*` hacia `https://api.crustdata.com`, y agrega el encabezado `Authorization` de cada uno (en Crustdata, además, `x-api-version`). Por eso la app funciona solo con `npm run dev` (o un proxy equivalente si se despliega).

## Datos simulados y reales

Por ahora el módulo se prueba **con datos simulados**: al ejecutar una operación no se llama al proveedor ni se gastan créditos, y la respuesta es la que la **documentación del propio proveedor** muestra para esa situación. Así quien prueba aprende qué datos devolvería cada operación sin necesitar claves.

- **Tres modos por proveedor**: en el riel, debajo del selector de proveedor, el control «Datos: Ejemplos | Sintéticos | Reales». **Ejemplos** son las respuestas documentadas por el proveedor (con su selector de escenario); **Sintéticos** son registros inventados que siguen tus filtros (ver abajo); **Reales** consultan el servicio y gastan créditos. Cada proveedor guarda su elección en el navegador (`integra-scraping-test:datos:<proveedor>`; el valor `simulated` de la versión anterior se lee como Ejemplos) y **todos arrancan en Ejemplos**. «Reales» solo se puede elegir cuando el servidor tiene la clave de ese proveedor (`/__key-status`); si no, el botón queda deshabilitado con la nota ««Reales» estará disponible cuando el administrador habilite <proveedor>». Con la clave configurada, «Reales» consulta el servicio, mide el costo, lee el saldo y guarda en la base de pruebas (TheirStack, y los perfiles de EnrichLayer y Crustdata).
- **Escenario de respuesta**: junto al botón de ejecutar hay un selector con las situaciones que documenta el proveedor para esa operación: primero los éxitos, luego «Sin resultados» y después los errores por código. Por defecto queda el primer éxito. Debajo se indica la fuente del escenario.
- **Qué cambia mientras simulas**: el botón de ejecutar siempre está habilitado; el medidor dice «Simulado: no consume créditos» y lo que costaría una consulta real; el saldo, el total de créditos de la sesión y el guardado en la base de pruebas no se tocan; no sale ninguna llamada a los datos del proveedor (solo se lee su OpenAPI para armar los escenarios). El resultado pasa por las mismas vistas de siempre (tabla, gráficos, clasificación, JSON crudo, errores con «Ver detalle técnico») con la marca «Respuesta simulada», y la nota «Fuente» dice de dónde sale: «<fuente> · escenario «<nombre>»». «Ver solicitud» sigue mostrando la solicitud que se enviaría en modo real, marcada como no enviada.
- **Los filtros no cambian un ejemplo de la documentación**: sirven para validar la solicitud que se armaría, pero el resultado muestra la forma y el tipo de datos del escenario. Para ver datos que sí siguen los filtros, usa **Sintéticos**. Los resultados llevan la marca «Ejemplo de la documentación» o «Datos sintéticos».

### Datos sintéticos

`src/lib/mock/synthetic.ts` arma, para cualquier operación de cualquier proveedor, un cuerpo de respuesta a partir de su esquema de respuesta (con `exampleFromSchema`) pero con valores variados y verosímiles que **respetan lo que pediste**:

- **Determinista**: la semilla sale de proveedor + operación + cuerpo de la solicitud, así que la misma consulta da los mismos datos. «Regenerar» cambia la semilla y vuelve a ejecutar.
- **Cantidad**: el `limit` / `page_size` de la solicitud (tope 50, por defecto 10), sobre la primera lista de objetos de la respuesta (`data`, `companies`, `profiles`, `job_listings`, `results`…). Los totales (`total_results`, `total_count`…) son un número verosímil mayor o igual a la cantidad.
- **TheirStack**: país, seniority, modalidad, antigüedad (`posted_at_max_age_days`, relativa a hoy), salario mínimo, tecnologías y menciones en la descripción, tipo de empleo, plataforma de origen, tamaño y país de la empresa, etapa de financiamiento y `job_filters`; los puestos se arman a partir de las palabras de `job_title_or`; el resultado respeta `order_by`.
- **Proveedores de catálogo**: las entradas se repiten en los campos que coinciden (nombre, dominio, país, cargo, palabras de la consulta).
- **Todo es ficticio**: empresas inventadas, dominios `.example`, correos `nombre.apellido@<empresa>.example`, enlaces de perfil a `example.com`, teléfonos `+51 900 000 0xx`.
- Sin llamada al proveedor, sin créditos, sin guardado. La nota «Fuente» dice «Datos sintéticos generados según tus filtros · no son datos reales».

### Pruebas reales: confirmación y prueba de conexión

En «Reales», **antes de cada ejecución** se pide confirmación («Esta prueba consume créditos»: proveedor, operación, créditos estimados, ≈ US$ si el plan de referencia tiene precio y saldo si se conoce). «Cancelar» o Esc no llaman al proveedor; «No volver a preguntar en esta sesión» se guarda en `sessionStorage`. Las operaciones que el proveedor documenta como gratuitas no piden confirmación. El riel suma, solo en «Reales», el botón «Probar conexión (gratis)», que lee el endpoint gratuito de saldo (TheirStack `/v1/billing/credit-balance`, EnrichLayer `/api/v2/credit-balance`, Crustdata `/account/credits`) y nunca ejecuta una consulta que cobre.

### De dónde sale cada escenario

| Proveedor | Éxitos | Errores |
|-----------|--------|---------|
| Crustdata | Ejemplos con nombre de cada operación en el OpenAPI local (`responses.<código>.content.application/json.examples`, o `example` cuando hay uno solo). Fuente: «Ejemplos oficiales de Crustdata». | Los ejemplos de 400, 401, 402, 403, 404, 429, 500 y 503 que figuran en el mismo OpenAPI (las respuestas con `$ref` a `#/components/responses/*` se resuelven). Los ejemplos tipo «no_match» se listan como «Sin coincidencias». |
| EnrichLayer | El ejemplo único de cada operación (`responses.200`; `202` en `/api/v2/profile/email`). Fuente: «Ejemplos oficiales de EnrichLayer». | Su OpenAPI no trae cuerpos de error. Se arman con `{ "code": <código>, "description": "<mensaje>" }` a partir de la guía de errores de EnrichLayer (400 parámetros inválidos, 401 clave inválida, 403 sin créditos, 404 recurso no encontrado, 429 límite de uso, 503 enriquecimiento fallido), solo para los códigos que la operación declara. Fuente: «Guía de errores de EnrichLayer». |
| TheirStack | Su OpenAPI **no trae ejemplos de respuesta**, así que hay dos: «respuesta armada con los valores de ejemplo de la documentación» (un registro que toma el primer `examples` de cada propiedad del esquema; las que no tienen reciben un valor neutro del tipo correcto) y «muestra sintética para probar la interfaz» (`src/lib/sample.ts`, datos inventados). Además «Sin resultados». | 401, 402, 422 y 429. La forma sale del esquema `ErrorResponse` que declara el OpenAPI; el texto de los mensajes es ilustrativo, salvo el 429, que sale de los límites de uso documentados (plan gratuito: 10 solicitudes por minuto). |
| Cualquier operación sin ejemplos | Respuesta armada desde el esquema de respuesta («Armada desde el esquema de la documentación»). | Los códigos que declare el OpenAPI con ejemplos. |

El código está en `src/lib/mock/`: `scenarios.ts` (lista y ordena los escenarios, con sus etiquetas en español), `exampleFromSchema.ts` (arma un cuerpo desde un esquema, sin ciclos y con límite de profundidad) y `executor.ts` (simula la llamada con 300 a 600 ms de demora y devuelve lo mismo que la capa real: estado, cuerpo, tiempo y encabezados con costo 0). `searchMock` (`src/api/theirstack.ts`) y `callOperationMock` (`src/api/catalog.ts`) lo envuelven con el mismo tratamiento de errores que `search` y `callOperation`, por eso el resto de la interfaz no distingue una respuesta simulada de una real.

## Proveedores

Cada proveedor se describe con un archivo en `src/providers/` (`ProviderDefinition` en `types.ts`): nombre, descripción, tipo de espacio de trabajo, prefijo del proxy, URL de su OpenAPI, planes de precio de referencia, nota metodológica y, para los de catálogo, grupos de operaciones, etiquetas en español y el endpoint del saldo. `registry.ts` lista los proveedores en el orden en que aparecen en el riel.

Hay dos tipos de espacio de trabajo (`workspace`):

| Tipo | Archivo | Qué hace |
|------|---------|----------|
| `theirstack` | `src/workspaces/TheirStackWorkspace.tsx` | La interfaz hecha a mano de TheirStack: presets, filtros, parámetros, campos, gráficos, tabla, JSON, ficha, fuente, costo y guardado en la base de pruebas |
| `catalog` | `src/workspaces/CatalogWorkspace.tsx` | Interfaz genérica guiada por el OpenAPI del proveedor: cada operación es un formulario, con costo estimado, costo real, resultado clasificado y JSON crudo |

El espacio de trabajo activo llena el riel con su propia navegación (por portal), y cada espacio conserva su estado mientras cambias de proveedor.

### Agregar un proveedor nuevo

1. Crear `src/providers/<nombre>.ts` con su `ProviderDefinition` (tomar `enrichlayer.ts` como ejemplo si es de catálogo; el OpenAPI debe ser público o accesible por el proxy).
2. Agregar su id a `ProviderId` en `src/providers/types.ts` y su definición a la lista de `src/providers/registry.ts`.
3. En `vite.config.ts`: leer su clave (`loadEnv`), agregar su entrada de proxy `/api-<nombre>` **antes** de la entrada `/api` (Vite compara prefijos en orden y `/api` también coincidiría) y sumarlo al objeto `providers` de `/__key-status`.
4. Agregar la variable de la clave en `.env.example`.

Un proveedor de catálogo no necesita código de interfaz propio: las operaciones, parámetros, enumeraciones y costos salen del OpenAPI (`src/lib/openapiCatalog.ts`). Se soportan parámetros `GET` por query y cuerpos JSON de `POST`:

- Cada propiedad de primer nivel del cuerpo es un campo (listas de texto: una por línea; enumeraciones: combo; sí/no; números con mínimo y máximo).
- Un objeto cuyas propiedades son todas simples se aplana (por ejemplo `search.query` y `search.mode` aparecen como «Búsqueda · Consulta» y «Búsqueda · Modo»).
- Todo lo demás (filtros recursivos, listas de objetos) es un editor JSON que se valida al salir del campo.
- Los ejemplos con nombre del OpenAPI aparecen como «Casos de ejemplo»: elegir uno llena todo el formulario, y el primero queda precargado. Sus nombres en español se definen en `exampleLabels` del proveedor.
- Los parámetros de encabezado (por ejemplo la versión de la API) no se muestran: los pone el proxy.
- Un proveedor puede declarar `costHeader` (encabezado con el costo exacto de cada llamada; si no, el costo real es la diferencia del saldo) y un saldo con ruta anidada (`balance.field: 'account.credits'`). Si no publica el precio por crédito, su único plan de referencia lleva `usd: 0` y se muestra `pricingNote` en lugar del selector de precio.

### EnrichLayer

- Clave: `ENRICH_LAYER_API_KEY`, en `.env` o como variable de entorno del sistema. El MCP de EnrichLayer lee el mismo nombre desde el entorno del sistema; en Windows: `setx ENRICH_LAYER_API_KEY "..."` y reabrir la terminal (y reiniciar `npm run dev`).
- Catálogo: se carga de `https://enrichlayer.com/docs/api/v2/openapi.json` (pública) a través del proxy. Las 29 operaciones se agrupan en Empresas, Personas, Contacto (datos personales), Ofertas de empleo, Búsquedas, Instituciones educativas y Cuenta.
- Costo: cada operación indica sus créditos («por consulta exitosa» o «por resultado»). EnrichLayer no informa el costo por respuesta, así que el costo real se calcula como la **diferencia del saldo** (`GET /api/v2/credit-balance`, gratuito) antes y después de cada consulta. Si el saldo no se puede leer, se muestra el costo estimado.
- Límites: las cuentas de prueba permiten 2 solicitudes por minuto; cada consulta hace además una lectura de saldo, así que conviene espaciarlas. El tiempo de espera es de 90 s.
- Las operaciones de Contacto devuelven datos personales: usarlas solo con fines autorizados y conforme a la Ley N.° 29733 de Protección de Datos Personales del Perú.
- Guardado: en «Reales» solo se guardan los perfiles de personas (`/api/v2/profile`, y `/api/v2/profile/resolve` con `enrich_profile=enrich`) y de empresas (`/api/v2/company`, y `/api/v2/company/resolve` con `enrich_profile=enrich`), con los tipos `enrichlayer.persona` y `enrichlayer.empresa`. Antes de guardar se reemplazan por `[omitido]` los emails y teléfonos personales (de la respuesta y de la solicitud). Ninguna otra consulta se guarda.

### Crustdata

- Clave: `CRUSTDATA_API_KEY` en `.env` (o como variable de entorno del sistema). El proxy agrega `Authorization: Bearer <clave>` y el encabezado obligatorio `x-api-version: 2025-11-01`; sin ese encabezado algunas rutas (como el saldo) responden 400.
- MCP: `.mcp.json` incluye el servidor MCP de Crustdata, que se autoriza con OAuth desde `/mcp` en Claude Code (no usa la clave del `.env`).
- Catálogo: Crustdata publica sus OpenAPI solo detrás de un inicio de sesión, pero cada página de referencia de docs.crustdata.com incluye el YAML de su endpoint. Con eso se armó un catálogo local, `public/specs/crustdata-2025-11-01.json` (Vite lo sirve en `/specs/crustdata-2025-11-01.json`), con 17 endpoints síncronos y sus ejemplos con nombre. Para regenerarlo (por ejemplo, si cambia la versión de la API o se agrega un endpoint a `scripts/crustdata-spec-pages.txt`): `npm run spec:crustdata`. El script descarga las páginas, extrae los bloques YAML con `js-yaml` y los une en un solo archivo; también acepta `--from-dir <carpeta>` con las páginas `.md` ya descargadas.
- Costo: los precios están escritos en la descripción de cada operación (por ejemplo «0.03 credits per result»); la app los lee de ahí y calcula el costo estimado. Los créditos pueden ser fracciones, y las búsquedas pueden sumar créditos por grupos de datos adicionales (se muestra «desde»). El costo real de cada llamada viene del encabezado `X-Credits-Used`; el saldo sale de `GET /account/credits` (campo `account.credits`).
- Precio en dinero: Crustdata no publica el precio por crédito (solo está en su panel), así que la app muestra créditos y no dólares.
- Límites: en cuentas de autoservicio, 5 solicitudes por minuto por endpoint al inicio (15 tras US$ 5 de gasto acumulado, 30 tras US$ 95); las sugerencias de filtros permiten 300 por minuto. El tiempo de espera es de 90 s.
- Errores: un 402 significa que no quedan créditos y un 403 que el plan o la clave no incluyen esa consulta o alguno de los datos pedidos (por ejemplo, `/person/contact/enrich` es solo del plan empresarial); ninguno se cobra.
- Las operaciones de Contacto devuelven datos personales: usarlas solo con fines autorizados y conforme a la Ley N.° 29733 de Protección de Datos Personales del Perú.
- Guardado: en «Reales» solo se guardan `/person/enrich` (`crustdata.persona`) y `/company/enrich` (`crustdata.empresa`), también sin emails ni teléfonos personales. Ninguna otra consulta se guarda.

## Cómo se usa

- **Preguntas guardadas (presets)**: cada una tiene un código (`P-01`, `E-01`…) y carga combinaciones de filtros listas.
- **Combos**: país, antigüedad, área del puesto, seniority, modalidad, tipo de empleo, habilidades, salario, tamaño y tipo de empresa, financiamiento, orden y cantidad de resultados. «Ver cuerpo de la solicitud» muestra el JSON exacto que se enviará.
- **Plataforma de origen**: filtra o excluye ofertas por dominio (`url_domain_or` / `url_domain_not`), con un combo de plataformas conocidas y un campo para otros dominios. TheirStack guarda cada oferta solo con la primera fuente donde la encontró, así que este filtro puede dejar fuera ofertas vistas antes en otro sitio.
- **Parámetros de la API**: «Todos los parámetros de la API» lista cada parámetro que acepta el endpoint (leído del OpenAPI oficial) y permite fijar cualquiera a mano; el valor manual tiene prioridad sobre el combo.
- **Créditos**: cada registro devuelto consume 1 crédito. El medidor muestra el costo antes de ejecutar y el saldo se consulta en `GET /v1/billing/credit-balance`.
- **Resultados**: gráficos de distribución, tabla ordenable, pestaña «JSON crudo» y la nota «Fuente» con la solicitud, la respuesta y el comando cURL.
- **Ficha (modal)**: clic en una fila para ver la clasificación de la oferta o empresa y su JSON individual.
- **Datos de ejemplo**: el escenario «Muestra sintética para probar la interfaz» de TheirStack (modo Simulados) carga registros **sintéticos** (empresas ficticias) para recorrer la interfaz sin gastar créditos.

## Base de pruebas (Supabase)

Cada búsqueda real de TheirStack y cada enriquecimiento de perfil real de EnrichLayer y Crustdata (no las respuestas de ejemplo ni las sintéticas) se guarda sola en una base de pruebas, desde el servidor de Vite; la clave secreta nunca llega al navegador. Sin esta configuración la app funciona igual, solo que no guarda.

1. Ejecutar `db/supabase_scr_TheirStack_Create.sql` en el SQL Editor de Supabase (o con el MCP de Supabase).
2. En Project Settings > Data API > Exposed schemas, agregar `scr`.
3. Completar en `.env` las variables `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (también se acepta `SUPABASE_SERVICE_ROLE_KEY`), `SUPABASE_SCHEMA` y `REGISTRO_USUARIO`, y reiniciar `npm run dev`.

Funciona en dos capas: `scr."SP_ConsultaRegistrar"` guarda la solicitud y la respuesta cruda en `T_Consulta` (JSON completo) y `scr."SP_ConsultaProcesar"` la normaliza en tablas de ofertas, empresas y sus relaciones. El servidor llama a ambas, en ese orden, por PostgREST (`POST /__guardar`). `SP_ConsultaProcesar(Id, Usuario)` puede reprocesar cualquier consulta ya guardada sin gastar créditos de TheirStack. El script se regenera con `db/generador`: `node generate.mjs functions.sql ../supabase_scr_TheirStack_Create.sql`.

**Qué se guarda de EnrichLayer y Crustdata**: solo perfiles (tipos `enrichlayer.persona`, `enrichlayer.empresa`, `crustdata.persona`, `crustdata.empresa`; se declara en `persistence` de cada proveedor). `src/lib/redact.ts` reemplaza por `[omitido]` los emails y teléfonos personales de la respuesta y de la solicitud antes de enviarlos a `/__guardar`; el servidor lo repite como segunda barrera. A la solicitud guardada se le agrega la clave `_operacion` (ruta de la operación) para saber qué operación produjo cada perfil.

**Historial**: en «Ejemplos» y «Reales» (no en «Sintéticos»), al abrir un modo o preset sin resultado en pantalla se carga el último resultado guardado de ese tipo, marcado «Histórico» y sin gastar créditos; el control «Historial» permite elegir otro y, en TheirStack, «Ver todos los presets». En EnrichLayer y Crustdata solo las seis operaciones que se guardan tienen historial. El servidor lo lee con `GET /__historial?tipo=&preset=&dias=&limite=` (lista, de más reciente a más antigua, hasta 20; `SP_ConsultaListar`) y `GET /__historial/:id` (detalle completo; `SP_ConsultaObtener`). Sin base de pruebas configurada responde 503 y el control lo explica.

## Estructura

| Ruta | Contenido |
|------|-----------|
| `vite.config.ts` | Proxies hacia cada proveedor, `/__key-status` y endpoint `/__guardar` que guarda cada búsqueda de TheirStack y cada perfil enriquecido, y `/__historial` que los lee de vuelta |
| `src/providers/` | Definición de cada proveedor y su registro |
| `src/workspaces/` | Espacio de trabajo de TheirStack y espacio genérico de catálogo |
| `src/api/catalog.ts` | Cliente genérico de los proveedores de catálogo (llamada, saldo, mensajes de error) |
| `src/lib/openapiCatalog.ts` | Lee el OpenAPI de un proveedor y arma sus operaciones, parámetros, ejemplos y costos |
| `public/specs/` y `scripts/` | Catálogo local de Crustdata y el script que lo regenera (`npm run spec:crustdata`) |
| `src/lib/catalogRequest.ts` | Valida el formulario de una operación y arma la solicitud exacta |
| `src/components/GenericResult.tsx` | Clasificación genérica de cualquier respuesta JSON |
| `src/components/SaveStatus.tsx` | Estado del guardado en la base de pruebas (guardando, guardado, error) |
| `src/components/HistoryBar.tsx`, `src/lib/useHistory.ts`, `src/api/history.ts` | Control «Historial» y lectura de las consultas guardadas |
| `src/lib/redact.ts` | Quita emails y teléfonos personales antes de guardar |
| `db/` | Script SQL del esquema `scr` y su generador (`db/generador`) |
| `src/api/theirstack.ts` | Cliente HTTP de TheirStack, tipos de respuesta, estado de las claves y mensajes de error |
| `src/lib/options.ts` | Valores predefinidos de cada combo |
| `src/lib/filters.ts` | Presets y traducción de filtros al cuerpo de la API |
| `src/lib/classify.ts` | Agregaciones para gráficos y formato |
| `src/lib/sample.ts` | Datos de ejemplo sintéticos (uno de los escenarios simulados de TheirStack) |
| `src/lib/mock/` | Modo simulado: escenarios por operación, armado de cuerpos desde el esquema y ejecutor que reemplaza a la red |
| `src/lib/dataMode.ts` | Modo de datos («Simulados» o «Reales») guardado por proveedor |
| `src/components/ScenarioPicker.tsx` | Selector «Escenario de respuesta» |
| `src/components/` | Interfaz (combos, tabla, gráficos, modales, visor JSON) |

## Notas

- Los nombres de filtros y enums salen del OpenAPI oficial: `https://api.theirstack.com/openapi.json`.
- Plan gratuito de TheirStack: 4 solicitudes/s, 10/min, 50/h y 400/día.
- El modo «vista previa» (`blur_company_data`) aparece en la documentación pero no en el esquema OpenAPI, que rechaza campos adicionales; no está implementado.
