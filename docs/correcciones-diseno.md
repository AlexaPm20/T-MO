# Correcciones de diseño

> Documento para un agente de código. **El agente no ve imágenes**: cada punto describe con palabras lo que se ve hoy, la causa en el código (archivo, clase y regla CSS) y el resultado esperado. Las rutas son relativas a la raíz del repo; las de estilos, a `Frontend/src/estilos/modulos/`.
>
> Trabaja un punto a la vez. Al terminar cada uno, corre `npm run lint` y `npm run build` en `Frontend/`, revisa la pantalla en el navegador (`npm run dev`, puerto 5173) y marca el punto como hecho en la tabla.

## Reglas generales

- Se ajusta la interfaz existente; **no** se rehace. La web ya tiene tema claro y oscuro (`:root[data-tema="oscuro"]` en `global.css`): todo lo nuevo debe verse bien en los dos, usando solo variables.
- Colores, radios, espacios y tamaños de letra salen de las variables de `Frontend/src/estilos/global.css`. No escribas valores fijos si existe la variable:
  - Radios: `--r` (16px, tarjetas) y `--r-s` (10px, elementos internos).
  - Separación entre tarjetas: `--bento` (12px). Espacios: `--s1` (8px), `--s2` (16px), `--s3` (24px).
  - Letra: `--t-2xs` 11px, `--t-xs` 12px, `--t-sm` 13px, `--t-md` 14px, `--t-base` 15px, `--t-lg` 18px (título de tarjeta), `--t-xl` 22–28px (título de página), `--t-kpi` 30–40px (cifra de KPI).
  - Colores: `--p` azul principal, `--p-fondo` relleno azul, `--p-soft` azul muy claro, `--a` lila, `--mu` texto gris, `--ln` líneas, `--card` fondo de tarjeta, `--bad` solo para vencido o peligro.
- Si un estilo se comparte entre pantallas, corrígelo en la regla compartida, no con parches por pantalla.
- Textos de la interfaz, comentarios y commits en español.

## Estado

| # | Pantalla | Corrección | Estado |
| --- | --- | --- | --- |
| 1 | Mi agente → pestañas «Chat / Oficina» | La barra mide solo lo que ocupan los dos botones | Pendiente |
| 2 | Oficina virtual | Disponible para todos, con los proyectos a los que pertenece cada quien | Pendiente |
| 3 | Oficina virtual | Acciones de los agentes en vivo (Stick y navegador), sin retraso | Pendiente |
| 4 | Oficina virtual | Modo noche según el tema de la web (claro u oscuro) | Pendiente |
| 5 | Menú → nuevo módulo «Archivos» | Todos los entregables (archivos y enlaces) de las actividades del proyecto | Pendiente |
| 6 | Consola → Conocimiento | Reportes simples de 7, 15 y 30 días con gráficas; modelos ocultos y anexo técnico | Pendiente |
| 7 | Actividades → detalle de una actividad | Nombre dentro de la tarjeta de datos; columna izquierda a la altura de comentarios, dividida en dos mitades iguales | Hecho |

---

## 1. Mi agente: pestañas «Chat / Oficina» a lo ancho de sus botones

**Dónde:** `Frontend/src/modulos/agente/AgentePage.jsx` (`<Interruptor pestanas className="agente-pestanas" …>`) y `agente.css`.

**Cómo se ve hoy:** al entrar a «Mi agente», debajo del encabezado aparece el interruptor con dos botones, «Chat» (seleccionado, pastilla azul) y «Oficina». El contorno gris redondeado del interruptor se estira por **todo el ancho de la pantalla**, aunque los botones ocupan solo unos 150px a la izquierda; el resto es una barra vacía.

**Causa:** `.agente-pagina` es `display: flex; flex-direction: column`, así que sus hijos se estiran a lo ancho (`align-items: stretch` por defecto). La clase `.agente-pestanas` no tiene reglas que lo eviten.

**Resultado esperado:**
- El interruptor mide solo lo que ocupan sus dos botones más su relleno: `.agente-pagina > .agente-pestanas { align-self: flex-start }` (o `width: fit-content`).
- Debe verse bien desde la primera carga, sin cambiar de tamaño al recargar ni al cambiar de pestaña. Si la pastilla animada (`.interruptor-pastilla`, en `animaciones.css`) se mide antes de que el contenedor tenga su ancho final, recalcularla tras el primer render.
- Con el punto 2, la pestaña la ve todo el mundo, no solo Alexa.

**Cómo comprobar:** recarga `/agente` con la caché vacía; el contorno del interruptor termina justo después de «Oficina», y al cambiar de pestaña la pastilla azul queda bajo el botón elegido.

## 2. Oficina virtual para todos, por proyecto

**Dónde:** backend `Backend/agente/oficina.py` (`exigir_acceso`, `CORREOS_PERMITIDOS`, `proyectos()`), `Backend/agente/views.py` (`OficinaView`, `OficinaProyectoView`; rutas `api/agente/oficina/` y `api/agente/oficina/<id>/` en `Backend/config/urls.py`). Frontend: `Frontend/src/modulos/agente/AgentePage.jsx` (variable `esAlexa`, comparada con dos correos fijos) y `Frontend/src/modulos/oficina/OficinaAgente.jsx`.

