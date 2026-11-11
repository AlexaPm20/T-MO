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

Puedes configurar ahí PostgreSQL, las URL locales, CORS y, opcionalmente, Cloudinary y correo SMTP. No compartas los archivos `.env`, ya que pueden contener credenciales.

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

Desde `Backend/`:

```bash
python manage.py test
python manage.py migrate
```

Desde `Frontend/`:

```bash
npm run lint
npm run build
```

Antes de abrir un Pull Request, desde la raíz (con PostgreSQL activo):

```bash
python verificar.py
```

Revisa que la versión coincida en frontend, API y `CHANGELOG.md`, y corre las pruebas del backend, el lint y el build.

## Estructura

```text
Backend/              API Django y aplicaciones por dominio
Database/             Scripts SQL
Frontend/             Aplicación React
iniciar_proyecto.py   Configuración y arranque local
verificar.py          Verificación antes de integrar
CHANGELOG.md          Cambios por versión
```

## Agente y dispositivo (ESP32)

Cada usuario vincula su M5Stack S3 en «Agente» → «Vincular dispositivo». Al vincularlo, o con «Generar clave nueva», se muestra una sola vez la clave que se configura en el ESP. El dispositivo se autentica en cada llamada con `Authorization: Dispositivo <identificador>:<clave>`:

| Ruta | Uso |
| --- | --- |
| `POST /api/dispositivo/conexion/` | Señal cada minuto. Marca el dispositivo como conectado y regresa `avisos` para leer en voz alta. |
| `POST /api/dispositivo/entrada/` | `{ "texto": "..." }` con lo que dijo el usuario, ya transcrito. Regresa `{ respuesta, peticion }`. |

Por ahora el dispositivo usa la interpretación por reglas en español. Las consultas se responden al momento; asignar actividades y agendar reuniones quedan pendientes hasta que un líder las aprueba, y al aprobarlas se ejecutan. El detalle de cada ruta está en `/api/docs/`.

En la web, la pantalla del agente es el chat de **Tmo-T AI**. Usa un catálogo de tools (una por intención: resumen, actividades, vencimientos, reuniones, avisos, asignar, estados, reportes, minutas, incidentes, presupuesto y dashboard), un banco de memoria con preguntas y respuestas fijas, y la IA local del servidor (Ollama) solo para elegir la tool y sus datos. Solo funciona con su ESP32 puente conectado, que lleva las peticiones a la IA (firmware en `IoT/micropython/`). Lo que modifica datos se prepara y espera un «sí». Todo está documentado en [docs/agent-tools.md](docs/agent-tools.md).

## Versionamiento

Versión actual: **v0.5.0** (se muestra en el menú lateral). Los cambios de cada versión están en [CHANGELOG.md](CHANGELOG.md).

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

TMO está publicado en **https://tmo.tailb3f7d8.ts.net**. Corre en un servidor propio: una laptop
con Debian 13 sin escritorio (4 GB de RAM, disco de 698 GB) que funciona como VPS casero.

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
- **Respaldos:** `tmo-respaldo.timer` respalda a diario la base y `media`: guarda 7 días en el
  servidor y 30 en Google Drive.
- **Disponibilidad:** el equipo no se suspende con la tapa cerrada ni por inactividad, usa el
  cable de red si está conectado y el Wi-Fi como respaldo, y aplica solo las actualizaciones de
  seguridad.

**Actualizar el servidor** después de subir cambios a `dev`: desde el servidor,
`bash deploy/desplegar.sh` (trae `dev`, migra, recompila y reinicia).

El acceso por SSH desde cualquier red, los comandos de operación y la instalación desde cero
están en [`deploy/README.md`](deploy/README.md).
