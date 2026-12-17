# Integra · Scraping Test

Submódulo de prueba de Integra, el sistema interno de BSG Institute, para evaluar proveedores de datos del mercado laboral. Es **multiproveedor**: desde el riel se elige el proveedor y cada uno se prueba por separado.

- **TheirStack**: ofertas (`POST /v1/jobs/search`) y empresas (`POST /v1/companies/search`), con filtros, presets, gráficos y guardado en este navegador (con exportación e importación).
- **EnrichLayer**: enriquecimiento de empresas, personas, ofertas e instituciones educativas (29 operaciones `GET`, leídas de su OpenAPI).
- **Crustdata**: datos B2B de empresas, personas, ofertas de empleo, publicaciones y la web (17 operaciones síncronas, casi todas `POST` con cuerpo JSON y casos de ejemplo listos).
- **Individual**: una persona buscada en varios proveedores a la vez (EnrichLayer, Crustdata, People Data Labs y Lusha) y comparada, con simulación y costo estimado antes de cada búsqueda real (ver `PROVEEDORES-LOTES.md`).
- **Lotes**: enriquecimiento de perfiles de una muestra de leads de Integra con EnrichLayer y Crustdata (cascada URL de LinkedIn, celular, email, nombre con empresa, nombre con país), con simulación, tope de créditos, revisión manual y exportación (ver «Lotes de enriquecimiento de perfiles»).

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

Las claves **del servidor nunca llegan al navegador** (las que cada persona ingresa en «Configuración» se quedan en su navegador y solo viajan al servidor local; ver «Claves propias»): el servidor de Vite reenvía `/api-theirstack/*` hacia `https://api.theirstack.com`, de `/api-enrichlayer/*` hacia `https://enrichlayer.com` y de `/api-crustdata/*` hacia `https://api.crustdata.com`, y agrega el encabezado `Authorization` de cada uno (en Crustdata, además, `x-api-version`). Ese reenvío vive en `server/` y lo usan tanto `npm run dev` como las funciones de Vercel (ver «Publicar en Vercel»).

## Datos simulados y reales

Por ahora el módulo se prueba **con datos simulados**: al ejecutar una operación no se llama al proveedor ni se gastan créditos, y la respuesta es la que la **documentación del propio proveedor** muestra para esa situación. Así quien prueba aprende qué datos devolvería cada operación sin necesitar claves.

- **Tres modos por proveedor**: en el riel, debajo del selector de proveedor, el control «Datos: Ejemplos | Sintéticos | Reales». **Ejemplos** son las respuestas documentadas por el proveedor (con su selector de escenario); **Sintéticos** son registros inventados que siguen tus filtros (ver abajo); **Reales** consultan el servicio y gastan créditos. Cada proveedor guarda su elección en el navegador (`integra-scraping-test:datos:<proveedor>`; el valor `simulated` de la versión anterior se lee como Ejemplos) y **todos arrancan en Ejemplos**. «Reales» solo se puede elegir cuando hay una clave del proveedor (la del servidor, según `/__key-status`, o la propia de «Configuración»); si no, el botón queda deshabilitado con la nota ««Reales» estará disponible cuando agregues tu clave de <proveedor>» y el enlace «Agrega tu clave en Configuración.». Con la clave configurada, «Reales» consulta el servicio, mide el costo, lee el saldo y guarda en este navegador (TheirStack, y los perfiles de EnrichLayer y Crustdata).
- **Escenario de respuesta**: junto al botón de ejecutar hay un selector con las situaciones que documenta el proveedor para esa operación: primero los éxitos, luego «Sin resultados» y después los errores por código. Por defecto queda el primer éxito. Debajo se indica la fuente del escenario.
- **Qué cambia mientras simulas**: el botón de ejecutar siempre está habilitado; el medidor dice «Simulado: no consume créditos» y lo que costaría una consulta real; el saldo, el total de créditos de la sesión y los resultados guardados no se tocan; no sale ninguna llamada a los datos del proveedor (solo se lee su OpenAPI para armar los escenarios). El resultado pasa por las mismas vistas de siempre (tabla, gráficos, clasificación, JSON crudo, errores con «Ver detalle técnico») con la marca «Respuesta simulada», y la nota «Fuente» dice de dónde sale: «<fuente> · escenario «<nombre>»». «Ver solicitud» sigue mostrando la solicitud que se enviaría en modo real, marcada como no enviada.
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
| `theirstack` | `src/workspaces/TheirStackWorkspace.tsx` | La interfaz hecha a mano de TheirStack: presets, filtros, parámetros, campos, gráficos, tabla, JSON, ficha, fuente, costo y guardado en este navegador |
| `catalog` | `src/workspaces/CatalogWorkspace.tsx` | Interfaz genérica guiada por el OpenAPI del proveedor: cada operación es un formulario, con costo estimado, costo real, resultado clasificado y JSON crudo |

