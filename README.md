# T-MO

Sistema web para gestionar proyectos y equipos: actividades, reuniones, documentos, minutas, reportes, incidentes y analítica.

## Módulos

Proyectos y equipos · Actividades · Calendario y reuniones · Documentos · Minutas y reportes · Incidentes · Notificaciones · Dashboard y analítica · Usuarios · Agente inteligente

## Tecnologías

| Frontend       | Backend                           | Base de datos |
| ---------------| ----------------------------------| --------------|
| React 19, Vite | Django 6.1, Django REST Framework | PostgreSQL 17 |

Autenticación JWT · API documentada con OpenAPI/Swagger

## Requisitos

- Python 3.12+
- Node.js 20.19+, 22.12+ o 24+, con npm
- Docker y Docker Compose

## Inicio rápido

Desde la raíz del proyecto:

```bash
python iniciar_proyecto.py
```

En Windows:

```powershell
py iniciar_proyecto.py
```

El iniciador configura el entorno, instala dependencias, levanta PostgreSQL, aplica migraciones y carga datos de demostración si la base está vacía. Después inicia el backend y el frontend. La primera ejecución requiere conexión a internet.

Al terminar el arranque, las direcciones locales se muestran en la terminal:

| Servicio   | Dirección predeterminada          |
| --------   | ------------------------          |
| Aplicación | <http://localhost:5173>           |
| API        | <http://localhost:8000>           |
| Swagger    | <http://localhost:8000/api/docs/> |

Detén los servidores con `Ctrl+C`.

## Configuración

El iniciador crea los archivos `.env` usando estas plantillas:

- `Backend/.env.example`
- `Frontend/.env.example`

Puedes configurar ahí PostgreSQL, las URL locales, CORS y, opcionalmente, Cloudinary (sin `CLOUDINARY_URL` los archivos se guardan en `Backend/media/`), correo SMTP, la IA local (`IA_*`) y Google Calendar para las reuniones virtuales (`GOOGLE_*`, autorizado con `python manage.py autorizar_google`). No compartas los archivos `.env`, ya que pueden contener credenciales.

## Datos de demostración

En una base vacía, el sistema carga datos de prueba. Credenciales de demostración:

```text
Correo:      elias@ut-tijuana.edu.mx
Contraseña:  Demo1234
```

No uses esta cuenta en producción. Para cargar datos manualmente, desde `Backend/`:

```bash
python manage.py cargar_datos_prueba
```

El comando se detiene si ya hay usuarios. `--limpiar` borra los datos existentes antes de cargarlos; úsalo solo en una base desechable:

```bash
python manage.py cargar_datos_prueba --limpiar
```

## Comandos útiles

Desde `Backend/` (con el contenedor de PostgreSQL arriba):

```bash
.venv/bin/python manage.py test
.venv/bin/python manage.py test comun.tests.Actividades.test_cambio_de_estado   # una sola prueba
.venv/bin/python manage.py migrate
```

Desde `Frontend/`:

```bash
npm run lint      # oxlint
npm run build
BACKEND_URL=https://tmo.tailb3f7d8.ts.net npx vite --port 5179 --strictPort   # contra la API de producción
```

Antes de abrir un Pull Request, desde la raíz (con PostgreSQL activo):

```bash
python verificar.py
```

Revisa que la versión coincida en frontend, API y `CHANGELOG.md`, y corre las pruebas del backend, el lint y el build.

## Estructura

```text
Backend/              API Django y aplicaciones por dominio; reglas de negocio en basedatos/sql
Database/             Scripts SQL sueltos de referencia (la base real la crean las migraciones)
Frontend/             Aplicación React
IoT/                  Firmware del StickS3 y del ESP32 puente
deploy/               Instalación y operación del servidor
docs/                 Arquitectura, tools del agente y stack tecnológico
iniciar_proyecto.py   Configuración y arranque local
verificar.py          Verificación antes de integrar
CHANGELOG.md          Cambios por versión
```

