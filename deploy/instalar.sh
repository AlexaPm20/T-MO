#!/usr/bin/env bash
# Instala o actualiza TMO en el servidor. Se puede repetir sin romper nada.
# Requisitos: Docker, uv, nvm (Node 22), Caddy y Backend/.env (ver deploy/backend.env.ejemplo).
# Uso, desde la carpeta del proyecto:  bash deploy/instalar.sh
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
usuario="$(id -un)"
paso() { printf '\n== %s\n' "$1"; }

# Mientras dura la instalación, Tmo-T AI no manda trabajo a la IA y el chat atiende en modo limitado
touch "$raiz/Backend/.ia_pausada"
trap 'rm -f "$raiz/Backend/.ia_pausada"' EXIT

[[ -f "$raiz/Backend/.env" ]] || { echo "Falta Backend/.env: corre bash deploy/configurar_env.sh"; exit 1; }
if grep -qE '^VITE_API_URL=.+' "$raiz/Frontend/.env" 2>/dev/null; then
  echo "Frontend/.env tiene VITE_API_URL con valor; en el servidor debe ir vacío (mismo origen)."; exit 1
fi

# Director autoritativo de la oficina. El controlador arranca una instancia por proyecto; todas usan el mismo motor.
paso "Configurando oficinas autoritativas por proyecto"
if grep -q '^OFICINA_DIRECTOR=' "$raiz/Backend/.env"; then
  sed -i 's/^OFICINA_DIRECTOR=.*/OFICINA_DIRECTOR=servidor/' "$raiz/Backend/.env"
else
  printf '\nOFICINA_DIRECTOR=servidor\n' >> "$raiz/Backend/.env"
fi
if grep -q '^OFICINA_CONTROL_URL=' "$raiz/Backend/.env"; then
  sed -i 's#^OFICINA_CONTROL_URL=.*#OFICINA_CONTROL_URL=http://127.0.0.1:8011/#' "$raiz/Backend/.env"
else
  printf 'OFICINA_CONTROL_URL=http://127.0.0.1:8011/\n' >> "$raiz/Backend/.env"
fi
token_oficina="$(sed -n 's/^OFICINA_SIM_TOKEN=//p' "$raiz/Backend/.env" | tail -1)"
if [[ -z "$token_oficina" ]]; then
  token_oficina="$(openssl rand -hex 32)"
  printf 'OFICINA_SIM_TOKEN=%s\n' "$token_oficina" >> "$raiz/Backend/.env"
fi
sudo install -d -m 750 /etc/tmo
printf 'TMO_API_BASE=http://127.0.0.1:8080/api/\nTMO_OFICINA_TOKEN=%s\nTMO_OFICINA_CONTROL_PORT=8011\nTMO_OFICINA_BASE_PORT=8100\nTMO_OFICINA_IDLE_MS=300000\n' \
  "$token_oficina" | sudo tee /etc/tmo/oficina-control.env >/dev/null
sudo chmod 600 /etc/tmo/oficina-control.env

# Los recordatorios ya no van por timer (corría cada minuto): ahora es un servicio que duerme hasta el próximo aviso.
# Se apaga lo primero: si el timer viejo disparara durante la instalación, su unidad oneshot correría el vigilante
# nuevo (que no termina) y quedaría «activating» hasta reinstalar la unidad.
if [[ -e /etc/systemd/system/tmo-recordatorios.timer ]]; then
  paso "Quitando el timer viejo de recordatorios (pide sudo)"
  sudo systemctl disable --now tmo-recordatorios.timer 2>/dev/null || true
  grep -q '^Type=oneshot' /etc/systemd/system/tmo-recordatorios.service 2>/dev/null && sudo systemctl stop tmo-recordatorios.service
  sudo rm -f /etc/systemd/system/tmo-recordatorios.timer
  sudo systemctl daemon-reload
fi

paso "Base de datos y convertidor de documentos (Docker)"
(cd "$raiz/Backend" && docker compose up -d --build --wait)
mkdir -p "$raiz/Backend/privado/pdf"

paso "Backend: entorno de Python 3.12 y dependencias"
cd "$raiz/Backend"
[[ -x .venv/bin/python ]] || uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python manage.py check
.venv/bin/python manage.py migrate --noinput
# Al pasar todas las oficinas al director de servidor se reinicia una sola vez su estado; después cada
# instancia conserva su escena dormida al apagarse y los despliegues siguientes no la borran.
if [[ ! -e /etc/tmo/oficina-multiproyecto-reset ]]; then
  .venv/bin/python manage.py limpiar_escena_oficina --reset
  sudo touch /etc/tmo/oficina-multiproyecto-reset
else
  .venv/bin/python manage.py limpiar_escena_oficina
fi
.venv/bin/python manage.py collectstatic --noinput
mkdir -p media

paso "Frontend: dependencias y build de producción"
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[[ -s "$NVM_DIR/nvm.sh" ]] && . "$NVM_DIR/nvm.sh"
cd "$raiz/Frontend"
# npm ci va siempre: el servidor de la oficina usa las dependencias del frontend
npm ci --no-audit --no-fund
# Con TMO_SIN_WEB=1 la web ya llegó compilada a Frontend/dist (el despliegue automático la compila en el
# equipo de compilación y la copia), así el servidor no compite con la API mientras compila.
if [[ "${TMO_SIN_WEB:-}" == 1 ]]; then
  [[ -f dist/index.html ]] || { echo "TMO_SIN_WEB=1 pero falta Frontend/dist/index.html"; exit 1; }
  echo "Web ya compilada: se usa Frontend/dist tal cual"
