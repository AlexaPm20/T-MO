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
- Django conecta el chat web con Ollama por red interna y transcribe el audio con faster-whisper.
- El flujo de dispositivos existente usa el ESP32 puente. Caddy abre `/puente-ia/` solo con la cabecera
  `X-Puente-Clave` (`IA_PUENTE_CLAVE` de `Backend/.env`). Firmware y pasos en `IoT/README.md`.
- La laptop no se suspende con la tapa cerrada ni por inactividad, y NetworkManager usa el cable
  si está conectado y el Wi-Fi como respaldo.

## Publicar el agente web

Antes de actualizar un servidor existente, confirma que el código ya esté integrado en la rama que despliega ese servidor. Conserva el `Backend/.env` de producción, sus claves y la configuración de correo y de base de datos.

1. **Prepara Ollama.** Para el Debian de 4 GB, aloja el modelo en otro equipo siempre encendido, con memoria para el modelo y su contexto. Puede ser el mismo Debian si cuenta con recursos suficientes. Instala [Ollama para Linux](https://docs.ollama.com/linux) en el equipo elegido y ejecuta allí:

   ```bash
   sudo systemctl enable --now ollama
   ollama pull qwen3:4b-instruct-2507-q4_K_M
   ```

   Si Ollama está en otro equipo, haz que escuche en una interfaz privada y restringe el puerto 11434 al servidor Django, por ejemplo mediante la política de acceso de Tailscale y el firewall. Mantén ese puerto fuera de Funnel. Si comparten equipo, usa la interfaz local de Ollama. Verifica desde Debian que `curl -fsS http://<host-privado>:11434/api/tags` lista el modelo.

2. **Configura un solo bloque en `Backend/.env`** del Debian. Sustituye la URL por la dirección privada real si usas dos equipos.

   ```dotenv
   IA_OLLAMA_URL=http://127.0.0.1:11434
   IA_MODELO_WEB=qwen3:4b-instruct-2507-q4_K_M
   IA_CONTEXTO_WEB=8192
   IA_OLLAMA_KEEP_ALIVE=10m
   WHISPER_MODELO=base
   WHISPER_HILOS=2
   ```

   Si Ollama corre en un equipo dedicado con memoria suficiente, usa `IA_OLLAMA_KEEP_ALIVE=-1` para mantener el modelo en memoria. Esto evita que una consulta tenga que esperar una carga en frío después de un periodo sin uso.

3. **Respalda la base con `bash deploy/respaldar.sh`** y luego ejecuta `bash deploy/desplegar.sh` desde la raíz. El instalador usa Python 3.12 y Node 22.12 o posterior. Instala FastMCP, HTTPX, faster-whisper y PyAV desde `Backend/requirements.txt`, comprueba que el modelo configurado pueda llamar herramientas y aplica las migraciones, incluida la de conversaciones del agente. Si la URL queda vacía, se omite la comprobación de Ollama directo. FastMCP se ejecuta dentro de Django.

4. **Prepara la voz** desde `Backend` con el usuario que ejecuta Gunicorn:

   ```bash
   .venv/bin/python manage.py verificar_agente --preparar-voz
   ```

   La primera carga descarga Whisper al caché de ese usuario. Cada proceso de Gunicorn que atienda voz puede cargar su propia copia. Comprueba el consumo durante una prueba real frente a `MemoryMax` del servicio. En un servidor con poca memoria, `WHISPER_MODELO=tiny` reduce el consumo a cambio de precisión. Reinicia Gunicorn si cambias el modelo.

5. **Prueba desde la web pública** con una cuenta real. Selecciona un proyecto, envía por escrito «Cuenta las actividades de prioridad alta del proyecto activo y dame el total por estado», prueba la misma consulta con el micrófono y recarga la conversación para verificar el historial. Si falla, revisa `journalctl -u tmo-gunicorn -n 50 --no-pager` y vuelve a ejecutar `verificar_agente`.

El [M5StickS3 portátil](../IoT/M5StickS3.md) usa esta misma instalación mediante HTTPS. Su guía también describe cómo preparar una red de exposición sin internet.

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
