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

## Estructura

```text
Backend/              API Django y aplicaciones por dominio
Database/             Scripts SQL
Frontend/             Aplicación React
iniciar_proyecto.py   Configuración y arranque local
```
