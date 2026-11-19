# Servidor de TMO

TMO corre en una laptop con Debian 13 (`homelab`, 4 GB de RAM). Se publica en
internet con Tailscale Funnel, sin dominio ni puertos abiertos en el router, así que se llega
desde cualquier red.

| Qué | Dirección |
| --- | --- |
| Web | https://tmo.tailb3f7d8.ts.net |
| API | https://tmo.tailb3f7d8.ts.net/api/ |

## Acceso

### Web (cualquier red)

Abre la URL desde cualquier navegador; no hace falta instalar nada.

### SSH (cualquier red)

1. Instala Tailscale e inicia sesión en la tailnet del servidor:

   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up
   ```

   En Windows y macOS: https://tailscale.com/download. En Android e iOS: app **Tailscale**.
2. Entra a la laptop:

   ```bash
   ssh userhomelab@100.65.53.53
   ```

En la misma red de la casa también sirve `ssh userhomelab@<IP local>` (se ve en la laptop con
`ip -br a`).

## Cómo está armado

- La laptop está en la tailnet como `tmo` y publica TMO con
  `sudo tailscale funnel --bg 8080` (puerto 443 → Caddy en `127.0.0.1:8080`).
- Caddy (`tmo.caddy`) sirve la web compilada y `/media`, y pasa `/api` a gunicorn
  (`127.0.0.1:8000`, servicio `tmo-gunicorn`).
- `tmo-recordatorios.timer` corre cada minuto `manage.py enviar_recordatorios`: avisos de
  reuniones (1 día, 1 hora y 15 minutos antes) con notificación in-app y, a los 15 minutos,
  correo con el link de Meet. Las reuniones virtuales crean su evento (y su link) en el
  calendario de Google de `tmo.avisos@gmail.com` (`GOOGLE_*` del `.env`; se autoriza con
  `manage.py autorizar_google`).
- La base `gestion_equipos` corre en Docker (`Backend/docker-compose.yml`, contenedor
  `gestion_equipos_db`). `tmo-respaldo.timer` la respalda a diario.
- Tmo-T AI usa el Ollama del servidor (`127.0.0.1:11434`) a través del ESP32 puente. Caddy abre `/puente-ia/` solo
  con la cabecera `X-Puente-Clave` (`IA_PUENTE_CLAVE` de `Backend/.env`). Sin el ESP consultando, el chat web atiende
  sin IA las consultas conocidas y atajos. Firmware y pasos para cargarlo en `IoT/README.md`.
- La laptop no se suspende con la tapa cerrada ni por inactividad, y NetworkManager usa el cable
  si está conectado y el Wi-Fi como respaldo.
- Avisos por correo: el vigilante del servidor (`/usr/local/bin/hostpanel-avisos`, fuera del repo)
  corre tras cada actualización del panel del host y solo actúa cuando algo cambia de estado.
  Manda a `tmo.avisos@gmail.com` (con el SMTP de `Backend/.env`) un correo «Caído» o «Aviso» con
  qué pasó, a qué afecta, cómo revisarlo y las últimas líneas del registro, y otro «Resuelto»
  cuando vuelve a estar bien. Vigila `tmo-gunicorn`, `gestion_equipos_db`, Tailscale, Caddy,
  `tmo-respaldo`, `tmo-recordatorios`, el sitio público, Tmo-T AI y la laptop (corriente, batería,
  disco, memoria, temperatura, red). Sin internet, los correos esperan en cola y salen al volver.

## Operación

Todos desde la laptop, en `/var/www/html/Tmo`:

- `bash deploy/desplegar.sh` — trae los cambios de `dev` y reinstala; se puede repetir.
- `systemctl status tmo-gunicorn caddy --no-pager` — estado de los servicios.
- `journalctl -u tmo-gunicorn -n 50 --no-pager` — últimos mensajes de la API.
- `tailscale funnel status` — qué está publicado.
- `bash deploy/respaldar.sh` — respaldo inmediato en `~/respaldos/tmo` y en Drive
  (`gdrive-tmo:servidor/tmo`).

## Instalación desde cero

1. `bash deploy/configurar_env.sh` — crea `Backend/.env`; pide la contraseña de aplicación de Gmail.
2. Copia los respaldos a `~/traspaso` y corre `bash deploy/restaurar.sh ~/traspaso`.
3. `bash deploy/instalar.sh` — dependencias, migraciones, build de la web, Caddy y servicios.
4. `cd Backend && .venv/bin/python manage.py cambiar_claves_demo` — cambia las contraseñas demo.
   Para la consola del agente (`/consola`): `.venv/bin/python manage.py admin_agente <correo>`.
5. `sudo tailscale up --hostname=tmo` y `sudo tailscale funnel --bg 8080`.
6. Para respaldar en Drive: `rclone config create gdrive-tmo drive scope=drive.file`.

| Archivo | Para qué |
| --- | --- |
| `instalar.sh`, `desplegar.sh` | Instalar o actualizar |
| `restaurar.sh`, `respaldar.sh` | Restaurar desde respaldos y respaldar |
| `configurar_env.sh`, `backend.env.ejemplo` | Generar `Backend/.env` de producción |
| `tmo.caddy` | Configuración de Caddy |
| `*.service`, `*.timer` | Servicios y tareas de systemd |
