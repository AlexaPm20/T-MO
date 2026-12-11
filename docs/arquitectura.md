# Arquitectura y desarrollo de T'MO

Cómo está armado el código, dónde viven las reglas y cómo se prueba. Revisado el **2 de diciembre de 2026**
(versión **0.19.0**). La operación del servidor (despliegue, respaldos, descanso y vigilancia) está en
[`deploy/README.md`](../deploy/README.md); el flujo de integración y promoción, en
[`integracion-continua.md`](integracion-continua.md); el agente Tmo-T AI, en [agent-tools.md](agent-tools.md); y el
inventario de dependencias, en [stack.md](stack.md).

## Piezas

| Carpeta | Qué es |
| --- | --- |
| `Backend/` | Django 6.1 + Django REST Framework, autenticación JWT (`simplejwt`: access de 30 min, refresh de 1 día), sesión única y OpenAPI con `drf-spectacular` (`/api/docs/`). |
| `Frontend/` | React 19 + Vite 8, React Router, TanStack Query con caché persistente, tema claro/oscuro y documentos PDF/Word/Excel en el navegador. |
| `ServidorOficina/` | Director autoritativo de la oficina virtual: Node + jsdom ejecuta el mismo motor de React y publica snapshots por proyecto. |
| `Backend/convertidor/` | Imagen de **Gotenberg 8.40.0** con LibreOffice y las fuentes de T'MO; convierte los Word de reportes y minutas a PDF. |
| `Backend/docker-compose.yml` | PostgreSQL 17 (contenedor `gestion_equipos_db`) y el convertidor Gotenberg (`tmo_convertidor`), ambos solo en `127.0.0.1`. |
| `Backend/basedatos/sql/` | Funciones, triggers, vistas y procedimientos almacenados: las reglas de negocio. |
| `Database/` | Scripts SQL históricos de referencia (`00_database.sql` … `99_drop.sql`). **No reflejan la base actual** y no los ejecuta el arranque; la fuente de verdad es `Backend/basedatos/sql/` + migraciones. |
| `IoT/` | Firmware MicroPython del M5Stack StickS3 (que también hace de puente de la IA) y programa de laptop para pasar redes Wi-Fi ([IoT/README.md](../IoT/README.md)). |
| `deploy/` | Instalación, servicios systemd, Caddy, respaldos y operación del servidor. |
| `scripts/` | Utilidades de desarrollo: `generar_catalogo_docx.py` (catálogo del agente en Word) y recursos. |
| `.github/workflows/` | CI, Seguridad y Vigía. |

## Backend

Una aplicación de Django por dominio:

| App | Contenido |
| --- | --- |
| `usuarios` | Cuentas (`USUARIO`), registro con verificación de correo, login, sesión única, recuperación de contraseña, perfil, apariencia del monito, preferencia de correos y `admin_agente`. |
| `proyectos` | Proyectos, miembros con su rol (`PROYECTO_MIEMBRO`), invitaciones, equipos, funciones (áreas de trabajo), gastos con validación (`pendiente`/`aprobado`/`rechazado`/archivado) y archivos del proyecto. |
| `actividades` | Actividades, estados, entregables y entregas. |
| `documentos` | Plantillas, reportes y minutas; comentarios (`Comentario`) y registro de vistas (`Vista`), ligados a una actividad, reporte o minuta. Genera el Word de los documentos con campos (`hoja.py`) y convierte a PDF los Word con Gotenberg (`conversion.py`). |
| `incidentes` | Incidentes, su estado y evidencia obligatoria en la web (adjuntable después, con recordatorio diario). |
| `reuniones` | Reuniones, participantes, aprobación, terminación, evento de Google Calendar con link de Meet (`google.py`) y recordatorios (`recordatorios.py`). |
| `notificaciones` | Notificaciones in-app, por correo y para el dispositivo; tipos, enlace y proyecto. |
| `analitica` | Extracciones, conjuntos de datos y modelos de conocimiento; reportes de 7, 15 o 30 días de la consola. |
| `agente` | Tmo-T AI: tools, chat, conversaciones, guías, aprendizaje, puente de la IA, StickS3, voz, oficina virtual y consola ([agent-tools.md](agent-tools.md), [`Backend/agente/endpoints.md`](../Backend/agente/endpoints.md)). |
| `basedatos` | SQL de negocio, modelos de solo lectura sobre las vistas, procedimientos y traducción de errores. |
| `comun` | Permisos por proyecto, mixins, manejador de errores, autenticación con sesión única, subida/miniaturas de archivos y correo. |