**Cómo funciona hoy:** solo la cuenta de Alexa ve la pestaña «Oficina». El backend rechaza a cualquier otro usuario con 403 («La oficina virtual está disponible solo para Alexa.») y `proyectos()` devuelve **todos** los proyectos del sistema para el selector.

**Resultado esperado:**
- **Todos los usuarios** ven la pestaña «Oficina» en «Mi agente».
- El selector de proyectos de la oficina lista solo los proyectos donde la persona es líder o miembro (`PROYECTO_MIEMBRO`), los activos primero. **Sin excepción por correo**: Alexa también ve solo los suyos.
- `OficinaAgente.jsx` ya tiene un `Selector` de proyecto y ya elige primero el proyecto activo de la app (`useProyectoActivo` de `Frontend/src/layout/proyectoActivo.js`) si está en la lista. Conserva ese comportamiento; solo cambia la lista que llega del backend.
- `OficinaProyectoView` responde 403 (`PermissionDenied`) si la persona no pertenece al proyecto pedido, y 404 si no existe.
- Borrar `CORREOS_PERMITIDOS`, `exigir_acceso` (o cambiarla por «pertenece al proyecto») y la variable `esAlexa` del frontend.
- Si la persona no pertenece a ningún proyecto, la oficina muestra un estado vacío («Aún no perteneces a ningún proyecto»).
- **Pruebas:** un miembro ve solo sus proyectos en `GET api/agente/oficina/`; un usuario ajeno recibe 403 en `GET api/agente/oficina/<id>/`.

## 3. Oficina virtual: acciones de los agentes en vivo

### 3.0 Cómo funciona hoy

- La oficina pinta un agente (monito) por integrante del proyecto. `OficinaAgente.jsx` consulta `GET api/agente/oficina/<id>/` **cada 10 segundos** (`CADA = 10 * 1000`) y `Frontend/src/modulos/oficina/motor.js` decide qué hace cada monito.
- Lo único que muestra de la actividad del agente son las **peticiones ya guardadas** (`PeticionAgente`, función `_peticiones` en `oficina.py`: las de los últimos 10 minutos y las pendientes de aprobación de hoy). Es decir, solo se ve algo **después** de que la acción quedó registrada, y con hasta 10 s de retraso. No se ve cuando alguien está escribiendo, hablando al Stick o esperando la respuesta de la IA.

- **Dónde se pinta el globo hoy:** `motor.js` calcula para cada monito un `globo` (texto) en `obligacion()`. Si hay una reunión en curso: «En reunión: <título>». Si hay una petición reciente: el texto de `GLOBOS[tipo]` en `Frontend/src/modulos/oficina/datos.js` (por ejemplo `asignar_actividad: 'Asignando nueva actividad…'`) o «Esperando aprobación del líder». Ese texto se dibuja en dos lugares: sobre el monito en la escena (`<p className="oficina-globo">` en `Escena3D.jsx`) y en la lista lateral de integrantes (`BotonLista`, `.oficina-fila-globo` en `OficinaAgente.jsx`).

### 3.1 Qué debe verse

Cada vez que una persona usa su agente, ya sea desde el chat del navegador (teclado o micrófono del navegador) o desde el StickS3, el monito de esa persona en la oficina muestra un globo sobre su cabeza, frente a su computadora. Los estados, en orden:

| Estado | Cuándo empieza | Texto del globo (ejemplo) | Cuándo termina |
| --- | --- | --- | --- |
| `escuchando` | El Stick empieza a grabar (botón presionado) o el micrófono del navegador se activa | «Escuchando…» | Al soltar el botón o terminar la grabación |
| `pensando` | Llega el mensaje al servidor (texto del chat o audio transcrito del Stick) | «Pensando…» | Cuando hay respuesta |
| `preparando` | Una tool `preparar_*` guarda una `ACCION_AGENTE` | «Preparando: crear actividad “X”. Espera confirmación» | Al confirmar, cancelar o vencer (15 min) |
| `ejecutado` | `confirmar_accion` ejecuta la acción | «Actividad creada», «Reunión agendada»… | Se muestra unos 6 s y vuelve a su rutina |
| `cancelado` / `error` | Se cancela, vence o falla | «Acción cancelada» / «No se pudo…» | Unos 4 s |

- Si la respuesta es una consulta sin acción (por ejemplo «¿Qué vence esta semana?»), el globo pasa de «Pensando…» a desaparecer, sin estado `preparando`.
- El monito camina a su computadora al empezar `escuchando` o `pensando`, si no estaba ahí.
- **Prioridad del globo** cuando coinciden varias cosas: evento en vivo (esta tabla) > reunión en curso > petición reciente > rutina normal.
- Se ve igual sin importar el origen. Opcional: un ícono pequeño en el globo que indique el origen (Stick o navegador).
- Los estados se muestran a **todos** los que tengan abierta la oficina de ese proyecto, no solo a quien usa el agente.
- **Privacidad:** el globo nunca muestra el texto de la pregunta, solo el tipo de acción y el nombre del objeto (actividad, reunión).

### 3.2 Velocidad: aviso instantáneo (menos de 1 s)

Se elige **eventos del servidor en tiempo real**, no consultas más frecuentes.

