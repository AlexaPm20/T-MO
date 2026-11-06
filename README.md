# T-MO

Sistema web para gestionar proyectos y equipos: actividades, reuniones, documentos, minutas, reportes, incidentes y analítica.

## Módulos

Proyectos y equipos · Actividades · Calendario y reuniones · Documentos · Minutas y reportes · Incidentes · Notificaciones · Dashboard y analítica · Usuarios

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

## Versionamiento

Versión actual: **v0.3.0** (se muestra en el menú lateral). Los cambios de cada versión están en [CHANGELOG.md](CHANGELOG.md).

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