Cómo está armado el código (reglas de negocio en PostgreSQL, roles por proyecto, rutas de la API en el frontend, estilos y pruebas): [docs/arquitectura.md](docs/arquitectura.md). Stack general (Word/PDF) y detalle de dependencias: [docs/stack.md](docs/stack.md).

## Agente y dispositivo (StickS3)

En la web, la pantalla del agente es el chat de **Tmo-T AI**. Usa un catálogo de tools (una por intención: resumen, actividades, vencimientos, reuniones, avisos, personas, archivos, presupuesto, dashboard y consultas de detalle), un banco de memoria con preguntas y respuestas fijas, guías paso a paso y la IA local del servidor (Ollama) solo para elegir la tool y sus datos. Lo que modifica datos se prepara y espera una confirmación fuerte. También atiende por voz en el StickS3 y con dictado en el navegador. Todo está documentado en [docs/agent-tools.md](docs/agent-tools.md).

Por defecto la IA responde mientras el ESP32 puente esté conectado: lleva las peticiones del agente a Ollama y devuelve la respuesta. Sin él, el chat atiende sin IA las consultas conocidas, las guías y los atajos. El chat web puede conectarse directo a Ollama o a OpenAI si se configuran `IA_OLLAMA_URL` o `IA_PROVEEDOR_WEB`.

Cada usuario puede tener su propio M5Stack StickS3, que se administra en «Agente» → «Mis dispositivos»:

- **Vincular:** el Stick muestra un código de 6 dígitos que se escribe en «Vincular dispositivo»; también se puede instalar uno nuevo por USB desde la web (Chrome o Edge).
- **Red Wi-Fi:** las redes llegan por USB con el programa de la laptop (`IoT/laptop/`) o por el instalador; desde la web se ve la red y la señal, se elige una red o se deja en automático.
- **Ajustes:** volumen, carita, fondo, animaciones, hora en reposo y zona horaria; llegan al Stick en segundos.
- **Actualización:** «Actualizar Stick» instala el firmware nuevo por Wi-Fi.
- **Voz:** se mantiene presionado un botón y se habla; el servidor lo transcribe y lo atiende como un mensaje del chat. Al encender, saluda con el nombre de su dueño según la hora.

El dispositivo se autentica con `Authorization: Dispositivo <identificador>:<clave>`:

| Ruta | Uso |
| --- | --- |
| `POST /api/dispositivo/conexion/` | Señal de conexión; regresa avisos y ajustes. |
| `POST /api/dispositivo/entrada/` | Texto ya transcrito; regresa `{ respuesta, peticion }`. |
| `POST /api/dispositivo/voz/` | Audio grabado; se transcribe y se atiende como el chat. |
| `GET /api/dispositivo/saludo/` | Saludo de encendido (audio guardado en el Stick). |
| `GET /api/dispositivo/firmware/` | Versión y archivos del firmware para actualizar por Wi-Fi. |

Firmware, instalación, puente y voz en [IoT/README.md](IoT/README.md); el detalle de cada ruta está en `/api/docs/`.

## Versionamiento

Versión actual: **v0.18.0** (se muestra en el menú lateral). Los cambios de cada versión están en [CHANGELOG.md](CHANGELOG.md).

- **Versiones:** `MAJOR.MINOR.PATCH`. Un módulo nuevo sube MINOR y una corrección sube PATCH. Durante el desarrollo se usa `0.x.x`; `1.0.0` será la primera versión estable.
- **Ramas:** cada integrante trabaja en su rama, la actualiza desde `dev` y entra a `dev` por Pull Request. `dev` se mezcla a `main` y ahí se etiqueta la versión (`git tag -a vX.Y.Z`).
- **Commits:** con prefijo `feat:`, `fix:`, `style:`, `refactor:`, `docs:` o `chore:`. El hook de `.githooks/` lo revisa; `iniciar_proyecto.py` lo activa, o a mano con `git config core.hooksPath .githooks`.
- **Al publicar una versión:** actualizar `version` en `Frontend/package.json` y `VERSION` en `Backend/config/settings.py`, y agregar su sección al `CHANGELOG.md`.