El espacio de trabajo activo llena el riel con su propia navegación (por portal), y cada espacio conserva su estado mientras cambias de proveedor.

### Agregar un proveedor nuevo

1. Crear `src/providers/<nombre>.ts` con su `ProviderDefinition` (tomar `enrichlayer.ts` como ejemplo si es de catálogo; el OpenAPI debe ser público o accesible por el proxy).
2. Agregar su id a `ProviderId` en `src/providers/types.ts` y su definición a la lista de `src/providers/registry.ts`.
3. En `vite.config.ts`: leer su clave (`loadEnv`), agregar su host y sus rutas permitidas en `server/relay.ts` (más la regla de `vercel.json`) y sumarlo al estado de claves de `server/keyStatus.ts`.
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

## Lotes de enriquecimiento de perfiles

El área **Lotes** (selector «Explorar | Lotes» en la parte de arriba del riel) prueba el **enriquecimiento de perfiles** con una muestra de leads de Integra (Perú, Colombia y México): para cada lead y cada proveedor se busca a la persona con una **cascada** (celular, email, nombre con empresa, nombre con país), se detiene en el primer acierto confiable, se trae el perfil y se compara cuántos encontró cada proveedor, cuánto costó y qué tan completo vino. **TheirStack no ofrece datos de personas**, por eso no participa (la interfaz lo dice en una línea). El área «Explorar» sigue igual. La elección del área se guarda en `localStorage` (`integra-scraping-test:area`).

### Flujo (cuatro pasos)

1. **Muestra** (`SampleStep`, `lib/batch/sample.ts`): subir un `.csv` o pegar las filas copiadas de Excel. El separador (`,` `;` tabulación), las comillas, el BOM y los saltos CRLF se detectan solos; el archivo en Windows-1252 de Excel también se lee. Los títulos se reconocen sin importar mayúsculas ni tildes y con alias: `IdOportunidad` (obligatoria, entero), `IdAlumno`, `Nombres` (o `Nombre1` + `Nombre2`), `ApellidoPaterno`, `ApellidoMaterno` (o `Apellidos`), `Celular`, `Email` (o `Email1`), `Pais` (ISO2, nombre o prefijo 51/57/52; también `IdCodigoPais`), `Empresa`, `Cargo`, `Segmento` y `LinkedIn` (opcional: el enlace del perfil, `linkedin.com/in/usuario`; se guarda solo en memoria). «Descargar plantilla» baja un CSV con los títulos y una fila ficticia; «Cargar muestra de prueba» genera 20 leads ficticios (correos `.example`, celulares `+51 900 000 0xx`) de los tres países y tres segmentos. Se normaliza (`lib/batch/normalize.ts`): celular a E.164 con el prefijo del país (PE: 9 dígitos que empiezan con 9; CO: 10 que empiezan con 3; MX: 10), email en minúsculas y validado, nombres en formato título para mostrar. El resumen cuenta filas leídas, válidas, rechazadas (sin llave o sin con qué buscar, con su motivo), repetidas (se queda la primera) y avisos, la cobertura (celular, email, nombre, empresa) y la distribución por país y segmento. La vista previa muestra celulares y emails **ocultos** (`+51 9•• ••• •12`, `j•••@dominio.com`) hasta pulsar «Mostrar datos».
2. **Configuración** (`ConfigStep`, `lib/batch/config.ts`): proveedores a usar, métodos activos en su orden fijo, «Traer el perfil completo al encontrar» (por proveedor, activo por defecto), candidatos máximos en la búsqueda por nombre (3), tope de créditos por proveedor (obligatorio en real; por defecto el menor entre el saldo y 50), tamaño del piloto («Primeros 10», «Toda la muestra» u otro número), solicitudes por minuto por proveedor (EnrichLayer 2, Crustdata 5) y el modo: **Simulación** (por defecto) o **Real** (solo si `/__key-status` dice que el proveedor tiene clave). Debajo, el **costo y tiempo estimados** (`lib/batch/estimate.ts`): créditos mínimo y máximo, ≈ US$ con el plan de referencia del proveedor cuando tiene precio publicado, solicitudes, duración según las solicitudes por minuto y, en real, el saldo vivo (lectura gratuita) con un veredicto «Alcanza / Puede no alcanzar / No alcanza». El **mínimo** supone que el primer método aplicable acierta con todos; el **máximo**, que todos los métodos corren y cobran con todos (es una cota). Una ejecución real abre antes la confirmación de siempre con esos números.
3. **Ejecución** (`RunStep`, `useBatchRun`): avance por proveedor, encontrados por método, revisión, no encontrados, errores y omitidos, créditos usados contra el tope, tiempo transcurrido y restante, un registro de las últimas consultas (celulares y emails ocultos, nombres solo con iniciales) y Pausar / Reanudar / Cancelar.
4. **Resultados** (`ResultsStep`, `lib/batch/report.ts`): gráficos de coincidencia por proveedor, método, país y segmento; créditos y créditos por perfil encontrado; resultado de cada búsqueda; completitud de los perfiles encontrados (titular, cargo actual, experiencia, educación, habilidades, ubicación); una tabla con una fila por lead y un grupo de columnas por proveedor (clic en la fila: cada intento y «Ver perfil», que abre la clasificación de siempre); la **cola de revisión** y la exportación a CSV.

