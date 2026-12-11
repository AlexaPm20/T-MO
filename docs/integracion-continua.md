# Integración continua, seguridad y despliegue

Cómo llega un cambio de `dev` a producción y qué se revisa en el camino. Los workflows están en
`.github/workflows/`.

## Flujo

1. Se empuja a `dev` (directo o con un pull request hacia `dev`).
2. **CI** (`ci.yml`) prueba ese commit. Si todo pasa y fue un push a `dev`, el último paso adelanta `main` a ese
   commit (solo avance rápido; nunca fuerza).
3. El equipo de compilación revisa `main` cada 2 minutos. Cuando avanza y «CI» pasó para ese commit, compila la
   web, la copia al servidor y corre `TMO_SIN_WEB=1 con-mantenimiento tmo bash deploy/instalar.sh` allí. Avisa por
   correo si algo falla.
   No despliega durante el descanso diario del servidor (06:00 a 12:10, hora de Tijuana).

Mientras instala (20 a 30 segundos) el sitio muestra una página de mantenimiento (503 con `X-Mantenimiento`;
[detalle](../deploy/README.md#modo-mantenimiento)) y quien ya lo tenga abierto ve una alerta que pide recargar
(`Frontend/src/conexion/mantenimiento.js`).

**Nunca se empuja a `main` a mano**: está protegida (sin force push ni borrado, también para administradores) y solo
acepta commits que ya pasaron los checks de «CI»; la mueve el último paso del CI. Si `main` tuviera algo que `dev`
no, la promoción falla y hay que revisarlo.

**Volver a una versión anterior**: `git revert <commit>` en `dev` y push; el CI y el despliegue hacen el resto.

## Qué revisa cada workflow

| Workflow | Cuándo | Qué hace |
|---|---|---|
| CI | push y PR a `dev`/`main` | Backend con PostgreSQL 17: `ruff`, `manage.py check`, migraciones pendientes y todas las pruebas. Web: lint, build y `auditar:oficina`. Servidor de la oficina: el controlador responde `/salud` y el director carga el motor. Firmware: sintaxis de `IoT/`. `verificar.py --solo-versiones`. Promueve `dev` → `main`. |
| Seguridad | push y PR a `dev`/`main`, y cada lunes | CodeQL (Python y JavaScript), gitleaks sobre todo el historial, ruff (incluye reglas de seguridad), `pip-audit` y `npm audit` (altas y críticas). No detiene el despliegue. |
| Vigía | cada 15 minutos (desde `main`) | Revisa desde fuera que la web y la API respondan; salta el descanso del servidor. |

## Antes de empujar

- `python verificar.py` (versiones, pruebas, lint y build) y, en `Backend/`, `ruff check .`
  (`pip install -r requirements-dev.txt`).
- La versión de `Frontend/package.json`, `SPECTACULAR_SETTINGS['VERSION']` de `Backend/config/settings.py` y la
  sección `## [x.y.z]` del CHANGELOG deben coincidir o el CI falla.

## Excepciones de seguridad

- Secretos: `.gitleaksignore` (huella exacta y motivo). Nunca se suben `.env`, tokens ni contraseñas.
- npm: `.github/audit-ignorados.json`, cada una con motivo y fecha `revisar`; al pasar la fecha vuelve a fallar.
- Python: `ruff.toml` (`per-file-ignores` con motivo) o `# noqa: <regla> (motivo)` en la línea.
