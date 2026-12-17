# People Data Labs y Lusha en Lotes

En cada lote nuevo, People Data Labs y Lusha aparecen seleccionados si el servidor tiene configurada su clave. La selección se puede cambiar y no modifica lotes ya abiertos o guardados. El lote siempre comienza en simulación; abrir la pantalla no ejecuta búsquedas. Para probar sin costo, usa **Lotes → Simulación**. El simulador no mide cobertura ni precisión real en Perú, Colombia o México.

Para habilitar consultas reales, configura `PDL_API_KEY` o `LUSHA_API_KEY` en el entorno del servidor local (o en su archivo `.env.local`, nunca en Git ni con prefijo `VITE_`). Reinicia Vite **después de cancelar los lotes abiertos**. Una clave configurada no garantiza que el plan tenga acceso a la API. Las fichas y los lotes se guardan en este navegador: no hace falta preparar ninguna base de datos (los scripts de `db/` ya no se usan).

- **People Data Labs:** una consulta combina email, celular y datos profesionales disponibles. Exige un nombre, al menos un dato profesional (cargo, empresa o enlace a LinkedIn) y una puntuación de coincidencia de al menos 8/10; un desajuste de país o identificador pasa a revisión. Se estima un crédito por respuesta 200 y cero por 404. [Contrato](https://docs.peopledatalabs.com/docs/reference-person-enrichment-api).
- **Lusha:** búsqueda de una persona por email o por nombre y empresa. La respuesta ya incluye la ficha profesional disponible: no se compran emails ni teléfonos ni se llama a ningún endpoint de revelado. Antes de buscar, se verifica la tarifa del plan mediante `/v3/account/usage`; sin tarifa válida no se consulta. Se usa `billing.creditsCharged` cuando está disponible. [Búsqueda](https://docs.lusha.com/api-reference/search/search-contacts) · [Tarifa del plan](https://docs.lusha.com/account/usage).

Para comparar el rendimiento de cada proveedor por separado, activa solo uno por lote. Con varios activos se siguen en orden; desde la primera coincidencia aceptada se omiten las demás búsquedas de ese lead. Para un piloto real, empieza con un lead conocido y un tope pequeño. Los resultados se exportan en el CSV compatible con Excel, sin datos de contacto. El navegador conserva la ficha profesional seleccionada (sin correo ni teléfono) en la respuesta de la consulta y enlaza su número al resultado. No hay tablas normalizadas de experiencia, educación ni empresa para estos dos proveedores. Para recuperar una ficha registrada, abre **Lotes guardados → Ver ficha → Ver perfil**. Si el lote indica «Guardado parcial», exporta los resultados (CSV o JSON) antes de cerrar la pestaña: una ficha sin número confirmado no puede reabrirse. Lo guardado vive solo en este navegador: exporta desde **Configuración → Exportar todo** lo que quieras conservar. Desde el selector de **Explorar**, el grupo «Consulta individual» ofrece «People Data Labs · consulta individual» y «Lusha · consulta individual»: abren **Individual → Persona** con solo ese proveedor elegido (ver más abajo).


## URL de LinkedIn como método de búsqueda

El enlace del perfil de una persona es el identificador más fuerte, así que **va primero** en la cascada de los cuatro proveedores. Solo corre con los leads que traen un enlace válido de LinkedIn de una persona (`linkedin.com/in/<usuario>`; las páginas de empresa y otros sitios se rechazan). En la muestra se reconoce la columna opcional `LinkedIn` (también `URL LinkedIn`, `Perfil LinkedIn`, `LinkedIn URL`...), que cuenta en la cobertura y en la plantilla.

- **EnrichLayer:** `GET /api/v2/profile?profile_url=…`; la respuesta ya es el perfil completo, así que no hay una segunda solicitud (1 crédito si hay perfil).
- **Crustdata:** `POST /person/enrich` con `professional_network_profile_urls` y los mismos campos del perfil completo (desde 1 crédito por registro, exacto en `X-Credits-Used`).
- **People Data Labs:** el campo `profile` de `/v5/person/enrich` (`linkedin.com/in/<usuario>`); se cobra solo la respuesta 200 y la ruta local solo lo acepta si es un enlace de una persona de LinkedIn.
- **Lusha:** `linkedinUrl` dentro de `contacts` en `/v3/contacts/search`, con el mismo cargo de búsqueda de siempre; nunca se llama a los endpoints de revelado. Esa búsqueda lleva solo el enlace: si el enlace no encuentra a nadie, no se prueba además el email de ese lead.

**Cuándo se acepta:** el perfil devuelto debe tener el mismo usuario del enlace enviado (o, en People Data Labs, la respuesta debe ser 200 con una probabilidad de 8 o más). Si no, queda «requiere revisión».

**Privacidad:** como el celular y el email, el enlace de entrada solo vive en la memoria de la pestaña. No se guarda en este navegador, no sale en el CSV ni en el JSON y no hay ninguna bandera nueva: un intento o resultado de este método se guarda con el código `perfil` y **sin** el enlace; la ficha guardada tampoco lleva el enlace como parámetro de la solicitud.

## Individual: una persona, varios proveedores

El área **Individual** (selector «Explorar | Individual | Lotes») busca a **una persona** en los proveedores que elijas y compara lo que devuelve cada uno. La primera consulta es **Persona**; **Empresa** y **Ofertas de empleo** se habilitan después y ya están registradas (`src/components/individual/capabilities.tsx`).

- Los datos de la persona (nombres, apellidos, celular, email, empresa, cargo, país y URL de LinkedIn) se validan con las mismas reglas de los lotes y **no se guardan**: ni en este navegador, ni en las exportaciones, ni en ningún archivo.
- Cada proveedor corre en su **propia ejecución**, de modo que un acierto en uno no hace que se omitan los otros. Con «Detenerse en el primer acierto» cada proveedor prueba sus métodos en orden; con «Probar cada método por separado» hay una ejecución por proveedor y método (cuesta más) para ver qué dato resuelve cada uno.
- El **Cuadro 1** muestra el costo estimado por proveedor antes de buscar. En **Real** se pide confirmación y el tope de créditos de cada ejecución es su máximo estimado, redondeado hacia arriba (Lusha cobra según la tarifa de la cuenta: tope fijo de 5 créditos por ejecución). Sin clave, un proveedor no se usa en Real.
- En **Simulación** (por defecto) no se llama a ningún proveedor ni se guarda nada. En Real, las fichas encontradas o aceptadas se guardan como en Lotes (`<proveedor>.persona`), sin los datos de la persona buscada.
- Cada columna del **Cuadro 2** tiene su «Fuente»: la solicitud exacta (método, ruta, parámetros o cuerpo) y la respuesta cruda, sin la clave.

## Claves propias en Configuración

Además de las claves del servidor, cada persona puede ingresar la suya en **Configuración** (por proveedor, solo en su navegador). Un proveedor con clave propia queda disponible para el modo real de los lotes aunque el servidor no tenga la suya; si no hay clave propia, se usa la del servidor, si existe. Al agregar una clave de People Data Labs o Lusha, el lote nuevo abierto lo selecciona; al quitarla, el modo real deja de poder ejecutarlo. Un lote en curso o guardado no cambia. La clave no se guarda en la configuración del lote, ni en los datos guardados ni en el CSV.
