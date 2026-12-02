# Arquitectura y desarrollo de TMO

Cómo está armado el código, dónde viven las reglas y cómo se prueba. La operación del servidor
(despliegue, respaldos, descanso, vigilancia) está en [`deploy/README.md`](../deploy/README.md) y
el agente Tmo-T AI en [agent-tools.md](agent-tools.md).

## Piezas

| Carpeta | Qué es |
| --- | --- |
| `Backend/` | Django 6.1 + Django REST Framework, autenticación JWT (`simplejwt`: access de 30 min, refresh de 1 día) y OpenAPI con `drf-spectacular` (`/api/docs/`). |
| `Frontend/` | React 19 + Vite, React Router y TanStack Query. |
| `Backend/docker-compose.yml` | PostgreSQL 17 en Docker (contenedor `gestion_equipos_db`, base `gestion_equipos`, solo en `127.0.0.1`). |
| `Backend/basedatos/sql/` | Funciones, triggers, vistas y procedimientos almacenados: las reglas de negocio. |
| `Database/` | Los mismos objetos como scripts SQL sueltos (`00_database.sql` … `99_drop.sql`) para crear la base a mano. Son de referencia: la base real la crean las migraciones de Django y pueden ir detrás de `Backend/basedatos/sql/`. |
| `IoT/` | Firmware del M5Stack StickS3 y del ESP32 puente de la IA ([IoT/README.md](../IoT/README.md)). |
| `deploy/` | Instalación y operación del servidor. |

## Backend

Una aplicación de Django por dominio:

| App | Contenido |
| --- | --- |
| `usuarios` | Cuentas (`USUARIO`), registro con verificación de correo, login, cambio y recuperación de contraseña, perfil. |
| `proyectos` | Proyectos, miembros con su rol (`PROYECTO_MIEMBRO`), invitaciones, equipos, funciones (áreas de trabajo), gastos y archivos del proyecto. |
| `actividades` | Actividades, estados, entregables y entregas. |
| `documentos` | Plantillas, reportes y minutas; comentarios (`Comentario`) y registro de vistas (`Vista`), ligados a una actividad, reporte o minuta. |
| `incidentes` | Incidentes y su estado. |
| `reuniones` | Reuniones, participantes, aprobación, evento de Google Calendar con link de Meet (`google.py`) y recordatorios (`recordatorios.py`). |
| `notificaciones` | Notificaciones in-app. |
| `analitica` | Extracciones, conjuntos de datos y modelos de conocimiento a partir de las preguntas al agente. |
| `agente` | Tmo-T AI: tools, chat, puente de la IA, StickS3, voz y consola ([agent-tools.md](agent-tools.md), [`Backend/agente/endpoints.md`](../Backend/agente/endpoints.md)). |
| `basedatos` | SQL de negocio, modelos de solo lectura sobre las vistas, procedimientos y traducción de errores. |
| `comun` | Permisos por proyecto, mixins, manejador de errores, subida de archivos y correo. |

Las rutas están en `config/urls.py` bajo `/api/` (router de DRF más `auth/`, `agente/`,
`dispositivo/`, `archivos/`, `analitica/`). Los modelos usan `db_table` y `db_column` explícitos
con los nombres de los scripts SQL (tablas en mayúsculas como `"USUARIO"`, columnas en camelCase
como `"nombrePila"`).

### Reglas de negocio en PostgreSQL

Las reglas no viven solo en Django: `Backend/basedatos/sql/*.sql` define funciones (`fn_*`),
triggers (`trg_*`), vistas (`vw_*`) y procedimientos (`sp_*`). Las migraciones de
`basedatos/migrations/` los aplican con `sql_migracion.ejecutar_archivo()` (cada migración ejecuta
su archivo y sabe soltar sus rutinas al revertir). Para cambiar una regla se agrega un archivo SQL
nuevo con su migración, no se edita uno ya aplicado.

- **Permisos en triggers.** Quién puede crear actividades, agregar entregables, invitar, salir de
  un proyecto o dejarlo sin líder lo deciden triggers como los de `0008_roles_por_proyecto.sql`
  (`fn_es_lider_proyecto`, `trg_proyecto_miembro_ultimo_lider`, `trg_invitacion_validar`…).
  Antes de cambiar un permiso en Python, revisa el SQL.