- **Emisión:** en cada punto del 3.1 el backend hace `NOTIFY` en un canal de PostgreSQL (por ejemplo `tmo_oficina`), con un JSON corto: `{proyecto, usuario, estado, tipo, objeto, origen, momento}`. Puntos a instrumentar:
  - **Chat del navegador** (`POST api/agente/chat/` → `ChatView` → `conversar()` en `Backend/agente/chat.py`): `pensando` al entrar a `conversar()` y fin de `pensando` al regresar la respuesta. El chat de la consola (`consola/chat/`) no emite eventos.
  - **Voz del Stick:** hoy el firmware graba todo el audio y **después** lo manda completo a `POST /api/dispositivo/voz/` (`IoT/micropython/tmo/voz.py` → `DispositivoVozView` en `Backend/agente/voz.py`), así que el servidor no se entera de que alguien empezó a hablar. Hace falta:
    - un endpoint nuevo y ligero, `POST /api/dispositivo/escuchando/` (autenticado como los demás `DispositivoView`, con la clave del Stick), que emite `escuchando`;
    - que el firmware lo llame al presionar el botón de grabar (en `IoT/micropython/tmo/interfaz.py` o `voz.py`), sin esperar la respuesta, para no retrasar la grabación;
    - que el firmware nuevo llegue a los Sticks por la actualización OTA que ya existe (`/api/dispositivo/firmware/`).
    - En el servidor: `escuchando` termina y empieza `pensando` cuando llega el audio a `DispositivoVozView`, y `pensando` termina al responder.
  - **Micrófono del navegador** (`Frontend/src/modulos/agente/Microfono.jsx`, que usa `SpeechRecognition` o `MediaRecorder` + `POST api/agente/voz/transcribir/`): un endpoint nuevo `POST api/agente/escuchando/` con `{activo: true|false}`, que el componente llama al empezar y al terminar de grabar.
  - **Acciones** (`Backend/agente/tools.py`): `preparando` cuando se crea la `AccionAgente` (`AccionAgente.objects.create(...)`, cerca de la línea 221); `ejecutado` en `confirmar_accion` al terminar bien; `error` cuando una tool lanza `FallaTool`; `cancelado` al cancelar. **El vencimiento (15 min, `AccionAgente.VIGENCIA_MINUTOS`) no se detecta en el momento** (solo se revisa al intentar confirmar), así que el frontend quita el globo `preparando` por su cuenta al pasar los 15 minutos.
  - El `NOTIFY` va después del commit (`transaction.on_commit`) y en un helper único, por ejemplo `agente/eventos_oficina.py`.
- **Proyecto del evento:** el de la acción si la tiene; si no, el proyecto de la conversación (`proyecto_de_voz` en `voz.py` o el proyecto activo del chat). Si no se puede saber, se envía a todos los proyectos de la persona.
- **Entrega al navegador:** Server-Sent Events (`EventSource`), en `GET api/agente/oficina/<id>/eventos/`. El servidor hace `LISTEN tmo_oficina`, filtra por proyecto y reenvía. Es el mismo mecanismo que ya usa `Backend/reuniones/management/commands/enviar_recordatorios.py`; reutiliza ese patrón.
- **Cuidado con gunicorn:** producción corre `gunicorn --workers 2 --threads 8` (`deploy/tmo-gunicorn.service`), es decir, 16 hilos en total. Cada `EventSource` abierto ocupa un hilo mientras dura, así que con pocas oficinas abiertas se acaba la capacidad de la API. Antes de implementar, proponer una de estas opciones y **esperar aprobación**:
  - (a) un proceso aparte y asíncrono solo para los eventos (por ejemplo un servicio `tmo-eventos` con uvicorn), detrás de Caddy en la ruta `/api/agente/oficina/*/eventos/`, con su unidad systemd en `deploy/` y su paso en `instalar.sh`;
  - (b) otra alternativa que no bloquee los hilos de gunicorn.
- **Autenticación:** `EventSource` no manda el header `Authorization`. Usar un token corto de un solo uso: `POST api/agente/oficina/<id>/eventos/token/` devuelve un token válido por 60 s, que va en la URL (`?t=…`), y el servidor valida que la persona pertenece al proyecto.
- **Frontend:** `OficinaAgente.jsx` abre el `EventSource` al mostrar un proyecto y lo cierra al cambiar de proyecto o salir. Los eventos alimentan el estado del monito en `motor.js`. La consulta de 10 s se queda como respaldo (para presencia, reuniones y vencidas) y, si la conexión de eventos se cae, se reconecta sola. Mientras está desconectada, la consulta baja a cada 3 s.
- **En el servidor de desarrollo** (`manage.py runserver`) debe funcionar igual, para probar sin desplegar.
- **Pruebas:** que cada punto del 3.1 emita su evento (con `NOTIFY` simulado) y que un usuario ajeno al proyecto no pueda suscribirse.

## 4. Oficina virtual: modo noche según el tema de la web

**Dónde:** `Frontend/src/modulos/oficina/Escena3D.jsx` (luces, cielo y fondo de la escena), `Muebles.jsx`, `Personaje.jsx`, `oficina.css`; tema de la web en `Frontend/src/tema/tema.js` y `Frontend/src/tema/TemaProvider.jsx`.

