# Servidor de TMO

TMO corre en una laptop con Debian 13 (`homelab`, 4 GB de RAM) junto con Núcleo. Se publica en
internet con Tailscale Funnel, sin dominio ni puertos abiertos en el router, así que se llega
desde cualquier red.

| Qué | Dirección |
| --- | --- |
| Web | https://tmo.tailb3f7d8.ts.net |
| API | https://tmo.tailb3f7d8.ts.net/api/ |
| Núcleo (misma laptop) | https://nucleo.tailb3f7d8.ts.net |

## Acceso

Las contraseñas (cuentas demo, usuario de la laptop) no van en el repositorio: pídeselas al
administrador del servidor.

### 1. Usar la web (cualquier persona, cualquier red)

No hace falta instalar nada: abre la URL desde el navegador de cualquier equipo o con datos
móviles.

### 2. Administrar el servidor por SSH (desde cualquier red)

El SSH no está expuesto a internet: se entra por la red privada de Tailscale (la *tailnet*),
que funciona igual en casa, en la escuela o con datos del celular.

1. **Que te den acceso a la tailnet.** El administrador, en
   https://login.tailscale.com/admin/users → **Invite users**, invita tu correo (o comparte
   solo la laptop: https://login.tailscale.com/admin/machines → fila `tmo` → **…** → **Share**).
   Acepta la invitación desde el correo.
2. **Instala Tailscale e inicia sesión** con la cuenta invitada:
   - Linux: `curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up`
   - Windows y macOS: https://tailscale.com/download
   - Android e iOS: app **Tailscale** de la tienda.
3. **Entra a la laptop:**

   ```bash
   ssh userhomelab@tmo          # por nombre (MagicDNS)
   ssh userhomelab@100.65.53.53 # por IP de Tailscale, si el nombre no resuelve
   ```

   Pide la contraseña del usuario `userhomelab` al administrador. Desde el celular sirve una app
   SSH (por ejemplo Termius) con el mismo usuario y nombre.

Opcional, para entrar con la cuenta de Tailscale en vez de la contraseña de la laptop: el
administrador corre `sudo tailscale set --ssh` en la laptop.

### 3. Sin Tailscale (solo en la misma red de la casa)

`ssh userhomelab@<IP>`. La IP la da el router por DHCP y puede cambiar: se ve en la laptop con
`ip -br a` (línea `enp…` si está por cable, `wlp…` por Wi-Fi). Úsalo solo si Tailscale falla.

## Cómo está armado

- La laptop está en la tailnet como `tmo` y publica TMO con
  `sudo tailscale funnel --bg 8080` (puerto 443 → Caddy en `127.0.0.1:8080`).
- Caddy (`tmo.caddy`) sirve la web compilada y `/media`, y pasa `/api` a gunicorn
  (`127.0.0.1:8000`, servicio `tmo-gunicorn`).
- La base `gestion_equipos` corre en Docker (`Backend/docker-compose.yml`, contenedor
  `gestion_equipos_db`). `tmo-respaldo.timer` la respalda a diario.
- La laptop no se suspende con la tapa cerrada ni por inactividad, y NetworkManager usa el cable
  si está conectado y el Wi-Fi como respaldo.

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
5. `sudo tailscale up --hostname=tmo` y `sudo tailscale funnel --bg 8080`.
6. Para respaldar en Drive: `rclone config create gdrive-tmo drive scope=drive.file`.

| Archivo | Para qué |
| --- | --- |
| `instalar.sh`, `desplegar.sh` | Instalar o actualizar |
| `restaurar.sh`, `respaldar.sh` | Restaurar desde respaldos y respaldar |
| `configurar_env.sh`, `backend.env.ejemplo` | Generar `Backend/.env` de producción |
| `tmo.caddy` | Configuración de Caddy |
| `*.service`, `*.timer` | Servicios y tareas de systemd |