- **Procedimientos.** Python los llama con `basedatos/procedimientos.py`
  (`cambiar_estado_actividad`, `entregar_actividad`, `reasignar_actividad`, `aprobar_reunion`,
  `resolver_peticion`, `cambiar_estado_incidente`, `responder_invitacion`, `registrar_vista`,
  `marcar_notificaciones_leidas`, `generar_alertas_vencimiento`…).
- **Vistas.** `basedatos/models.py` las mapea como modelos de solo lectura (`VistaActividad`,
  `VistaDashboardProyecto`, `VistaCargaTrabajo`, `VistaCalendario`, `VistaPresupuestoProyecto`,
  `VistaDatasetActividad`…).
- **Errores.** Los triggers lanzan `RAISE EXCEPTION` con `check_violation` (regla de negocio),
  `insufficient_privilege` (permiso) o `no_data_found` (no existe). `basedatos/excepciones.py` los
  convierte en `ReglaNegocioError`, `PermisoDenegadoError` y `NoEncontradoError`, y
  `comun.api.manejar_errores` (el `EXCEPTION_HANDLER` de DRF) responde 400, 403 o 404 con el
  mensaje de la base. Las restricciones con nombre (`ck_*`, `uq_*`, llaves únicas) tienen su
  mensaje en `MENSAJES_RESTRICCION`.
