# Servidor de TMO

TMO corre en una laptop con Debian 13 (el **servidor**, `lenovo`: Intel Core i5-12450H, 8 GB de
RAM y NVMe de 512 GB). Se publica en internet con Tailscale Funnel, sin dominio ni puertos
abiertos en el router, así que se llega desde cualquier red. Un segundo equipo de la misma
tailnet (el **equipo de respaldo**, `asus`) no atiende usuarios: hace los respaldos, la prueba
de restauración mensual y vigila el servidor desde fuera.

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
2. Entra al servidor:

   ```bash
   ssh adminlenovo@100.107.247.90
   ```

   El equipo de respaldo es `ssh adminasus@100.65.53.53` (solo hace falta para revisar respaldos).

SSH entra con llave o contraseña y **solo por Tailscale**: el firewall cierra todo lo que llega de
la red de la casa, así que `ssh <usuario>@<IP local>` ya no funciona. `root` no puede entrar por SSH.

## Cómo está armado

- El servidor está en la tailnet como `tmo` y publica TMO con
  `sudo tailscale funnel --bg 8080` (puerto 443 → Caddy en `127.0.0.1:8080`). La dirección
  pública sigue siendo https://tmo.tailb3f7d8.ts.net.
- Caddy (`tmo.caddy`) sirve la web compilada y `/media`, y pasa `/api` a gunicorn
  (`127.0.0.1:8000`, servicio `tmo-gunicorn`).