**Cómo funciona hoy:** la web ya tiene tema claro, oscuro y «sistema», que se elige en Mi perfil y se aplica como `data-tema="oscuro"` en `<html>` (variables de `:root[data-tema="oscuro"]` en `global.css`). La oficina 3D ignora el tema: siempre se ve de día, con fondo y luces claras, aunque el resto de la página esté en oscuro.

**Resultado esperado:**
- La escena sigue el tema **efectivo** de la web: con «oscuro», o con «sistema» cuando el sistema está en oscuro, la oficina se ve de **noche**; con «claro», de día. Usa `const { tema } = useTema()` (de `Frontend/src/tema/contexto.js`); `tema` ya es el tema efectivo, `'claro'` u `'oscuro'`, con «sistema» resuelto. No leas el DOM.
- **Valores de día actuales** (en `Escena3D.jsx`, consérvalos para el día): `<color attach="background" args={['#F4F5FA']} />`, `<ambientLight intensity={1.05} />`, `<hemisphereLight args={['#FFFFFF', '#B8BCCB', 0.6]} />` y `<directionalLight … intensity={2.1} castShadow>`. Pásalos a un objeto `ILUMINACION = { claro: {...}, oscuro: {...} }` y elige según `tema`.
- Noche: fondo y cielo azul muy oscuro (por ejemplo `#0E1224`), luz ambiental baja y fría, lámparas de techo y de escritorio encendidas (luces puntuales cálidas con un brillo suave), pantallas de las computadoras encendidas, ventanas oscuras y sombras más marcadas. Los monitos, los globos (`.oficina-globo`) y las etiquetas HTML sobre la escena deben seguir leyéndose bien: sus colores salen de variables del tema en `oficina.css`.
- **Cómo comprobar:** en Mi perfil cambia el tema a «Oscuro», «Claro» y «Sistema» (alternando el modo del sistema operativo) con la oficina abierta en otra pestaña o en la misma; la escena debe cambiar sin recargar.
- Al cambiar el tema con la oficina abierta, la escena cambia con una transición corta (unos 600 ms), sin recargar la escena.
- La ficha del agente (`FichaAgente.jsx`) y los controles alrededor de la escena usan las variables del tema, para que también se vean bien en oscuro.
- Respeta `prefers-reduced-motion`: sin transición si está activo.
- Nota: las reglas generales de este documento dicen «tema claro únicamente» para el rediseño de pantallas; este punto es una excepción pedida para la oficina, y aprovecha el tema oscuro que ya existe.

## 5. Nuevo módulo «Archivos»

### 5.0 Situación actual

- Cada actividad tiene **entregables** (modelo `Entregable` en `Backend/actividades/models.py`, tabla `ENTREGABLE`): `nombre`, `url`, `tipo` (`archivo` o `enlace`), `fecha_registro`, `actividad` y `usuario` (quien lo subió). Se suben en la sección «Tu trabajo» del detalle de la actividad (`DetalleActividad.jsx`) y se crean y borran con las vistas de `Backend/actividades/views.py`.
- No existe una pantalla que junte los entregables de todo el proyecto: para ver un archivo hay que abrir cada actividad.

### 5.1 Qué debe hacer

Un módulo nuevo, «Archivos», que muestra **todos los entregables de las actividades del proyecto activo**, separados en archivos y enlaces. Solo entregables de actividades; no incluye archivos del proyecto, evidencias de incidentes ni adjuntos de reportes o minutas.

### 5.2 Menú y ruta

- En `Frontend/src/layout/menu.js`, agregar `{ ruta: 'archivos', etiqueta: 'Archivos', icono: <ícono de carpeta o clip>, roles: ['lider', 'miembro'], seccion: 'Documentos' }`, después de «Minutas». Los íconos del menú se resuelven por nombre en el objeto `ICONOS` de `Frontend/src/layout/Icono.jsx` (`folder` ya es Proyectos): agrega una clave nueva, por ejemplo `clip: Paperclip` (lucide), y úsala en el menú.
- En `Frontend/src/App.jsx`, agregar la página a `PAGINAS`.
- Componente nuevo: `Frontend/src/modulos/archivos/ArchivosPage.jsx`, con su hoja de estilos en `Frontend/src/estilos/modulos/` si hace falta.

### 5.3 Pantalla

- **Encabezado** (`Encabezado`): título «Archivos», subtítulo «Entregables de las actividades de <proyecto>».
- **Barra de filtros** (`BarraFiltros`):
  - Izquierda: `Interruptor` con «Archivos (N)» y «Enlaces (N)». Los contadores aparecen solo aquí. Después, `Selector className="chico"` para filtrar por persona (quién lo subió) y por actividad.
  - Derecha: `Busqueda` por nombre de archivo o enlace, o por nombre de la actividad.
- **Tabla** dentro de una `card`, ordenada por fecha, la más reciente primero:
  - **Archivos:** ícono según el tipo (PDF, imagen, Word, Excel, comprimido u otro, con `IconoArchivo` de `Frontend/src/componentes/VistaPrevia.jsx`; ahí también están `tipoArchivo()` y `tieneVistaPrevia()`), nombre, actividad (enlace que abre el detalle de la actividad: `/actividades?actividad=<id>`), quién lo subió (`Avatar` y nombre), fecha y una acción «Descargar». Clic en el nombre: vista previa si `tieneVistaPrevia(archivo)` es verdadero (imagen, PDF o Word; reutiliza el visor de `VistaPrevia.jsx` como lo hace `DetalleActividad.jsx`); si no, descarga. El archivo se descarga desde `entregable.url`.
  - **Enlaces:** ícono de enlace, nombre, dominio (por ejemplo `drive.google.com`), actividad, quién lo subió, fecha y una acción «Abrir», que abre en otra pestaña con `rel="noopener noreferrer"`.