- **Recordatorios.** `0016_recordatorios_notify.sql` hace `NOTIFY tmo_recordatorios` cuando una
  reunión se crea, se borra, se reprograma, se aprueba o se rechaza (ver
  [Recordatorios](#recordatorios-de-reuniones)).

### Roles por proyecto

No hay un rol global: en cada proyecto una cuenta es `lider` o `miembro` (`PROYECTO_MIEMBRO`).
Quien crea un proyecto queda como su líder; los demás entran por invitación. En `comun/api.py`:

- `FiltroProyectoMixin`: limita los registros a los proyectos visibles del usuario y, en las
  listas, exige `?proyecto=<id>` (`campo_proyecto` dice cómo llegar del registro a su proyecto).
- `LiderEscribe`: los miembros leen; solo un líder del proyecto del registro modifica.
  `EsLiderDelProyecto` y `EsLider` para las vistas que son solo de líderes.
- `BorradoRestringidoMixin`: borra con `SET CONSTRAINTS ALL IMMEDIATE` para que una llave
  foránea que lo impide responda 409 al momento.
- `proyecto_param`, `proyectos_visibles`, `proyectos_liderados`, `exigir_lider`.

La consola del agente (`/consola`) es aparte: la abre quien tiene `admin_agente`
(`manage.py admin_agente <correo>`).

### Archivos, correo y calendario

- **Subida de archivos:** `POST /api/archivos/` (`comun/archivos.py`, multipart `archivo` y
  `carpeta`: `evidencias`, `entregables`, `perfiles`, `proyectos` o `documentos`, este solo `.docx`
  validado) devuelve `{url, nombre}`; tope de 10 MB. Con `CLOUDINARY_URL` sube a Cloudinary
  (carpeta `gestion-equipos/<carpeta>`); vacía, guarda en `Backend/media/` y la URL sale de
  `BACKEND_URL`. En el servidor está vacía: los archivos quedan en `Backend/media`, que entra en
  el respaldo diario.
- **Correo:** `comun/correo.py` (SMTP de Gmail con contraseña de aplicación de la cuenta de avisos
  del proyecto; en desarrollo, la consola). Enlaces firmados para verificar el correo y
  restablecer la contraseña.
- **Google Calendar:** las reuniones virtuales crean su evento con link de Meet en el calendario de
  la cuenta de avisos (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`,
  `GOOGLE_CALENDAR_ID`). El cliente OAuth es de tipo «Aplicación de escritorio» en Google Cloud
  con la Calendar API habilitada; `manage.py autorizar_google` hace la autorización una vez y
  guarda el refresh token en `Backend/.env`.

### Documentos Word y PDF

Los reportes y minutas creados desde una plantilla Word se convierten a PDF con **Gotenberg** y su
LibreOffice (contenedor `tmo_convertidor` en `127.0.0.1:3010`, tope de 1 GB de RAM) desde
`documentos/conversion.py`; las fuentes del contenedor (Carlito, Caladea, Liberation y Plus Jakarta
Sans) hacen que el PDF mida igual que el Word. El PDF se guarda en `Backend/privado/pdf/` por
versión del Word (`<tipo>-<id>-<huella>.pdf`) y no en `media/`, que Caddy sirve sin sesión. Los
documentos sin Word no pasan por el convertidor: su PDF se arma en el navegador con pdfmake.

### Recordatorios de reuniones

`manage.py enviar_recordatorios` es un proceso persistente (servicio `tmo-recordatorios`, sin
timer): manda los avisos de 1 día, 1 hora y 15 minutos antes (notificación in-app y, a los 15
minutos, correo con el link de Meet). Calcula el próximo aviso y duerme hasta esa hora; escucha el
canal `tmo_recordatorios` (LISTEN/NOTIFY) y recalcula cuando un trigger avisa de un cambio. Duerme
como mucho `--tope` (15 min) por si se pierde un NOTIFY, revalida cada aviso antes de mandarlo
(`RECORDATORIO_REUNION` evita duplicados) y, si la base se cae, reintenta con espera creciente.
`--una-vez` hace una pasada y termina.

### Tmo-T AI

El chat del agente usa tools (una por intención), un banco de respuestas y la IA local del
servidor (Ollama, `127.0.0.1:11434`) solo para elegir la tool y sus datos. La IA solo se usa a
través del ESP32 puente, que entra por la ruta `/puente-ia/` de Caddy con la cabecera
`X-Puente-Clave` (`IA_PUENTE_CLAVE`); sin el puente, el chat atiende sin IA lo conocido y los
atajos. En producción: `IA_MODELO=qwen3:4b-instruct`, `IA_CONTEXTO=2048`, `IA_HILOS=3`,
`IA_ESPERA_SEGUNDOS=40`; el Ollama del servidor lo comparten otros servicios, así que modelo,
contexto e hilos deben quedarse iguales o el modelo se recarga en cada cambio. La voz del StickS3
y el dictado usan Whisper y Piper en un entorno aparte (`Backend/.venv-voz`,
`requirements-voz.txt`). Detalle en [agent-tools.md](agent-tools.md).

## Frontend

```text
Frontend/src/
├── auth/            Login, registro, verificación de correo y SesionProvider
├── conexion/        cliente.js (api(): JWT, refresh automático, FormData) y consultas.js
├── componentes/     Modal y Panel (Modal.jsx), Flotante, Encabezado, Comentarios, confirmar(), aviso(), Esqueleto,
│                    ReglasContrasena, BarraFiltros…
├── consola/         Consola del agente (/consola)
├── estilos/         global.css, base-plana.css y modulos/*.css
├── layout/          Layout, Sidebar, Cabecera, menu.js y el proyecto activo
├── modulos/
│   ├── api/         Rutas del backend como constantes, un archivo por módulo
│   └── <modulo>/    Una carpeta por pantalla (actividades, calendario, dashboard, documentos…)
├── utilidades/      validacion.js, reglas.js, scroll.js, tablasMovil.js, formato.js, word.js…
├── App.jsx          Rutas
└── main.jsx         QueryClient (staleTime 30 s) y estilos
```

- **Estándar de la interfaz:** componentes, íconos, colores, movimiento y confirmaciones en [estandar-frontend.md](estandar-frontend.md).
- **Rutas de la API:** todas son constantes en `src/modulos/api/*.js`, cada una con un comentario
  que dice método, para qué sirve y en qué parte de la pantalla se usa. Se llaman con
  `api(ruta, { metodo, datos })` de `conexion/cliente.js` (con `FormData` no pone
  `Content-Type`). No se escriben rutas sueltas en las pantallas.
- **Consultas:** TanStack Query con llaves `[recurso, proyectoId]`; después de cada mutación se
  invalidan las llaves afectadas. Las compartidas están en `conexion/consultas.js` (`useMiembros`,
  `useFunciones`, `useEquipos`).
- **Proyecto y rol activos:** `useProyectoActivo()` y `useRol()` de `layout/proyectoActivo.js`.
  `layout/menu.js` define los módulos, su sección y qué rol los ve (Dashboard, Usuarios y equipos,
  Presupuesto solo para el líder; Conocimiento vive en la consola del agente).
- **Formularios:** `useErrores(revisar)` e `invalido` de `utilidades/validacion.js`. Con una función
  `revisar` que regresa `{ campo: mensaje }`, cada campo se revisa al salir de él y, si tuvo error, en
  vivo hasta quedar bien; al enviar con errores el cursor va al primero. Las reglas comunes con
  mensajes concretos (obligatorio, correo, teléfono…) están en `utilidades/reglas.js`, y
  `componentes/ReglasContrasena.jsx` muestra los requisitos de la contraseña y los palomea mientras
  se escribe. Los botones no se deshabilitan sin decir qué falta.
- **Interruptor compartido:** las opciones excluyentes («Todas / Mis actividades», pestañas de
  Analítica y de la consola) usan `.interruptor` de `estilos/modulos/componentes.css` (variante
  `.interruptor-blanco` en encabezados).
- **Estilos:** `estilos/global.css` tiene la paleta y la base (variables en `:root`; ningún otro
  archivo redefine los colores); `base-plana.css` y `estilos/modulos/*.css` (estructura,
  componentes, documentos, animaciones…) se importan en `main.jsx`. Los cortes principales para
  celular son **900 px** (el menú lateral pasa a cajón) y **560 px** (las tablas se vuelven
  tarjetas: `utilidades/tablasMovil.js` copia el encabezado de cada columna a `data-label`);
  algunos componentes tienen cortes propios. Las animaciones respetan `prefers-reduced-motion`. Los efectos ligados al scroll
  (`useProgresoLectura`, `useAparecerAlScroll`, `useParalaje` de `utilidades/scroll.js`) escriben
  variables CSS y atributos `data-` sin volver a renderizar React, y las animaciones de entrada no
  dejan `transform` aplicado (desacomodaba menús y selectores dentro de las ventanas).
- **Versión:** `vite.config.js` la toma de `package.json` y la muestra en el menú lateral.

## Desarrollo y pruebas

Desde la raíz:

- `python iniciar_proyecto.py` — crea los `.env` desde las plantillas, instala dependencias, levanta
  PostgreSQL (busca puertos libres), aplica migraciones, carga los datos de prueba si la base está
  vacía, activa el hook de commits y arranca backend y frontend.
- `python verificar.py` — antes de integrar a `dev`: la versión de `Frontend/package.json` debe ser
  la de `VERSION` en `Backend/config/settings.py` y tener sección en `CHANGELOG.md`; luego corre
  las pruebas del backend, el lint y el build.

Backend (`cd Backend`, con el contenedor de la base arriba):

- `.venv/bin/python manage.py test` — todas las pruebas. Una sola:
  `.venv/bin/python manage.py test comun.tests.Actividades.test_cambio_de_estado`.
- Las pruebas de la API heredan de `comun.tests.ApiTestCase`, que carga
  `basedatos/datos_prueba.py` y entra con `self.entrar(<id de usuario>)`; `basedatos/tests.py`
  prueba el SQL (triggers, procedimientos y vistas) directamente.
- `manage.py cargar_datos_prueba [--limpiar]` carga los datos de demostración (se niega si ya hay
  usuarios; `--limpiar` borra todo antes). En el servidor, `manage.py cambiar_claves_demo` cambia
  las contraseñas de las cuentas demo.

Frontend (`cd Frontend`):

- `npm run lint` (`npx oxlint src`) y `npm run build`.
- Contra la API de producción, sin backend local:
  `BACKEND_URL=https://tmo.tailb3f7d8.ts.net npx vite --port 5179 --strictPort` (`vite.config.js`
  pasa `/api` y `/media` a `BACKEND_URL`).

Commits con prefijo `feat:`, `fix:`, `style:`, `refactor:`, `docs:` o `chore:` (lo revisa
`.githooks/commit-msg`).