Las rutas están en `config/urls.py` bajo `/api/` (router de DRF más `bootstrap/`, `auth/`, `agente/`,
`dispositivo/`, `archivos/`, `analitica/`, `schema/` y `docs/`). Los modelos usan `db_table` y `db_column`
explícitos con los nombres de los scripts SQL (tablas en mayúsculas como `"USUARIO"`, columnas en camelCase como
`"nombrePila"`).

### Autenticación y sesión única

- Login con JWT (`simplejwt`): access de 30 minutos y refresh de 1 día. El refresh valida el claim `sv` de la
  sesión; un token viejo deja de servir.
- Solo hay **una sesión activa por cuenta**. Un segundo login responde 409 y ofrece liberar la sesión anterior con un
  código enviado por correo (válido 10 minutos) desde `POST /api/auth/sesion/codigo/` y
  `POST /api/auth/sesion/liberar/`.
- `comun/autenticacion.py` (`JWTConActividad`) rechaza tokens de sesiones reemplazadas y actualiza
  `USUARIO.ultimaActividad`; el frontend muestra el aviso de sesión reemplazada.
- Contraseñas con `BCryptSHA256PasswordHasher` y fallback PBKDF2. Recuperación con `default_token_generator`;
  verificación de correo e invitaciones con enlaces firmados.

### Reglas de negocio en PostgreSQL

Las reglas no viven solo en Django: `Backend/basedatos/sql/*.sql` define funciones (`fn_*`), triggers (`trg_*`),
vistas (`vw_*`) y procedimientos (`sp_*`). Las migraciones de `basedatos/migrations/` los aplican: las primeras
(`0001`–`0004`) usan `sql_migracion.ejecutar_archivo()`; las posteriores usan `RunSQL` directo y algunas reversiones
son `RunSQL.noop`. Para cambiar una regla se agrega un archivo SQL nuevo con su migración, no se edita uno ya aplicado.
`0009_areas_por_proyecto.sql` se aplica desde `proyectos/migrations/0005_areas_por_proyecto.py`.

- **Permisos en triggers.** Quién puede crear actividades, agregar entregables, invitar, salir de un proyecto o
  dejarlo sin líder lo deciden triggers como los de `0008_roles_por_proyecto.sql`
  (`fn_es_lider_proyecto`, `trg_proyecto_miembro_ultimo_lider`, `trg_invitacion_validar`…). Antes de cambiar un
  permiso en Python, revisa el SQL.
- **Procedimientos.** Python los llama con `basedatos/procedimientos.py`
  (`cambiar_estado_actividad`, `entregar_actividad`, `reasignar_actividad`, `aprobar_reunion`,
  `resolver_peticion`, `cambiar_estado_incidente`, `responder_invitacion`, `registrar_vista`,
  `marcar_notificaciones_leidas`, `generar_alertas_vencimiento`…).
- **Vistas.** `basedatos/models.py` las mapea como modelos de solo lectura (`VistaActividad`,
  `VistaDashboardProyecto`, `VistaCargaTrabajo`, `VistaCalendario`, `VistaPresupuestoProyecto`,
  `VistaDatasetActividad`…).
- **Errores.** Los triggers lanzan `RAISE EXCEPTION` con `check_violation` (regla de negocio),
  `insufficient_privilege` (permiso) o `no_data_found` (no existe). `basedatos/excepciones.py` los convierte en
  `ReglaNegocioError`, `PermisoDenegadoError` y `NoEncontradoError`, y `comun.api.manejar_errores` (el
  `EXCEPTION_HANDLER` de DRF) responde 400, 403 o 404 con el mensaje de la base. Las restricciones con nombre
  (`ck_*`, `uq_*`, llaves únicas) tienen su mensaje en `MENSAJES_RESTRICCION`.