### La cascada de cada proveedor

Los costos y formas salen de los OpenAPI de cada proveedor; las opciones para **no pagar cuando no hay coincidencia** se piden siempre.

| Proveedor | Método | Llamada | Costo y opción sin cobro |
|-----------|--------|---------|--------------------------|
| EnrichLayer | URL de LinkedIn (primero) | `GET /api/v2/profile?profile_url=<enlace>&skills=include`; la respuesta ya es el perfil completo | 1 crédito si hay perfil; el perfil devuelto debe tener el mismo usuario del enlace |
| Crustdata | URL de LinkedIn (primero) | `POST /person/enrich` con `professional_network_profile_urls` y los campos del perfil completo | Desde 1 crédito por registro (`X-Credits-Used`) |
| EnrichLayer | Celular | `GET /api/v2/resolve/phone?phone_number=<E.164>` | 3 créditos; **no cobra** si no encuentra |
| EnrichLayer | Email | `GET /api/v2/profile/resolve/email?email=…&lookup_depth=superficial` (+ `enrich_profile=enrich` con el perfil completo activo) | 3 créditos (+1 con `enrich`). Con `lookup_depth=deep`, que es el valor por defecto, cobraría aunque no hubiera coincidencia: **siempre se envía `superficial`** |
| EnrichLayer | Nombre y empresa | `GET /api/v2/profile/resolve?first_name&last_name&company_domain=<empresa>&similarity_checks=skip` (+ `enrich_profile=enrich`) | 2 créditos (+1 con `enrich`). **Siempre `similarity_checks=skip`** (según la especificación, evita el cobro de un resultado nulo); como así devuelve la persona más cercana, la similitud se calcula aquí |
| EnrichLayer | Nombre y país | `GET /api/v2/search/person?first_name&last_name&country=<ISO2>&page_size=<n>&enrich_profiles=enrich` | 3 créditos por perfil devuelto + 1 por el perfil con sus datos (4 por candidato); `page_size` pequeño (3). Se pide `enrich` porque sin los datos del perfil no se puede puntuar a los candidatos |
| EnrichLayer | Perfil completo | `GET /api/v2/profile?profile_url=…&skills=include` | 1 crédito |
| Crustdata | Email | `POST /person/identify` con `{"emails":[…]}`, **hasta 25 por solicitud** | 1 crédito por coincidencia; lo que no coincide es gratis |
| Crustdata | Nombre y país | `POST /person/search` con filtros `basic_profile.name` (`(.)`: todas las palabras, en cualquier orden) y `basic_profile.location.country` (`=`), `fields: ["basic_profile"]` y `limit` pequeño | 0,03 por resultado (solo campos básicos: cada grupo premium se cobra aparte) |
| Crustdata | Perfil completo | `POST /person/enrich` con `crustdata_person_ids` (hasta 25) y `basic_profile`, `experience`, `education`, `social_handles` | Desde 1 crédito por registro |