- **Estados:** carga con `Esqueleto`; vacío con `EstadoContenido` («Aún no hay archivos en las actividades de este proyecto» o «… enlaces …»); sin resultados de búsqueda o filtro, con su propio mensaje.
- **Permisos:** líder y miembros ven **todos** los entregables del proyecto. Desde aquí **solo** se ve, descarga y abre; no se borra ni se sube (eso se hace en la actividad).
- Las actividades archivadas o terminadas también cuentan.

### 5.4 Backend

- Endpoint nuevo de solo lectura: `GET api/entregables/?proyecto=<id>` (`ReadOnlyModelViewSet` con `FiltroProyectoMixin` de `comun/api.py`, `campo_proyecto = 'actividad__proyecto'`), registrado en `Backend/config/urls.py`. Filtros opcionales: `tipo` (`archivo`/`enlace`), `usuario`, `actividad` y `buscar`.
- Cada entregable devuelve: `id`, `nombre`, `url`, `tipo`, `fecha_registro`, `actividad` (`id` y `titulo`), `usuario` (`id`, nombre y foto) y, si es fácil obtenerlo, el tamaño del archivo.
- Visible para cualquier integrante del proyecto (líder o miembro); 403 si no pertenece.
- Usar `select_related('actividad', 'usuario')` para no hacer una consulta por fila.
- **Pruebas** en `comun/tests.py` (base `ApiTestCase`): un miembro ve los entregables de su proyecto y no los de otro; el filtro por tipo funciona; sin `?proyecto=` responde como los demás listados.
- Frontend: constante de la ruta en `Frontend/src/modulos/api/` (archivo nuevo `archivos.js` o el de actividades), reexportada en `index.js`, y consulta con TanStack Query.

## 6. Conocimiento: reportes simples de 7, 15 y 30 días

### Cómo está hoy (ya implementado, commit `55e0a8b`)

- **Pantalla principal** `/consola/conocimiento` (`Frontend/src/consola/ConocimientoConsola.jsx`): encabezado con selector de periodo y botón «Analizar», tarjeta «Último análisis» (KPI, conclusiones y botón para ver el detalle) y tabla de análisis anteriores.
- **Detalle** `/consola/conocimiento/:id` (`Frontend/src/consola/conocimiento/DetalleConocimiento.jsx`), en dos columnas:
  - Izquierda (`.conocimiento-lateral`): «Análisis seleccionado», «Descargas» (PDF con `window.print()`, CSV y archivos de datos), «Recientes» y «Nuevo análisis» (periodo, detalle del árbol, número de temas y % para prueba).
  - Derecha (`.conocimiento-visor`): hojas tipo PDF (`DocumentoConocimiento.jsx`) con conclusiones, «¿Qué preguntas terminan en la IA?» (`TarjetaIA`), «¿De qué pregunta la gente?» (`TarjetaTemas`), «Datos usados» y «Calificación».
- **Backend:** `GET analitica/resumen/?extraccion=<id>`, `GET analitica/extracciones/<id>/csv/` y `servicio.confiabilidad_de()`.
- Utilidades compartidas en `Frontend/src/consola/conocimiento/comun.js` (`PERIODOS`, `inicioDe`, etc.).

Se conservan las dos pantallas, la ruta del detalle, las descargas, la impresión a PDF y «Recientes». Lo que cambia es **qué se le pide al usuario** y **qué muestra el reporte**.

### 6.0 Por qué se cambia

- Hoy el usuario elige un periodo (`PERIODOS` en `Frontend/src/consola/conocimiento/comun.js`: 30 días, 90 días o «este año») y ajusta parámetros técnicos que no entiende: detalle del árbol (`max_depth`), número de temas (`n_clusters`) y % para prueba (`porcentaje_prueba`).
- El reporte se centra en los dos modelos (árbol de decisión y k-means), con lenguaje y métricas técnicas.
- Objetivo: que cualquier persona elija un periodo, pulse un botón y entienda el reporte con gráficas claras. Los modelos siguen corriendo por dentro, porque el proyecto escolar exige la extracción de conocimiento con modelos, pero sus detalles van a un anexo al final.

### 6.1 Lo que hace el usuario

- Un solo control: periodo de **7, 15 o 30 días**, que reemplaza al `Selector` de periodo actual del encabezado de `ConocimientoConsola.jsx` y al de la tarjeta «Nuevo análisis» de `DetalleConocimiento.jsx` (`Interruptor` de `BarraFiltros.jsx` con tres opciones, «7 días · 15 días · 30 días»; por defecto 7). Se eliminan «90 días» y «este año».
- Un solo botón: «Generar reporte». El periodo siempre termina **hoy** y empieza 7, 15 o 30 días atrás, contando hoy.
- **Se eliminan los ajustes** de la interfaz (detalle del árbol, número de temas y % para prueba), tanto en la pantalla principal como en la columna izquierda del detalle. La tarjeta «Nuevo análisis» del detalle queda solo con el periodo y el botón.
- Cada reporte generado se guarda y aparece en «Análisis anteriores» y en «Recientes», con su periodo visible («7 días · 20–26 nov 2026»).
- Los reportes ya guardados con otros periodos (30 o 90 días, este año) siguen viéndose en el historial tal como están.