- La landing pública (https://info-tmo.tailb3f7d8.ts.net) son los archivos estáticos de `Landing/`, que el mismo
  `tmo.caddy` sirve en `127.0.0.1:8085` (sin build; cada deploy publica lo que haya en `main`). Esa dirección es otro
  nodo de la tailnet, `info-tmo`: un contenedor `tailscale/tailscale` en modo userspace con la red del host, que no toca
  el Tailscale del servidor y hace Funnel 443 → `127.0.0.1:8085` (`TS_SERVE_CONFIG` con `AllowFunnel`). Se da de alta una
  sola vez con una auth key de Tailscale; su estado queda en un volumen de Docker.
- `tmo-recordatorios` (servicio persistente, `manage.py enviar_recordatorios`) manda los avisos de
  reuniones (1 día, 1 hora y 15 minutos antes) con notificación in-app y, a los 15 minutos,
  correo con el link de Meet. Arranca Django una vez, calcula el próximo aviso pendiente y duerme
  hasta esa hora; escucha el canal `tmo_recordatorios` de PostgreSQL, al que los triggers de
  `basedatos/sql/0016_recordatorios_notify.sql` avisan cuando una reunión se crea, borra,
  reprograma, aprueba o rechaza, y entonces recalcula. Sin cambios no consulta nada (como mucho
  revisa cada 15 minutos, `--tope`). Antes de mandar vuelve a validar la reunión y la marca de
  enviado (`RECORDATORIO_REUNION`), así que nada sale dos veces; solo avisa a participantes
  activos. Si la base se cae, reintenta con espera creciente. Corre con prioridad baja (`Nice=10`,
  `CPUWeight=20`, `MemoryMax=256M`). Su registro: `journalctl -u tmo-recordatorios`. Para probar
  a mano: `manage.py enviar_recordatorios --una-vez` (una pasada y termina). Las reuniones virtuales crean su evento (y su link) en el
  calendario de Google de `tmo.avisos@gmail.com` (`GOOGLE_*` del `.env`; se autoriza con
  `manage.py autorizar_google`).
- `tmo-evidencias.timer` corre todos los días a las 12:30 `manage.py recordar_evidencias`: avisa en la
  aplicación a quien reportó un incidente y a los líderes del proyecto si todavía falta la evidencia. No repite el
  aviso el mismo día (`Incidente.ultimo_recordatorio`) y deja de recordar cuando la evidencia ya está subida.
- Archivos subidos (`POST /api/archivos/`): en producción `CLOUDINARY_URL` está vacía, así que
  se guardan en `Backend/media/` (los sirve Caddy en `/media`) y entran en el respaldo diario.
- Los PDF de los documentos Word los genera **Gotenberg** con LibreOffice (contenedor
  `tmo_convertidor`, solo en `127.0.0.1:3010`, tope de 1 GB de RAM). `instalar.sh` lo construye y
  levanta con la base. El PDF se guarda en `Backend/privado/pdf/`, que no se respalda porque se
  regenera solo cuando cambia el Word.
- La base `gestion_equipos` corre en Docker (`Backend/docker-compose.yml`, contenedor
  `gestion_equipos_db`). La respalda el equipo de respaldo ([Respaldos](#respaldos));
  `tmo-respaldo.timer` (respaldo local de `respaldar.sh`, a las 03:30) se instala pero queda **deshabilitado** en el
  servidor: `instalar.sh` lo apaga mientras exista `/etc/tmo-respaldo-remoto` (`sudo touch /etc/tmo-respaldo-remoto`;
  sin ese archivo lo enciende, para un servidor sin equipo de respaldo).
- Tmo-T AI usa el Ollama del servidor (`127.0.0.1:11434`, compartido con otros servicios del
  servidor; en producción `IA_MODELO=qwen3:4b-instruct`, `IA_CONTEXTO=2048`, `IA_HILOS=3`, iguales a los del otro
  servicio para que Ollama no recargue el modelo) a través del ESP32 puente. Caddy abre `/puente-ia/` solo
  con la cabecera `X-Puente-Clave` (`IA_PUENTE_CLAVE` de `Backend/.env`). Sin el ESP consultando, el chat web atiende
  sin IA las consultas conocidas y atajos. Firmware y pasos para cargarlo en `IoT/README.md`.
- El servidor no se suspende con la tapa cerrada ni por inactividad; solo en su descanso diario
  (ver abajo). Va por Wi-Fi (NetworkManager, con redes de respaldo), tiene
  tope de carga en la batería y, sin corriente y con poca batería, se apaga en orden. La pantalla
  interna queda apagada (`pantalla-apagada.service`; `systemctl stop` la enciende) y
  `termica-servidor.service` limita el procesador para evitar los arranques del ventilador
  (`sudo systemctl disable --now termica-servidor` lo quita).
- **Cable directo entre los dos equipos:** un adaptador USB-Ethernet del servidor
  (`enlace-asus`, `10.77.77.1/30`) va por cable al equipo de respaldo (`enlace-lenovo`,
  `10.77.77.2/30`). Tailscale lo usa solo (~2 ms). El equipo de respaldo no tiene Wi-Fi: sale a internet por este
  cable a través del servidor, así que se queda sin red si el cable se desconecta o el servidor descansa. ufw no deja
  entrar nada directo por el cable, solo Tailscale.
- Firewall `ufw` en el servidor y en el equipo de respaldo: niega todo lo entrante, también desde
  la red de la casa, salvo Tailscale (`tailscale0` y el puerto `41641/udp` de sus conexiones
  directas). El Funnel no necesita puertos abiertos porque sale desde el servidor. Además:
  `fail2ban` para SSH, actualizaciones de seguridad automáticas y `auditd`. El servidor instala
  además todas las actualizaciones en su descanso diario; el equipo de respaldo se actualiza a mano.

## Descanso diario del servidor

De 06:00 a 12:00 el servidor descansa (`descanso-lenovo.timer` → `/usr/local/sbin/descanso-lenovo`,
fuera del repo; registro en `/var/log/descanso-lenovo.log`):

1. A las 06:00 corre `apt update` y `apt upgrade`. Si hay un despliegue en curso, no descansa ese día.
2. Si se instaló algo, se reinicia; al arrancar, `descanso-lenovo-arranque.service` espera a que
   todos los servicios respondan.
3. Se suspende (s2idle, con `rtcwake`) y despierta solo a las 12:00.

En ese horario TMO no responde y no se debe desplegar. El vigilante no revisa de 06:00 a 12:10
si el servidor no contesta.

- **Despertarlo antes:** el botón de encendido, o desde el equipo de respaldo `despertar-lenovo`
  (paquete mágico por el cable directo).
- **Saltar el descanso:** `sudo touch /etc/descanso-lenovo.desactivado` (borrarlo lo reactiva).

## Avisos y vigilancia

- **Vigilante externo** (`vigia`, en el equipo de respaldo, fuera del repo; timer cada 60 s):
  como corre en otro equipo, avisa aunque el servidor esté caído o sin red. Revisa la web y la API
  públicas, `tmo-gunicorn`, `tmo-recordatorios` (activo y sin reinicios en bucle),
  `gestion_equipos_db`, Ollama, la edad del último respaldo (< 26 h) y del último zip semanal en
  Drive (< 8 días), el certificado HTTPS, el
  espacio en Drive y el propio servidor (responde, disco, memoria, temperatura, batería). Un fallo
  cuenta tras 2 revisiones seguidas. Manda por correo, a la responsable del proyecto, «Falla»,
  «Sigue fallando» cada hora mientras dure y «Resuelto», y a las 08:00 un resumen del día anterior.
  Envía con la cuenta de avisos del proyecto (copia del SMTP de `Backend/.env` en el equipo de
  respaldo, permiso 600); el destinatario está en su configuración, fuera del repo. Sin internet,
  los correos esperan en cola. `vigia --prueba` muestra lo que mandaría sin enviar nada.
- En el servidor, `/usr/local/bin/hostpanel-avisos` (fuera del repo) avisa a `tmo.avisos@gmail.com`
  de lo del equipo (Tailscale, Caddy, corriente, red) cuando cambia de estado.
- **Panel del servidor**, HostProjects (https://hostprojects.tailb3f7d8.ts.net; fuera del repo, solo se abre por
  Tailscale y se actualiza cada minuto). La cuenta `admintmo` ve lo de TMO y los dos equipos, con su consola (pide la
  contraseña del equipo), y puede poner en mantenimiento las direcciones de TMO; no puede instalar, reiniciar ni apagar. Muestra el estado de TMO (su dirección pública, `tmo-gunicorn`, `gestion_equipos_db`, personas conectadas
  y peticiones del día, contadas con el `/latido` que manda la web y la bitácora JSON
  de Caddy), el respaldo del día y el último zip semanal en Drive, los trabajos en curso y el
  estado del equipo de respaldo. En la terminal del servidor, `estadoServer.sh` muestra lo mismo
  (`--resumen`; al entrar por SSH, un resumen corto).

## Modo mantenimiento

El panel del servidor (interruptores de «Dominios», en la página de TMO) puede poner el sitio o la landing en mantenimiento sin apagar nada: crea
`/etc/caddy/mantenimiento/tmo.tailb3f7d8.ts.net.caddy` (sitio) o `info-tmo.tailb3f7d8.ts.net.caddy` (landing) y recarga Caddy.
`deploy/tmo.caddy` los importa con un comodín antes de todo lo demás; sin archivo no hace nada y un despliegue no los toca. Con el
archivo, ese dominio contesta **503** con una página de mantenimiento (la API en JSON; ambas con la cabecera `X-Mantenimiento: 1`).
Las pruebas locales (`127.0.0.1:8080`) no pasan por el nombre del dominio, así que siguen viendo el sitio real. `vigia.yml` y el
panel tratan un 503 con esa cabecera como «en mantenimiento a propósito», no como falla. Quitarlo a mano: borrar el archivo y
`sudo systemctl reload caddy`.

Quien ya tiene abierta la web ve una alerta que bloquea la pantalla y solo se puede aceptar: al hacerlo, la página se recarga.

**Durante un despliegue** el sitio muestra esa misma página unos 20 a 30 segundos y se recarga sola cada 10 s hasta que
vuelve; la landing no se interrumpe. Lo hace `con-mantenimiento` (en el servidor, `/usr/local/bin`, fuera del repo): pone la
página, coloca la web nueva, instala y la quita cuando la API contesta, salga bien o mal. Si el despliegue se corta, la página
se quita sola a los 15 minutos o al arrancar el servidor. No quita el mantenimiento puesto desde el panel.

## Operación

Todos desde el servidor (`ssh adminlenovo@100.107.247.90`), en `/var/www/html/Tmo` (rama `main`):

- Desplegar: es automático al subir a `dev` ([integración continua](../docs/integracion-continua.md)). A mano,
  `desplegar-tmo` en el equipo de respaldo; si ese equipo no está, en el servidor
  `git pull --ff-only origin main && con-mantenimiento tmo bash deploy/instalar.sh`. Mejor dentro de `tmux` y con
  `umask 022`, y fuera del descanso diario (06:00 a 12:10).
- `systemctl status tmo-gunicorn tmo-recordatorios caddy --no-pager` — estado de los servicios.
- `journalctl -u tmo-recordatorios -n 50 --no-pager` — últimos recordatorios enviados.
- `journalctl -u tmo-gunicorn -n 50 --no-pager` — últimos mensajes de la API.
- `tailscale funnel status` — qué está publicado.
- `sudo ufw status verbose` — reglas del firewall.
- `bash deploy/respaldar.sh` — respaldo local inmediato en `~/respaldos/tmo` y en Drive
  (`gdrive-tmo:servidor/tmo`); solo hace falta si el equipo de respaldo no está.

## Respaldos

Los hace el equipo de respaldo, que saca los datos del servidor por SSH (Tailscale) sin
guardar nada allá. Sus scripts viven fuera del repo (`/usr/local/bin`, con copia en el equipo de
administración). Estos son los únicos respaldos: el servidor no respalda por su cuenta.

- **Diario** — `respaldo-tmo-remoto.timer` (23:00, para guardar lo del día): `pg_dump -Fc` de
  `gestion_equipos` y la carpeta `Backend/media`, con los mismos nombres que `respaldar.sh`
  (`tmo_<fecha>.dump`, `tmo_media_<fecha>.tar.gz`), así que `restaurar.sh` sirve igual. Se
  guardan 10 días en `~/respaldos/tmo` del equipo de respaldo; no se suben a Drive. Reintenta si
  la conexión entre equipos falla.
- **Semanal** — `respaldo-tmo-semanal.timer` (lunes 00:45): junta la semana que terminó en
  `tmo_semana_<lunes>_al_<domingo>.zip`, con una carpeta por día (`lunes/` … `domingo/`) y
  `CONTENIDO.txt`. De cada día entra solo su último respaldo. La base entra completa todos los
  días; `media` entra completa el primer día y después solo si cambió. Si no cambió, la carpeta
  del día lleva una nota `media - igual que <día>.txt` con el archivo que hay que usar.
  El zip se comprueba, se guarda en `~/respaldos/tmo-semanal` y se sube a Google Drive
  (`gdrive-tmo:servidor/tmo/semanal`), verificado con `rclone check`. Se guardan unas 5 semanas
  en los dos lados. Así, Drive puede ir hasta una semana atrás del servidor.
- **Restaurar un día desde el zip:** de la carpeta del día se toma el `.dump`; el tar de `media` es
  el de esa carpeta o el de la carpeta que diga su nota (la tabla de `CONTENIDO.txt` lo indica
  para cada día). Se juntan en `~/traspaso` y se corre `bash deploy/restaurar.sh ~/traspaso`.
- `prueba-restauracion-tmo-remoto.timer` (primer domingo del mes, 05:15): restaura el último
  volcado en un PostgreSQL temporal sin red, cuenta tablas, vistas, funciones, procedimientos y
  triggers, los compara con producción (solo lectura), revisa el tar de media y que el último zip
  semanal esté completo y en Drive. Manda el resultado a la cuenta de avisos del proyecto.
- Si un respaldo o una prueba falla, llega un correo con las últimas líneas de su bitácora (como
  mucho uno por hora).

En el equipo de respaldo: `sudo systemctl start respaldo-tmo-remoto` (respaldo inmediato),
`sudo systemctl start respaldo-tmo-semanal` (zip de la semana pasada),
`prueba-restauracion-tmo` (prueba inmediata) y
`journalctl -u respaldo-tmo-remoto -n 50 --no-pager` (último resultado).

## Instalación desde cero

Sistema del servidor (Debian 13 sin escritorio): usuario administrador con `sudo` en los grupos
`docker` y `systemd-journal`, zona horaria `America/Tijuana`, NetworkManager con IP fija (si el
instalador dejó el Wi-Fi en `/etc/network/interfaces` con su propio cliente DHCP, quitarlo de ahí
y enmascarar ese cliente), sin suspensión (`systemctl mask sleep.target suspend.target
hibernate.target hybrid-sleep.target` y `HandleLidSwitch=ignore` en logind), Docker, uv, nvm,
Caddy y rclone. `uv` se instala en `~/.local/bin`, que las sesiones de tmux abiertas por SSH no cargan:
enlázalo con `sudo ln -sf ~/.local/bin/uv ~/.local/bin/uvx /usr/local/bin/` o `instalar.sh` falla con
«uv: orden no encontrada». Instala Tailscale, autoriza las llaves SSH y prueba entrar por Tailscale antes
de activar ufw (`ufw default deny incoming`, `ufw allow in on tailscale0`,
`ufw allow 41641/udp`, `ufw enable`).

Luego, en `/var/www/html/Tmo` (rama `main`):

1. `bash deploy/configurar_env.sh` — crea `Backend/.env`; pide la contraseña de aplicación de Gmail.
2. Copia los respaldos a `~/traspaso` y corre `bash deploy/restaurar.sh ~/traspaso`.
3. `bash deploy/instalar.sh` — dependencias, migraciones, build de la web, Caddy y servicios.
4. `cd Backend && .venv/bin/python manage.py cambiar_claves_demo` — cambia las contraseñas demo.
   Para la consola del agente (`/consola`): `.venv/bin/python manage.py admin_agente <correo>`.
5. `sudo tailscale up --hostname=tmo` y `sudo tailscale funnel --bg 8080`.
6. Deshabilita el respaldo local (`sudo systemctl disable --now tmo-respaldo.timer`) y, en el
   equipo de respaldo, crea el remoto `rclone config create gdrive-tmo drive scope=drive.file` e
   instala los scripts y timers de respaldo (diario y semanal) y prueba de restauración desde la
   copia del equipo de administración. El descanso diario (`descanso-lenovo` y sus unidades) también
   se instala desde esa copia. Sin equipo de respaldo, deja `tmo-respaldo.timer` habilitado y crea el remoto
   en el servidor.

| Archivo | Para qué |
| --- | --- |
| `instalar.sh`, `desplegar.sh` | Instalar o actualizar |
| `restaurar.sh`, `respaldar.sh` | Restaurar desde respaldos y respaldar |
| `configurar_env.sh`, `backend.env.ejemplo` | Generar `Backend/.env` de producción |
| `tmo.caddy` | Configuración de Caddy |
| `*.service`, `*.timer` | Servicios y tareas de systemd |