Crustdata no tiene búsqueda por celular ni por nombre con empresa. El costo real de cada llamada de Crustdata viene en `X-Credits-Used`. Una cuenta de autoservicio recibe un 403 en `/person/identify` con emails: ese método se **desactiva para el resto del lote** (queda «omitido» con el motivo) y la cascada sigue con el nombre.

**Decisión de cada método** (`lib/batch/match.ts`): se puntúa a cada candidato con el parecido del nombre (sin tildes ni mayúsculas, tolerante al orden y a un segundo apellido ausente; el nombre pesa 0,45 y el apellido 0,55, así que con uno solo no se llega a «consistente»), la coincidencia de país, el parecido de empresa cuando se conoce y los puntajes del proveedor. Resultados: **encontrado** (celular o email cuyo perfil tiene un nombre consistente o no trae nombre; un único candidato por nombre con parecido alto y país o empresa que coinciden), **requiere revisión** (varios candidatos, parecido bajo, país o empresa sin confirmar, o un celular o email cuyo perfil no se parece al lead), **no encontrado** (sin candidatos, o ninguno se parece al lead), **error** u **omitido** (método sin datos, plan sin esa consulta, o proveedor detenido). La cascada se detiene en el primer «encontrado»; tras una «revisión» sigue solo si queda un método de identificador más fuerte.

**Ejecución** (`lib/batch/engine.ts`): cada proveedor corre en paralelo con su propia cola; las solicitudes de un proveedor son secuenciales y se espacian con una ventana deslizante de solicitudes por minuto. Un 429 espera el `Retry-After` (o un retroceso exponencial) y reintenta; un 503 se reintenta hasta 2 veces; un 402/403 sin créditos o un 401 detiene al proveedor; si la siguiente solicitud superaría el **tope de créditos** el proveedor se detiene y los leads que faltan quedan «omitidos» con el motivo. Los créditos de Crustdata salen del encabezado; los de EnrichLayer se estiman con la tarifa y se **concilian con el saldo** (se lee al empezar, cada 10 solicitudes y al terminar). Pausar y cancelar detienen cada proveedor entre solicitudes.

**Revisión**: para cada «requiere revisión» se comparan, lado a lado, los datos del lead (nombre, país, empresa y cargo visibles; celular y email ocultos, con «Mostrar datos») y cada candidato. «Aceptar» trae el perfil completo si está activado (puede usar créditos), lo guarda y marca el resultado como revisado a mano (`EsRevisadoManual`); «Descartar todos» lo deja como no encontrado.

### Simulación

La **Simulación** no llama a ningún proveedor ni gasta créditos: el mismo motor corre con un transporte simulado (`lib/batch/simulate.ts`) que responde con la forma de cada proveedor y resultados deterministas de un generador de números con semilla, con tasas de acierto verosímiles por método (EnrichLayer: celular 25 %, email 35 %, nombre y empresa 45 %, nombre y país 30 %; Crustdata: email 40 %, nombre y país 30 %), celulares o emails que apuntan a otra persona y homónimos. Los perfiles son inventados con el generador sintético (`lib/mock/synthetic.ts`) a partir del OpenAPI del proveedor, con datos faltantes al azar para que la completitud no sea siempre 100 %. Solo se lee el OpenAPI de cada proveedor; no sale ninguna llamada a sus datos. Una simulación **no se guarda** salvo que marques «Guardar esta simulación» (se guarda en este navegador marcada como simulación, sin perfiles).

### Privacidad