### 6.2 Parámetros automáticos (backend)

En `Backend/analitica/servicio.py`, `analizar()` deja de recibir `max_depth`, `n_clusters` y `porcentaje_prueba` desde la interfaz y los elige solo:
- **% para prueba:** fijo en 30 %.
- **Árbol (`max_depth`):** probar 2 a 6 con validación cruzada (por ejemplo, 5 particiones; o menos si hay pocos datos) y quedarse con el de mejor exactitud balanceada; en empate, el más pequeño.
- **Temas (`n_clusters`):** probar k de 2 a 8 (sin pasar de registros/5) y quedarse con el de mejor **coeficiente de silueta**.
- Guardar los valores elegidos en `parametros` del `ModeloAnalisis`, como hoy, para que el anexo los muestre.
- `AnalizarSerializer` acepta solo `dias` ∈ {7, 15, 30} y responde 400 con un mensaje claro con otro valor. Calcula `periodo_inicio` y `periodo_fin` en el servidor, con la fecha local (`timezone.localdate()`).
- **Pocos datos:** si el periodo tiene menos de `MINIMO_REGISTROS` (20) preguntas útiles, el reporte **sí se genera** con las gráficas descriptivas (6.3) y sin modelos. Las conclusiones lo dicen («Hubo pocas preguntas para encontrar patrones; el reporte muestra solo los conteos») y el anexo explica que no se entrenaron. Hoy `extraer()` lanza un error en ese caso (`servicio.py`, `if len(filas) < MINIMO_REGISTROS`, «… Amplía el periodo.»): cambiarlo para que el reporte salga sin modelos.

### 6.3 Contenido del reporte (la hoja tipo PDF)

Orden de las secciones dentro de la hoja (`Frontend/src/consola/conocimiento/DocumentoConocimiento.jsx`). Cada gráfica lleva un **título que dice la conclusión**, no solo el nombre de la métrica (por ejemplo «El martes fue el día con más preguntas», no «Preguntas por día»), y debajo una línea con el dato clave en texto.

1. **Encabezado:** «Reporte de conocimiento · Últimos N días», rango de fechas, fecha de generación.
2. **Resumen en cifras** (fila de 4 KPI con `Indicador`), cada uno con su cambio contra el periodo anterior del mismo largo (por ejemplo, 7 días contra los 7 anteriores), con flecha y % («▲ 18 % vs. los 7 días anteriores»):
   - Preguntas recibidas.
   - % resueltas sin IA.
   - % sin respuesta (vías `fuera`, `sin_ia` e `inactivo`).
   - Personas que usaron el agente (usuarios distintos).
3. **Conclusiones:** 3 a 5 frases en lenguaje simple, como hoy, más las nuevas que salen de las gráficas (día pico, canal más usado, tema principal, tendencia contra el periodo anterior).
4. **Preguntas por día** (gráfica de **área o línea**): eje X con un punto por día del periodo, eje Y con el número de preguntas, y una línea punteada con el promedio diario del periodo anterior como referencia. Se marca el día con más preguntas, con su valor como etiqueta. Los días sin preguntas cuentan como 0, no se saltan.
5. **Cómo se resolvieron** (**barra horizontal 100 % apilada**, una sola barra, con leyenda debajo y el % en cada tramo si cabe). La gráfica agrupa las vías de `ViaPregunta` (`Backend/agente/models.py`) en 5 grupos:
   - **Sin IA, respuesta guardada:** `banco`, `fija`, `aprendida`.
   - **Sin IA, consulta o atajo:** `atajo`, `herramienta`, `accion`, `pregunta`.
   - **Con IA:** `ia`.
   - **No entendida:** `fuera`.
   - **IA no disponible:** `sin_ia`, `inactivo`.

   Colores: grupos sin IA en verdes o azules, «Con IA» en lila (`--a`), «No entendida» en ámbar y «IA no disponible» en gris. **No** usar `--bad` (rojo): no es vencido ni peligro.