- **Recordatorios.** `0016_recordatorios_notify.sql` hace `NOTIFY tmo_recordatorios` cuando una reunión se crea, se
  borra, se reprograma, se aprueba o se rechaza (ver [Recordatorios](#recordatorios-de-reuniones)). La oficina usa el
  canal `tmo_oficina`.

### Roles y permisos

No hay un rol global de proyecto: en cada proyecto una cuenta es `lider` o `miembro` (`PROYECTO_MIEMBRO`). Quien crea
un proyecto queda como su líder; los demás entran por invitación. En `comun/api.py`:

- `FiltroProyectoMixin`: limita los registros a los proyectos visibles del usuario y, en las listas, exige
  `?proyecto=<id>` (`campo_proyecto` dice cómo llegar del registro a su proyecto).
- `LiderEscribe`: los miembros leen; solo un líder del proyecto del registro modifica.
  `EsLiderDelProyecto` y `EsLider` para las vistas que son solo de líderes.
- `BorradoRestringidoMixin`: borra con `SET CONSTRAINTS ALL IMMEDIATE` para que una llave foránea que lo impide
  responda 409 al momento.
- `proyecto_param`, `proyectos_visibles`, `proyectos_liderados`, `exigir_lider`.

Hay permisos globales aparte: `Usuario.admin_agente` abre la consola (`/consola`), y `es_lider` (lidera al menos un
proyecto) habilita catálogos generales.

### Archivos, miniaturas y adjuntos

- **Subida:** `POST /api/archivos/` (`comun/archivos.py`, multipart `archivo` y `carpeta`: `evidencias`, `entregables`,
  `perfiles`, `proyectos` o `documentos`, este solo `.docx` validado) devuelve `{url, nombre}`; tope de 10 MB. Con
  `CLOUDINARY_URL` sube a Cloudinary (carpeta `gestion-equipos/<carpeta>`); vacía, guarda en `Backend/media/` y la URL
  sale de `BACKEND_URL`. En el servidor está vacía: los archivos quedan en `Backend/media`, que entra en el respaldo
  diario.
- **Miniaturas:** `GET /api/archivos/miniatura/?url=…` genera y cachea WebP de imágenes o de la primera página de un
  PDF, solo desde `media/` o Cloudinary.
- **Descargas:** los adjuntos de proyecto se validan y descargan con `proyectos/descargas.py`; el frontend cachea
  vistas previas en Cache Storage (`utilidades/cacheArchivos.js`) y bloquea escrituras sin conexión.
- **Archivos del proyecto:** el módulo `Frontend/src/modulos/archivos/` reúne los entregables del proyecto activo con
  filtros, búsqueda, vista previa y descarga (`GET /api/entregables/?proyecto=<id>`).

### Correo, notificaciones y avisos programados

- **Correo:** `comun/correo.py` usa el SMTP configurado (Gmail con contraseña de aplicación de la cuenta de avisos);
  en desarrollo imprime en consola. Todos los correos salen en HTML + texto con el diseño de T'MO, firmados por
  «Tmo-T AI» y con asuntos terminados en «· T'MO»: verificación, recuperación, invitaciones, recordatorios de reunión,
  avisos e incidentes.
- **Notificaciones:** `NOTIFICACION` distingue tipos (`asignacion`, `vencimiento`, `reunion`, `cambio_estado`,
  `incidente`, `invitacion`, `aviso`, `comentario`, `proyecto`, `gasto`) y canales (`app`, `correo`, `dispositivo`),
  con `correoEnviado`, `enlace` y `proyecto`. El correo se envía si la persona no desactivó `recibir_correos`; los
  avisos de la app siempre llegan.
- **Timers:** `tmo-notificaciones.timer` cada minuto (`enviar_notificaciones`), `tmo-avisos.timer` a las 12:30
  (`generar_avisos`) y `tmo-evidencias.timer` a las 12:30 (`recordar_evidencias`). Los recordatorios de reunión son un
  servicio persistente, no un timer.

### Documentos Word y PDF

Los reportes y minutas creados desde una plantilla Word se convierten a PDF con **Gotenberg** y su
LibreOffice (contenedor `tmo_convertidor` en `127.0.0.1:3010`, tope de 1 GB de RAM) desde
`documentos/conversion.py`; las fuentes del contenedor (Carlito, Caladea, Liberation y Plus Jakarta
Sans) hacen que el PDF mida igual que el Word. El PDF se guarda en `Backend/privado/pdf/` por
versión del Word (`<tipo>-<id>-<huella>.pdf`) y no en `media/`, que Caddy sirve sin sesión. Los
documentos sin Word no pasan por el convertidor: su PDF se arma en el navegador con pdfmake. El Word
de los documentos con campos se genera con `python-docx` (`documentos/hoja.py`) y se descarga directo
desde `/docx/`; la vista rápida usa `pdfjs-dist` y solo carga SuperDoc al editar.

### Recordatorios de reuniones

`manage.py enviar_recordatorios` es un proceso persistente (servicio `tmo-recordatorios`, sin timer): manda los
avisos de 1 día, 1 hora y 15 minutos antes (notificación in-app y, a los 15 minutos, correo con el link de Meet).
Calcula el próximo aviso y duerme hasta esa hora; escucha el canal `tmo_recordatorios` (LISTEN/NOTIFY) y recalcula
cuando un trigger avisa de un cambio. Duerme como mucho `--tope` (15 min) por si se pierde un NOTIFY, revalida cada
aviso antes de mandarlo (`RECORDATORIO_REUNION` evita duplicados) y, si la base se cae, reintenta con espera creciente.
`--una-vez` hace una pasada y termina. Las reuniones se pueden dar por terminadas con
`POST /api/reuniones/<id>/terminar/` (solo líder, reunión aprobada que ya empezó).

### Google Calendar

Las reuniones virtuales crean su evento con link de Meet en el calendario de la cuenta de avisos
(`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID`). Si no hay credenciales o la
API falla, la reunión se guarda sin enlace y se puede pegar uno manual; el evento se crea al aprobarse o si nace
aprobada. `manage.py autorizar_google` hace la autorización una vez (redirect local `http://localhost:8765/`, scope
`calendar.events`) y guarda el refresh token en `Backend/.env`.

### Tmo-T AI

El chat del agente usa tools (una por intención), un banco de respuestas, guías y la IA local del servidor (Ollama,
`127.0.0.1:11434`) solo para elegir la tool y sus datos. Por defecto la IA pasa por el **ESP32 puente**, que entra por
la ruta `/puente-ia/` de Caddy con la cabecera `X-Puente-Clave` (`IA_PUENTE_CLAVE`); sin el puente, el chat atiende sin
IA lo conocido, las guías y los atajos. Opcionalmente, el chat web puede ir **directo a Ollama** (`IA_OLLAMA_URL`) o a
**OpenAI** (`IA_PROVEEDOR_WEB=openai` + `OPENAI_API_KEY`), ambas apagadas por defecto. En producción:
`IA_MODELO=qwen3:4b-instruct`, `IA_CONTEXTO=2048`, `IA_HILOS=3`, `IA_ESPERA_SEGUNDOS=40`; el Ollama del servidor lo
comparten otros servicios, así que modelo, contexto e hilos deben quedarse iguales o el modelo se recarga en cada
cambio. La voz del Stick usa Whisper (transcripción) y Piper (síntesis) en un entorno aparte (`Backend/.venv-voz`,
`requirements-voz.txt`); el dictado del navegador solo transcribe con Whisper. Detalle en [agent-tools.md](agent-tools.md).

### Oficina virtual y SSE

- **Frontend:** `Frontend/src/modulos/oficina/` (`OficinaAgente.jsx`, `motor.js`, `Escena3D.jsx`, `Muebles.jsx`,
  `Personaje.jsx`, `PersonalizarAgente.jsx`…). Es una pestaña de `AgentePage`; Three.js se carga solo al abrirla.
- **Datos:** la escena, los integrantes, las mascotas y los estados se consultan cada 10 s con ETag/304; la oficina es
  para todos los integrantes del proyecto. `EN_LINEA = 5 min`, `DURACION_REUNION = 1 h`,
  `VENTANA_PETICIONES = 10 min` y 18 puestos por proyecto (`agente/oficina.py`).
- **SSE:** PostgreSQL `LISTEN tmo_oficina`; el servicio `tmo-eventos` (`uvicorn agente.eventos_asgi:app` en
  `127.0.0.1:8012`) entrega eventos `escuchando`, `pensando`, `preparando`, `ejecutado`, `cancelado` y `error` con un
  token firmado de 60 s. En desarrollo hay un respaldo SSE de Django. No se envía el texto de la pregunta.
- **Director:** `OFICINA_DIRECTOR` (`navegador` por defecto), `OFICINA_CONTROL_URL` y `OFICINA_SIM_TOKEN`. En
  producción `instalar.sh` fuerza `OFICINA_DIRECTOR=servidor`; `ServidorOficina/src/control.mjs` arranca un proceso
  por proyecto en 8011 (control) y 8100+ (máximo 30, inactividad de 5 min), y `servidor.mjs` reutiliza el motor React
  dentro de jsdom con snapshots cada 250 ms.

### Analítica y Conocimiento

`analitica` es exclusivo de quien administra el agente (`EsAdminAgente`). Genera reportes de 7, 15 o 30 días con
extracciones, conjuntos y modelos de conocimiento a partir de las preguntas al agente: KPI, preguntas por día, vías,
canales, horas pico, temas, preguntas sin respuesta y anexo técnico. Se descargan en CSV y PDF; el PDF se arma en el
navegador. La pantalla vive en `Frontend/src/consola/conocimiento/`.

## Frontend

```text
Frontend/src/
├── auth/            Login, registro, recuperación, restablecimiento, verificación y SesionProvider
├── conexion/        cliente.js (api(): JWT, refresh, FormData), cache.js (IndexedDB), queryClient.js,
│                    consultas.js, precalentamiento.js y mantenimiento.js
├── componentes/     Modal y Panel, Flotante, Encabezado, Comentarios, confirmar(), aviso(), Esqueleto,
│                    EstadoContenido, Ticket, Toast, Selector, SelectorFecha, CampoEvidencia, CampoMoneda,
│                    EditorWord, EditorTiny, VistaPrevia, VistaPreviaHoja, graficas.jsx…
├── consola/         Consola del agente (/consola) y consola/conocimiento/
├── estilos/         global.css (tokens, tema claro/oscuro) y estilos/modulos/*.css
├── layout/          Layout, Sidebar, Cabecera, menu.js, ProyectoProvider, MenuPerfil, Precalentador,
│                    SoloRoles, transicionPagina.js y el proyecto activo
├── modulos/
│   ├── api/         Rutas del backend como constantes, un archivo por módulo
│   └── <modulo>/    Una carpeta por pantalla (actividades, calendario, dashboard, documentos, archivos,
│                    oficina, presupuesto, notificaciones, invitaciones…)
├── presentacion/    Portada y preparación de documentos
├── rutas/           Cargadores diferidos de las páginas
├── tema/            Tema claro, oscuro o del sistema
├── utilidades/      validacion.js, reglas.js, scroll.js, tablasMovil.js, formato.js, word.js, pdf.js,
│                    cacheArchivos.js, presencia.js…
├── App.jsx          Rutas
└── main.jsx         PersistQueryClientProvider, caché persistente, tema y estilos
```

- **Rutas de la API:** todas son constantes en `src/modulos/api/*.js`, cada una con un comentario que dice método,
  para qué sirve y en qué parte de la pantalla se usa. Se llaman con `api(ruta, { metodo, datos })` de
  `conexion/cliente.js` (con `FormData` no pone `Content-Type`). No se escriben rutas sueltas en las pantallas.
- **Consultas:** TanStack Query con llaves compuestas (`['documentos', tipo, proyectoId, mios]`,
  `['calendario', proyectoId, desde, hasta]`, `['notificaciones', 'lista', noLeidas, orden]`); después de cada mutación
  se invalidan las llaves afectadas. Las compartidas están en `conexion/consultas.js` (`useMiembros`, `useFunciones`,
  `useEquipos`). `conexion/queryClient.js` fija `staleTime` de 30 s y `gcTime` de 24 h.
- **Caché persistente:** `conexion/cache.js` guarda consultas exitosas en IndexedDB durante 24 h con lista blanca de
  recursos; excluye oficina/SSE y mutaciones. El `buster` usa la versión de `package.json`.
- **Precalentamiento y offline:** `layout/Precalentador.jsx` y `conexion/precalentamiento.js` adelantan el proyecto
  activo; `AvisoConexion` avisa sin red y el cliente bloquea escrituras. La oficina y las vistas previas se cachean
  aparte.
- **Modo mantenimiento:** un 503 con la cabecera `X-Mantenimiento` (de la API o del sondeo a `/latido`, cada 15 s con la
  pestaña visible) activa `conexion/mantenimiento.js`: `AvisoMantenimiento` bloquea la pantalla y, al aceptar, recarga.
- **Proyecto y rol activos:** `useProyectoActivo()` y `useRol()` de `layout/proyectoActivo.js`. `layout/menu.js` define
  los módulos, su sección y qué rol los ve: Dashboard y Usuarios y equipos solo para el líder; Presupuesto, Archivos y
  el resto para líder y miembro.
- **Formularios:** `useErrores(revisar)` e `invalido` de `utilidades/validacion.js`. Con una función `revisar` que
  regresa `{ campo: mensaje }`, cada campo se revisa al salir de él y, si tuvo error, en vivo hasta quedar bien; al
  enviar con errores el cursor va al primero. Las reglas comunes están en `utilidades/reglas.js`, y
  `componentes/ReglasContrasena.jsx` muestra los requisitos y los palomea mientras se escribe. Los botones no se
  deshabilitan sin decir qué falta.
- **Interruptor compartido:** las opciones excluyentes («Todas / Mis actividades», pestañas de la consola) usan
  `.interruptor` de `estilos/modulos/componentes.css` (variante `.interruptor-blanco` en encabezados).
- **Estilos y tema:** `estilos/global.css` tiene la paleta y la base (variables en `:root`; ningún otro archivo
  redefine los colores). El tema oscuro usa `:root[data-tema="oscuro"]` y `tema/TemaProvider.jsx`; se cambia desde el
  menú de la cuenta. Las hojas de `estilos/modulos/*.css` se importan en `main.jsx`; `consola/consola.css` y
  `modulos/oficina/oficina.css` se importan desde sus componentes. Los cortes principales para celular son **900 px**
  (el menú lateral pasa a cajón) y **560 px** (las tablas se vuelven tarjetas: `utilidades/tablasMovil.js` copia el
  encabezado de cada columna a `data-label`); algunos componentes tienen cortes propios. Las animaciones respetan
  `prefers-reduced-motion`; los efectos de scroll escriben variables CSS y atributos `data-` sin volver a renderizar.
- **Documentos:** los documentos sin Word generan su PDF en el navegador con `pdfmake` + `html-to-pdfmake`
  (hoja carta, márgenes de 2 cm, encabezado/pie y Plus Jakarta Sans incluida). Los documentos con Word usan el PDF que
  arma el servidor con **Gotenberg + LibreOffice** (`GET /api/reportes/<id>/pdf/` o `/minutas/<id>/pdf/`) y la caché
  privada `Backend/privado/pdf/`; la vista rápida usa `pdfjs-dist` con zoom de 50 a 300 % y SuperDoc solo se carga al
  editar. El Word de los documentos con campos lo genera el servidor con `python-docx` (`/docx/`). Las hojas de
  cálculo se leen y previsualizan con `xlsx`.
- **Versión:** `vite.config.js` la toma de `package.json` y la muestra en el menú lateral. `verificar.py` exige que
  coincida con `SPECTACULAR_SETTINGS['VERSION']` y con una sección `## [x.y.z]` del `CHANGELOG.md`.

## IoT

- **StickS3 (ESP32-S3, MicroPython 1.29.0):** pantalla, botones, micrófono y bocina; firmware en
  `IoT/micropython/` (`boot.py`, `main.py`, `tmo/`). Hace de puente de la IA, muestra caritas, reproduce saludos,
  recibe ajustes y redes desde la web y se actualiza por Wi-Fi (OTA). La versión es el hash SHA-256 de 12 hex de
  `boot.py`, `main.py` y `tmo/` (sin `secrets.py`).
- **Voz:** PCM 16 bits, mono, 16 kHz (0.5–15 s) al servidor; respuestas y saludos en PCM 16 bits, mono, 22050 Hz.
- **Programa de laptop:** `IoT/laptop/tmo_laptop.py` pasa redes Wi-Fi 2.4 GHz al Stick por USB (`mpremote`), con
  servicio de usuario `tmo-laptop.service`. `IoT/sincronizar_wifi.py` es la versión anterior.
- **Flasheo:** desde Chrome/Edge con Web Serial (`esptool-js` 0.7.0) o con `mpremote`/`esptool` en la laptop.

## Desarrollo y pruebas

Desde la raíz:

- `python iniciar_proyecto.py` — crea los `.env` desde las plantillas, instala dependencias, levanta PostgreSQL
  (busca puertos libres), aplica migraciones, carga los datos de prueba si la base está vacía, activa el hook de
  commits y arranca backend y frontend.
- `python verificar.py` — antes de integrar: la versión de `Frontend/package.json` debe coincidir con
  `SPECTACULAR_SETTINGS['VERSION']` de `Backend/config/settings.py` y tener sección en `CHANGELOG.md`; luego corre las
  pruebas del backend, el lint y el build. `--solo-versiones` es lo que usa el CI.

Backend (`cd Backend`, con el contenedor de la base arriba):

- `.venv/bin/python manage.py test` — todas las pruebas. Una sola:
  `.venv/bin/python manage.py test comun.tests.Actividades.test_cambio_de_estado`.
- Las pruebas de la API heredan de `comun.tests.ApiTestCase`, que carga `basedatos/datos_prueba.py` y entra con
  `self.entrar(<id de usuario>)`; `basedatos/tests.py` prueba el SQL (triggers, procedimientos y vistas) directamente.
  El agente tiene pruebas propias en `agente/tests.py` y `agente/test_*.py`; los documentos Word/PDF, en
  `documentos/tests_pdf.py` y `documentos/tests_word.py` (la conversión real necesita el contenedor `tmo_convertidor`).
- `manage.py cargar_datos_prueba [--limpiar]` carga los datos de demostración (se niega si ya hay usuarios;
  `--limpiar` borra todo antes). En el servidor, `manage.py cambiar_claves_demo` cambia las contraseñas demo.

Frontend (`cd Frontend`):

- `npm run lint` (`oxlint`) y `npm run build` (`vite build` + `scripts/comprimir.mjs`).
- `npm run auditar:oficina` valida plano, rutas, distancias y solapamientos de la oficina.
- Pruebas Node de la oficina: `node --test src/modulos/oficina/*.test.js` (seis archivos: charlas, movimiento, pista,
  plano, ruta y sofás).
- Contra la API de producción, sin backend local:
  `BACKEND_URL=https://tmo.tailb3f7d8.ts.net npx vite --port 5179 --strictPort` (`vite.config.js` pasa `/api`, `/media`
  y el SSE de la oficina).

### Comandos de operación y mantenimiento

| Comando | Uso |
|---|---|
| `enviar_recordatorios` | Servicio persistente `tmo-recordatorios`; `--una-vez`, `--tope`. |
| `enviar_notificaciones` | Timer cada minuto; envía correos pendientes. |
| `generar_avisos` | Timer diario 12:30; vencimientos y fin de proyecto. |
| `recordar_evidencias` | Timer diario 12:30; incidentes sin evidencia. |
| `cargar_datos_prueba`, `cambiar_claves_demo` | Datos demo y contraseñas. |
| `admin_agente <correo> [--quitar]` | Da o quita acceso a `/consola`. |
| `autorizar_google` | OAuth de Calendar; guarda el refresh token. |
| `limpiar_escena_oficina` | Limpia o restaura escenas de oficina. |
| `vista_correos` | Genera ejemplos HTML de los correos. |
| `candidatos_banco`, `revisar_conflictos`, `desactivar_conflictos`, `revisar_aprendizaje` | Mantenimiento del agente. |
| `verificar_agente`, `medir_agente`, `exportar_catalogo_agente`, `generar_variantes` | Diagnóstico, medición y exportación del catálogo. |

### Integración continua

El detalle está en [integracion-continua.md](integracion-continua.md). En resumen:

- **CI** (`ci.yml`): en push y PR a `dev`/`main` prueba el backend con PostgreSQL 17 y Python 3.12 (`ruff`,
  `manage.py check`, migraciones pendientes y pruebas), la web con Node 22 (lint, build y auditoría de oficina), el
  arranque del controlador/director de la oficina, la sintaxis del firmware y `verificar.py --solo-versiones`. Si pasa
  en `dev`, adelanta `main` por avance rápido; el equipo de compilación despliega `main`.
- **Seguridad** (`seguridad.yml`): CodeQL (Python y JavaScript), gitleaks 8.30.1 sobre todo el historial, reglas de
  seguridad de ruff, `pip-audit` y `npm audit`; también cada lunes.
- **Vigía** (`vigia.yml`): revisa cada 15 minutos que la web y la API respondan desde fuera; salta el descanso
  06:00–12:10 de Tijuana.

Commits con prefijo `feat:`, `fix:`, `style:`, `refactor:`, `docs:` o `chore:` (lo revisa `.githooks/commit-msg`).

## Mantenimiento de esta documentación

Este documento describe la arquitectura, no la operación diaria. Si cambias una pieza, actualiza también:

- [agent-tools.md](agent-tools.md) para tools, chat, voz o consola del agente;
- [stack.md](stack.md) para dependencias y versiones;
- [`deploy/README.md`](../deploy/README.md) para servicios, puertos y respaldos;
- [`integracion-continua.md`](integracion-continua.md) para el flujo de CI y despliegue.