- Los celulares, emails y enlaces de LinkedIn de los leads **viven solo en la memoria de la pestaña**: nunca en `localStorage`, nunca en los datos guardados, nunca en las exportaciones. Un intento por enlace de LinkedIn se guarda con el código de método `perfil` y sin el enlace.
- En este navegador solo se guardan la llave de Integra (`IdOportunidad`, `IdAlumno`), el país, el segmento, banderas que dicen si el lead tenía celular, email, nombre y empresa, la configuración del lote y, de cada intento, el método, el resultado, la confianza, los créditos, la duración, el código HTTP, un texto de error **con emails y números enmascarados** y el enlace del perfil encontrado. Lo garantizan `lib/batch/wire.ts` (arma las cargas sin datos de contacto) y, otra vez, `lib/storage/lotes.ts`, que reconstruye cada carga con una lista de campos permitidos y rechaza todo lo que parezca un email o un teléfono. Al importar un archivo se vuelve a aplicar la misma limpieza.
- Los perfiles encontrados se guardan como consultas (tipos `enrichlayer.persona` y `crustdata.persona`, con los datos de contacto reemplazados por `[omitido]`) y su `idConsulta` se asocia al intento y al resultado. De Crustdata, que devuelve varios perfiles en una sola respuesta, se guarda la respuesta de cada persona por separado.
- La exportación CSV (UTF-8 con BOM, CRLF) trae una fila por lead y proveedor: `IdOportunidad`, `País`, `Segmento`, `Proveedor`, `Resultado`, `Método`, `Confianza`, `Créditos`, `UrlPerfil`, `Titular`, `CargoActual`, `EmpresaActual`, `Ubicación`, `EducaciónPrincipal`, `NExperiencias`, `NHabilidades`. **Sin celular ni email**; las celdas que empiezan con `=`, `+`, `-` o `@` llevan un apóstrofe para que Excel no las ejecute como fórmula.

### Guardado de los lotes en el navegador

Los lotes se guardan en este navegador (`src/lib/storage/lotes.ts`; no hay rutas de servidor ni base de datos). Cada lote es un documento con su cabecera, sus registros, los resultados finales y los intentos, y `src/api/batch.ts` mantiene las funciones de siempre (`registrarLote`, `registrarIntento`, `registrarResultado`, `actualizarEstado`, `listarLotes`, `obtenerLote`).

- **Registrar**: valida el nombre (hasta 80 caracteres, sin emails), los registros (hasta 5000, sin datos de contacto) y la configuración; el lote nace en `borrador` y el número que se muestra («lote N.º») crece de uno en uno en este navegador.
- **Intentos y resultados**: un intento por solicitud (métodos `celular`, `email`, `nombre_empresa`, `nombre_pais`, `perfil`; resultados `encontrado`, `requiere_revision`, `no_encontrado`, `error`, `omitido`). El resultado final es uno por registro y proveedor: al aceptar o descartar una revisión reemplaza al anterior.
- **Estado**: `borrador`, `en_ejecucion`, `pausado`, `completado`, `cancelado`; cada cambio se guarda de inmediato. Los intentos y resultados se agrupan y se escriben como mucho cada 300 ms para no reescribir el lote entero por cada intento.
- **Lista y detalle**: de más reciente a más antiguo, últimos 180 días.

Cada intento y cada resultado se registran a medida que ocurren, de a uno y en orden, con 2 reintentos; si una escritura no se logra se cuenta y se avisa («Guardado parcial»), pero la ejecución no se detiene. **Abrir un lote guardado** (desde el riel) muestra sus resultados guardados, sus intentos y, con «Ver perfil», el perfil leído por su `idConsulta`; no trae celulares, emails ni nombres, y su cola de revisión no se puede resolver porque los candidatos no se guardan. Allí mismo, «Exportar CSV» baja la tabla y «Exportar JSON» baja el lote (con las consultas a las que apunta) en el formato que lee «Importar». **Para continuar un lote que no terminó** hay que volver a subir el mismo archivo en un lote nuevo: los leads se reconocen por su `IdOportunidad`.

### Pruebas

`npm test` corre Vitest sobre la lógica pura (`src/lib/batch/*.test.ts`): lectura y normalización de la muestra, enmascarado, parecido y decisión, estimación de costo, el motor con un transporte y un reloj falsos (orden de la cascada, lotes de 25, `Retry-After`, reintentos, tope de créditos, créditos agotados, pausa y cancelación, conciliación con el saldo), los adaptadores de cada proveedor, el reporte y la exportación, el guardado, la exportación y la importación del navegador (en memoria) y la simulación. No usan la red.

## Resultados temporales de la pestaña