6. **Canales** (**barras horizontales**): Chat web, Voz del Stick y Consola (`CanalPregunta`), con número y % al final de cada barra, ordenadas de mayor a menor.
7. **Horas pico** (**mapa de calor**): filas = día de la semana (lunes a domingo); columnas = horas, de 7:00 a 22:00 (las horas fuera de ese rango se suman a la primera o la última columna, o se omiten si no hay datos). Escala de un solo color (de `--p-soft` a `--p`), con leyenda de la escala; el valor de cada celda aparece al pasar el mouse y en el texto alternativo. En 7 días cada fila es un día real; en 15 y 30 días se suman los días de la semana iguales.
8. **Temas más preguntados** (**barras horizontales**, máximo 6): sale del modelo de temas (k-means). Cada tema lleva un nombre corto legible (las 2–3 palabras más representativas del grupo, como hoy en `TarjetaTemas`), el número de preguntas y un ejemplo de pregunta debajo, en gris. Sin modelo (pocos datos), se usa un ranking simple por palabras clave y se indica así.
9. **Preguntas sin respuesta** (tabla, máximo 10): las vías `fuera` (no entendida) agrupadas por mensaje normalizado (sin acentos ni signos), con cuántas veces se preguntó y la fecha más reciente. Cada fila tiene un botón «Enseñar» que lleva al banco de respuestas de la consola, `/consola/banco?pregunta=<texto>`. `BancoConsola.jsx` hoy no lee parámetros de la URL: agrégale que, si llega `?pregunta=`, abra el formulario de respuesta nueva con esa pregunta ya escrita. El botón no sale en el PDF impreso.
10. **Anexo técnico** (en una hoja nueva, título «Anexo técnico: modelos usados»):
    - **Árbol de decisión** (¿qué preguntas terminan en la IA?): qué predice, variables usadas, parámetros elegidos (`max_depth` y por qué), % de prueba, exactitud, precisión, recall, matriz de confusión (`MatrizConfusion` de `graficas.jsx`) y las variables que más influyen (`BarrasH`).
    - **K-means** (temas): k elegido, coeficiente de silueta de cada k probado (gráfica de línea pequeña, con el elegido marcado) y tamaño de cada grupo.
    - **Datos:** número de registros, cuántos se descartaron y por qué, y cómo se prepararon (lo que hoy está en «Datos usados»).
    - Si no se entrenaron por pocos datos, el anexo lo dice en una línea.

Las secciones 4 a 9 deben verse bien también en el PDF impreso (`window.print()` con los estilos `@media print` de `conocimiento.css`): sin tooltips necesarios para entenderlas, con los valores clave escritos.

### 6.4 Pantalla principal

La tarjeta «Último análisis» de `ConocimientoConsola.jsx` muestra los 4 KPI de 6.3 con su cambio contra el periodo anterior, las conclusiones y, en pequeño, la gráfica de **preguntas por día** como vista rápida. Botón «Ver reporte completo» (antes «Ver detalle»). La tabla de anteriores agrega la columna «Periodo» («7 días», «15 días», «30 días»).

### 6.5 Datos que debe devolver el backend

Agregar al resumen de una extracción (`servicio.resumen(extraccion)` y `ResumenSerializer`) un bloque `reporte` calculado desde `PreguntaAgente` del periodo (y del periodo anterior para las comparaciones), **sin** IA ni Ollama:
- `dias` (7, 15 o 30), `periodo_inicio`, `periodo_fin`.
- `cifras`: `preguntas`, `sin_ia_pct`, `sin_respuesta_pct`, `usuarios`, y los mismos valores del periodo anterior.
- `por_dia`: `[{fecha, preguntas}]`, con todos los días del periodo (0 si no hubo), y `promedio_anterior`.
- `resolucion`: `[{grupo, etiqueta, preguntas, pct}]` con los 5 grupos de 6.3.
- `canales`: `[{canal, etiqueta, preguntas, pct}]`.
- `horas`: matriz `[{dia_semana: 0-6, hora: 0-23, preguntas}]`.
- `temas`: `[{nombre, preguntas, ejemplo}]` (del modelo o del ranking por palabras).
- `sin_respuesta`: `[{mensaje, veces, ultima}]`, máximo 10.
- Las fechas y horas, en la zona horaria local del servidor (`TIME_ZONE` de settings).
- Guardar el bloque calculado en la extracción (por ejemplo en `estructura` o en un campo JSON nuevo con su migración), para que un reporte viejo no cambie si después llegan preguntas nuevas. Si hace falta migración, confirmar antes que no choca con las de `dev`.
- **Pruebas** (`comun/tests.py`): `dias` inválido da 400; con menos de 20 preguntas se genera el reporte sin modelos; `por_dia` incluye los días en 0; los grupos de resolución suman 100 %; el periodo anterior se calcula bien.

### 6.6 Gráficas: cómo construirlas

- Reutilizar `Frontend/src/componentes/graficas.jsx` (`BarrasH`, `Columnas`, `Dona`, `MatrizConfusion`). Para lo que no existe (línea o área por día, barra 100 % apilada, mapa de calor), crear componentes nuevos en ese mismo archivo, en SVG o CSS propio y con el mismo estilo. **No** agregar una librería de gráficas sin aprobación.
- Todas: colores del tema (variables de `global.css`, que también funcionan en oscuro), etiquetas con `--t-xs` o `--t-sm`, sin cuadrícula pesada (líneas guía tenues con `--ln`), números con `toLocaleString('es-MX')`, `role="img"` y `aria-label` con la conclusión, tooltip al pasar el mouse con el valor exacto y estado vacío claro («Sin preguntas en este periodo»).
- Responsivas: llenan el ancho de la hoja (o de la tarjeta en la pantalla principal) sin desbordar.

### 6.7 Limpieza

- Quitar `PERIODOS` viejos y el estado `ajustes` de `ConocimientoConsola.jsx` y `DetalleConocimiento.jsx`.
- Quitar del frontend los campos `max_depth`, `n_clusters` y `porcentaje_prueba`.
- Actualizar la constante y el comentario de `ANALITICA_ANALIZAR` en `Frontend/src/modulos/api/analitica.js` (ahora recibe `{dias}`) y el esquema de Swagger.