```mermaid
gitGraph
  commit id: "Versión inicial"
  branch dev
  checkout dev
  commit id: "Iniciador local"
  commit id: "Agente en la barra" tag: "v0.1.0"
  branch elias
  checkout elias
  commit id: "Proyectos (Elias)"
  checkout dev
  merge elias id: "Proyectos y áreas"
  commit id: "README" tag: "v0.2.0"
  branch luis
  checkout luis
  commit id: "Incidentes"
  commit id: "Presupuesto"
  checkout dev
  merge luis id: "Mezcla de Luis"
  commit id: "Adaptación de Luis"
  commit id: "Versionamiento"
  checkout main
  merge dev id: "Integra dev" tag: "v0.3.0"
```

## Servidor

TMO está publicado en **https://tmo.tailb3f7d8.ts.net**. Corre en dos laptops con Debian 13 sin
escritorio que funcionan como VPS casero:

- **Servidor** (`lenovo`: Intel Core i5-12450H, 8 GB de RAM, disco de 512 GB): atiende a los usuarios.
- **Equipo de respaldo** (`asus`): no atiende usuarios; hace los respaldos, la prueba de
  restauración mensual y vigila el servidor desde fuera.

**Cómo llega una visita**

```text
Navegador ──HTTPS──▶ Tailscale Funnel ──▶ Caddy :8080 ──┬─▶ web compilada (Frontend/dist)
 (cualquier red)    (certificado y 443)  (127.0.0.1)    ├─▶ /static y /media
                                                         └─▶ /api ──▶ gunicorn :8000 ──▶ PostgreSQL (Docker)
```

- **Publicación:** Tailscale Funnel da la URL `https`, el certificado y el puerto 443 sin dominio
  propio ni puertos abiertos en el router, así que se entra desde cualquier red.
- **Web:** Vite la compila una vez (`npm run build`) y Caddy sirve los archivos estáticos.
- **API:** Django con gunicorn (2 workers con 8 hilos cada uno) como servicio de systemd `tmo-gunicorn`, que se
  reinicia solo si falla y arranca con el equipo.
- **Base de datos:** PostgreSQL en Docker (`gestion_equipos_db`), con límite de memoria y solo
  en `127.0.0.1`.
- **Correo:** Gmail por SMTP con una contraseña de aplicación de la cuenta del proyecto.
- **Recordatorios:** el servicio `tmo-recordatorios` avisa de las reuniones 1 día, 1 hora y 15
  minutos antes; duerme hasta el próximo aviso y la base lo despierta (LISTEN/NOTIFY) cuando una
  reunión cambia.
- **Respaldos:** el equipo de respaldo copia la base y `media` cada día a las 23:00 y los guarda
  10 días. Cada lunes (00:45) junta la semana en un zip (una carpeta por día) y lo sube a Google
  Drive, donde se guardan unas 5 semanas. El primer domingo de cada mes prueba restaurar el último
  respaldo.
- **Vigilancia:** el equipo de respaldo revisa cada minuto la web, la API, los servicios y el
  servidor, y avisa por correo a la responsable del proyecto si algo falla.
- **Descanso diario:** de 06:00 a 12:00 el servidor instala las actualizaciones, se reinicia si
  hace falta y queda suspendido; a las 12:00 despierta solo. En ese horario TMO no responde.
- **Red:** el servidor va por Wi-Fi (con redes de respaldo); el equipo de respaldo sale a internet a través
  de él, por un cable de red directo.
- **Panel:** HostProjects (https://hostprojects.tailb3f7d8.ts.net, solo por Tailscale) muestra el estado de TMO, sus
  respaldos y los equipos, y permite poner el sitio en mantenimiento.

**Actualizar el servidor:** es automático. Al subir a `dev` corren las pruebas; si pasan, el cambio llega a `main` y se
instala solo, con una página de mantenimiento de 20 a 30 segundos
([integración continua](docs/integracion-continua.md)). No se despliega durante el descanso diario.

El acceso por SSH desde cualquier red, los comandos de operación, los respaldos y la instalación
desde cero están en [`deploy/README.md`](deploy/README.md).