Las búsquedas y los enriquecimientos reales, su historial y los lotes quedan **solo en la memoria de esta pestaña**. Al recargarla o cerrarla, desaparecen. La app no lee ni modifica los datos de versiones anteriores en IndexedDB. Solo las preferencias y las claves que eliges recordar quedan en `localStorage`.

**No hay base de datos ni Supabase**: las funciones de Vercel solo reenvían las solicitudes a los proveedores; no almacenan resultados. Los scripts de `db/` quedan como referencia histórica.

**Exportar e importar manualmente** (área **Configuración → Datos temporales de esta pestaña**):

- Muestra cuántas consultas y lotes hay y su tamaño aproximado.
- **Exportar todo** baja un archivo `integra-scraping-test-AAAA-MM-DD.json` con `schema` (`integra-scraping-test`), `version` (1), la fecha de exportación, el nombre de quien probó, las consultas y los lotes.
- **Importar** valida el archivo (formato y versión; uno inválido o de una versión más nueva muestra un error claro y no importa nada) y lo mezcla con lo que ya hay: cada registro tiene un `uid` único, así que importar dos veces el mismo archivo no duplica nada («Se importaron N consultas y M lotes; K ya existían.»). Lo nuevo recibe el siguiente número de este navegador y los lotes siguen apuntando a sus consultas. Se vuelve a quitar cualquier dato de contacto.
- **Borrar todo** pide confirmación en la misma pantalla («¿Borrar N consultas y M lotes de este navegador? No se puede deshacer.»).

**Qué se guarda de EnrichLayer y Crustdata**: solo perfiles (tipos `enrichlayer.persona`, `enrichlayer.empresa`, `crustdata.persona`, `crustdata.empresa`; se declara en `persistence` de cada proveedor). `src/lib/redact.ts` reemplaza por `[omitido]` los emails y teléfonos personales de la respuesta y de la solicitud, y `src/lib/storage/consultas.ts` lo repite antes de guardar. De People Data Labs y Lusha solo se guarda la ficha profesional. A la solicitud guardada se le agrega la clave `_operacion` (ruta de la operación) para saber qué operación produjo cada perfil. Cada consulta guarda además el proveedor, el tipo, el preset, la duración, los créditos cuando se conocen y el nombre de quien probó.

**Historial**: en «Ejemplos» y «Reales» (no en «Sintéticos»), al abrir un modo o preset sin resultado en pantalla se carga el último resultado guardado de ese tipo, marcado «Histórico» y sin gastar créditos; el control «Historial» permite elegir otro y, en TheirStack, «Ver todos los presets». En EnrichLayer y Crustdata solo las seis operaciones que se guardan tienen historial. Se lee del navegador: lista de más reciente a más antigua (hasta 20, o 60 en los proveedores de catálogo) y detalle completo.

## Estructura

| Ruta | Contenido |
|------|-----------|
| `vite.config.ts` | Configuración de Vite y el relevo hacia los proveedores y `/__key-status` (el mismo código de `server/`) |
| `src/lib/storage/` | Almacén temporal en memoria para consultas y lotes; exportación e importación manual |
| `src/workspaces/BatchWorkspace.tsx`, `src/components/batch/` | Área «Lotes»: pasos Muestra, Configuración, Ejecución y Resultados, riel de lotes guardados y lote guardado |
| `src/lib/batch/` | Lógica pura de los lotes (muestra, normalización, parecido, estimación, motor, adaptadores por proveedor, simulación, reporte, contrato con la base) y sus pruebas `*.test.ts` |
| `src/api/batch.ts` | Funciones de los lotes guardados (sobre `src/lib/storage/lotes.ts`) |
| `src/workspaces/IndividualWorkspace.tsx`, `src/components/individual/`, `src/lib/individual/` | Área «Individual»: registro de consultas, pantalla «Persona», planificador de ejecuciones (una por proveedor o por método), captura de solicitudes y comparación de resultados |
| `src/providers/` | Definición de cada proveedor y su registro |
| `src/workspaces/` | Espacio de trabajo de TheirStack y espacio genérico de catálogo |
| `src/api/catalog.ts` | Cliente genérico de los proveedores de catálogo (llamada, saldo, mensajes de error) |
| `src/lib/openapiCatalog.ts` | Lee el OpenAPI de un proveedor y arma sus operaciones, parámetros, ejemplos y costos |
| `public/specs/` y `scripts/` | Catálogo local de Crustdata y el script que lo regenera (`npm run spec:crustdata`) |
| `src/lib/catalogRequest.ts` | Valida el formulario de una operación y arma la solicitud exacta |
| `src/components/GenericResult.tsx` | Clasificación genérica de cualquier respuesta JSON |
| `src/components/SaveStatus.tsx` | Estado del guardado en este navegador (guardando, guardado, error) |
| `src/components/HistoryBar.tsx`, `src/lib/useHistory.ts`, `src/api/history.ts` | Control «Historial» y lectura de las consultas guardadas |
| `src/lib/redact.ts` | Quita emails y teléfonos personales antes de guardar |
| `db/` | Scripts SQL del esquema `scr` de Supabase y su generador, solo como referencia histórica: ya no se usan |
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