## 7. Detalle de actividad: nombre dentro de la tarjeta y columna izquierda en mitades iguales

**Dónde:** `Frontend/src/modulos/actividades/DetalleActividad.jsx` (componentes `DetalleActividad`, `Marco` y `Entrega`) y `actividades.css` (reglas `.panel-actividad-cab`, `.actividad-cuerpo`, `.actividad-principal`, `.actividad-resumen`, `.detalle-actividad-cab` y `.entrega`).

**Cómo se ve hoy** (después de las correcciones del commit `55e0a8b`):
- Arriba de todo, fuera de cualquier tarjeta, `Marco` pinta «← Volver a actividades» y debajo el nombre de la actividad (`<h2 className="titulo">`, por ejemplo «prueba 3», en azul y `--t-lg`).
- Debajo hay dos columnas (`.actividad-cuerpo`, grid):
  - **Izquierda** (`.actividad-principal`, columna flex), con dos tarjetas una sobre otra:
    1. **Tarjeta de datos** (`section.actividad-resumen`): primera fila `.detalle-actividad-cab`, con las etiquetas (prioridad, estado y «Vencida») a la izquierda y el área (punto de color + nombre, `.area-etiqueta`) a la derecha. Luego la descripción, si hay; la cuadrícula de 6 datos (`dl.datos-actividad`: Responsable, Creada por, Vistas, Inicio, Fecha límite, Terminada); y la fila de estado con «Editar» y «Eliminar».
    2. **Tarjeta «Tu trabajo»** (`section.entrega`, componente `Entrega`): archivos y enlaces, la zona para agregar y el botón «Marcar como terminada».
  - **Derecha:** tarjeta «Comentarios» (`.actividad-comentarios`), que ya se estira a todo el alto disponible.
- Problema: cada tarjeta de la izquierda mide lo que ocupa su contenido. La columna izquierda no termina a la misma altura que la de comentarios (queda más corta o más larga), y las dos tarjetas tienen alturas distintas entre sí.

**Resultado esperado:**

1. **Nombre dentro de la tarjeta de datos:**
   - Quitar el `<h2 className="titulo">` de `Marco`. Arriba, fuera de las tarjetas, queda solo «← Volver a actividades». Conserva el `aria-label={titulo}` de la `section.panel-actividad`.
   - En la tarjeta de datos, la primera fila (`.detalle-actividad-cab`) pasa a tener el **nombre de la actividad** a la izquierda (`<h2>`, `--t-lg`, peso 700, color `--p`, con salto de línea si es largo: `overflow-wrap: anywhere`) y el **área** a la derecha, en la esquina superior derecha, como ya está.
   - Las etiquetas (prioridad, estado y «Vencida») bajan a una segunda fila, justo debajo del nombre, con unos 8px de separación.
   - Pasa `titulo` (o la actividad) a lo que haga falta; el nombre ya está disponible como `a.titulo` dentro de `DetalleActividad`.
   - Orden final de la tarjeta: nombre + área → etiquetas → descripción → cuadrícula de datos → fila de estado y acciones.

2. **Columna izquierda a la misma altura que los comentarios:**
   - `.actividad-principal` ocupa todo el alto de su celda del grid (`align-self: stretch`; las filas del grid ya son `minmax(0, 1fr)`), igual que `.actividad-comentarios`. El borde superior de las dos columnas queda alineado, y también el inferior.
   - Dentro, las dos tarjetas se reparten el alto **en partes iguales**: cada una ocupa la mitad del alto de la columna, menos el `gap` (`var(--bento)`) entre ellas. Por ejemplo, `.actividad-principal { display: grid; grid-template-rows: 1fr 1fr; gap: var(--bento) }` o, con flex, `flex: 1 1 0; min-height: 0` en cada tarjeta.
   - Si el contenido de una tarjeta no cabe en su mitad, esa tarjeta hace scroll por dentro (`overflow: auto; scrollbar-width: thin`), sin estirar la columna ni empujar a la otra. Si sobra espacio, queda abajo, dentro de la tarjeta.
   - En «Tu trabajo», el botón «Marcar como terminada» y su nota quedan pegados al fondo de la tarjeta (`margin-top: auto` dentro de una columna flex), para que la mitad se vea ordenada aunque tenga pocos archivos.
   - Quita el `padding-right: 6px` y el `overflow: auto` de `.actividad-principal` si ya no hacen falta, porque el scroll pasa a cada tarjeta.

3. **Pantallas angostas:** en la media query existente de menos de 1200px, las columnas se apilan como hoy. Ahí **no** se aplican las mitades iguales: cada tarjeta mide lo que ocupa su contenido y la página hace scroll normal.

**Cómo comprobar:**
- En una pantalla de 1600×900, abre una actividad sin archivos ni comentarios: los bordes inferiores de «Tu trabajo» y de «Comentarios» quedan a la misma altura, y las dos tarjetas de la izquierda miden lo mismo.
- Abre una actividad con descripción larga y varios archivos: cada tarjeta de la izquierda hace scroll por dentro y la columna no crece.
- El nombre aparece solo dentro de la tarjeta, arriba a la izquierda, con el área a la derecha.
- Revisa también el tema oscuro.