else
  NODE_OPTIONS=--max-old-space-size=1536 npm run build
fi

paso "Caddy y servicios de systemd (pide sudo)"
# Clave del puente de Tmo-T AI (el ESP32 que lleva las peticiones a la IA local); sin ella la ruta /puente-ia/
# queda cerrada con una clave al azar.
puente="$(sed -n 's/^IA_PUENTE_CLAVE=//p' "$raiz/Backend/.env")"
clave_caddy="${puente:-$(openssl rand -hex 24)}"
plantilla() { sed -e "s#__RAIZ__#$raiz#g" -e "s#__USUARIO__#$usuario#g" -e "s#__PUENTE_CLAVE__#$clave_caddy#g" "$raiz/deploy/$1" | sudo tee "$2" >/dev/null; }
sudo install -d /etc/caddy/sitios
if ! grep -q 'import /etc/caddy/sitios/\*.caddy' /etc/caddy/Caddyfile 2>/dev/null; then
  printf '{\n\tauto_https off\n}\n\nimport /etc/caddy/sitios/*.caddy\n' | sudo tee /etc/caddy/Caddyfile >/dev/null
fi
plantilla tmo.caddy /etc/caddy/sitios/tmo.caddy
plantilla tmo-gunicorn.service /etc/systemd/system/tmo-gunicorn.service
plantilla tmo-respaldo.service /etc/systemd/system/tmo-respaldo.service
plantilla tmo-respaldo.timer /etc/systemd/system/tmo-respaldo.timer
plantilla tmo-recordatorios.service /etc/systemd/system/tmo-recordatorios.service
plantilla tmo-notificaciones.service /etc/systemd/system/tmo-notificaciones.service
plantilla tmo-notificaciones.timer /etc/systemd/system/tmo-notificaciones.timer
plantilla tmo-avisos.service /etc/systemd/system/tmo-avisos.service
plantilla tmo-avisos.timer /etc/systemd/system/tmo-avisos.timer
plantilla tmo-eventos.service /etc/systemd/system/tmo-eventos.service
plantilla tmo-evidencias.service /etc/systemd/system/tmo-evidencias.service
plantilla tmo-evidencias.timer /etc/systemd/system/tmo-evidencias.timer
plantilla tmo-oficina-control.service /etc/systemd/system/tmo-oficina-control.service
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl daemon-reload
# El servicio antiguo de un solo proyecto no debe seguir publicando: ahora hay una instancia por proyecto.
sudo systemctl disable --now tmo-oficina.service 2>/dev/null || true
sudo systemctl enable tmo-gunicorn tmo-recordatorios tmo-eventos tmo-oficina-control caddy tmo-evidencias.timer \
  tmo-notificaciones.timer tmo-avisos.timer
sudo systemctl start tmo-evidencias.timer tmo-notificaciones.timer tmo-avisos.timer
sudo systemctl restart tmo-gunicorn tmo-recordatorios tmo-eventos
sudo systemctl restart tmo-oficina-control
# El controlador debe quedar vivo antes de dar por buena la instalación.
for intento in 1 2 3 4 5; do
  if curl -fsS http://127.0.0.1:8011/salud >/dev/null 2>&1; then
    echo "Controlador de oficinas: OK"
    break
  fi
  if [[ "$intento" == 5 ]]; then
    echo "Controlador de oficinas no respondió; revisar journalctl -u tmo-oficina-control"
    sudo journalctl -u tmo-oficina-control -n 30 --no-pager || true
    exit 1
  fi
  sleep 2
done
# Respaldo local solo si no lo hace un equipo aparte: con /etc/tmo-respaldo-remoto presente
# (deploy/README.md, «Respaldos») el timer local queda apagado y no se duplican las copias.
if [[ -e /etc/tmo-respaldo-remoto ]]; then
  sudo systemctl disable --now tmo-respaldo.timer 2>/dev/null || true
else
  sudo systemctl enable --now tmo-respaldo.timer
fi
# Caddy 2.6 de Debian a veces truena al recargar («panic: context: internal error: missing cancel
# error»): el proceso muere, la unidad se queda en «reloading» y `systemctl reload` espera para
# siempre. Por eso el reload tiene tiempo máximo y, si falla o Caddy no queda respondiendo, se reinicia.
recargar_caddy() {
  if sudo timeout 30 systemctl reload caddy && sleep 2 && systemctl is-active --quiet caddy \
    && curl -fsS -o /dev/null -m 5 http://127.0.0.1:2019/config/; then
    return 0
  fi
  echo "Caddy no se recargó bien: se reinicia" >&2
  sudo systemctl restart caddy
}
recargar_caddy
sudo systemctl is-active caddy >/dev/null

paso "Comprobación"
sleep 3
curl -fsS -o /dev/null http://127.0.0.1:8080/ && echo "Web: OK"
curl -fsS -o /dev/null http://127.0.0.1:8080/api/schema/ && echo "API: OK"
echo "TMO listo en http://127.0.0.1:8080 (público en https://tmo.<tailnet>.ts.net con: sudo tailscale funnel --bg 8080)"