## Claves propias en «Configuración»

Cada persona puede ingresar sus propias claves de acceso (API key) en el área **Configuración** del riel, sin tocar el archivo `.env`. Las claves quedan **solo en ese navegador**: en el almacenamiento local si marcas «Recordar en este navegador», o solo en la pestaña (se borran al cerrarla) si no. Viajan al servidor local en el encabezado `x-integra-clave` de cada consulta; el servidor lo usa para llamar al proveedor y lo descarta. No se guardan en las consultas ni lotes guardados, en el historial, en la configuración de los lotes ni en las exportaciones, y no aparecen en «Ver solicitud y JSON».

- **Prioridad**: si el navegador tiene una clave válida para el proveedor, se usa esa; si no, la del servidor (`.env`). Un proveedor está disponible (modo «Reales», lotes reales) si tiene alguna de las dos. Al agregar o quitar una clave, el riel, las pantallas y los lotes abiertos se actualizan al instante.
- **Probar**: lee un endpoint que, según la documentación del proveedor, no gasta créditos: saldo en TheirStack, EnrichLayer y Crustdata; `GET /v5/autocomplete` en People Data Labs (ruta local `/__people/peopledatalabs/v5/autocomplete`, con consulta fija); `GET /v3/account/usage` en Lusha. El resultado se guarda junto a la clave.
- **Nombre para el registro** (opcional): se guarda con cada consulta y lote de este navegador y aparece en las exportaciones (letras, números, `.`, `_`, `@` y `-`, hasta 50). No viaja al servidor.
- `/__key-status` sigue informando solo lo que tiene el servidor; las claves del navegador nunca se le envían. Código: `src/lib/keys/`.

## Publicar en Vercel

La app se puede publicar en Vercel (plan Hobby) para pruebas personales.

- **Proyecto**: importa el repositorio desde GitHub, rama `main`. Preset **Vite**, comando de build `npm run build`, carpeta de salida `dist`.
- **Variables de entorno**: ninguna. En Vercel no hay claves del servidor; cada persona ingresa las suyas en **Configuración** y quedan solo en su navegador (esto evita que alguien con el enlace gaste créditos ajenos).
- **Qué hace cada función** (carpeta `api/`, con las reglas de `vercel.json`):
  - `api/relay.ts`: reenvía `/api-theirstack/*`, `/api-enrichlayer/*` y `/api-crustdata/*` a cada proveedor, con la clave del navegador y solo hacia rutas permitidas (máx. 120 s).
  - `api/people.ts`: lo mismo para `/__people/*` (People Data Labs y Lusha), con sus rutas y campos fijos (máx. 90 s).
  - `api/key-status.ts`: responde `/__key-status` indicando que el servidor no tiene claves.
- **Límite de duración**: en Hobby cada función puede tardar hasta 300 s como máximo; aquí se usan 120 s y 90 s, y la consulta al proveedor se corta antes (100 s y 75 s).
- **Datos**: no hay base de datos ni rutas de guardado en el servidor. Los resultados quedan en memoria hasta recargar o cerrar la pestaña. **Configuración** permite exportarlos o importarlos manualmente.
- **Código compartido**: `server/` lo usan las funciones de Vercel y `npm run dev` (que además usa las claves de `.env` como respaldo), así que ambos se comportan igual.
