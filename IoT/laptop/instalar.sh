#!/usr/bin/env bash
# Instala el programa de la laptop de T-MO como servicio de usuario (sin sudo). Se puede repetir.
#
#   bash instalar.sh                 instala o actualiza
#   bash instalar.sh --desinstalar   quita el servicio y el programa
#
# Después, cada Stick con firmware T-MO que se conecte por USB a esta computadora recibe sus redes Wi-Fi de 2.4 GHz.
set -euo pipefail

ORIGEN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DESTINO="$HOME/.local/share/tmo-laptop"
UNIDAD_DIR="$HOME/.config/systemd/user"
UNIDAD="$UNIDAD_DIR/tmo-laptop.service"

if [ "${1:-}" = "--desinstalar" ]; then
  systemctl --user disable --now tmo-laptop.service 2>/dev/null || true
  rm -f "$UNIDAD"
  systemctl --user daemon-reload 2>/dev/null || true
  rm -rf "$DESTINO" "$HOME/.local/state/tmo-laptop"
  echo "Programa de la laptop desinstalado."
  exit 0
fi

command -v python3 >/dev/null || { echo "Falta python3." >&2; exit 1; }
command -v nmcli >/dev/null || echo "Aviso: no se encontró nmcli (NetworkManager); el programa no podrá leer las redes."

mkdir -p "$DESTINO"
install -m 755 "$ORIGEN/tmo_laptop.py" "$DESTINO/tmo_laptop.py"
if [ ! -x "$DESTINO/venv/bin/python" ]; then
  python3 -m venv "$DESTINO/venv"
fi
# mpremote es con lo que se le escriben las redes al Stick por USB
"$DESTINO/venv/bin/python" -m pip install --quiet --upgrade mpremote

mkdir -p "$UNIDAD_DIR"
cat > "$UNIDAD" <<EOF
[Unit]
Description=T-MO: pasa por USB las redes Wi-Fi de esta computadora a los Stick T-MO

[Service]
ExecStart=$DESTINO/venv/bin/python $DESTINO/tmo_laptop.py
Restart=on-failure
RestartSec=30

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable tmo-laptop.service >/dev/null
systemctl --user restart tmo-laptop.service
echo "Listo: tmo-laptop.service está corriendo."
echo "  journalctl --user -u tmo-laptop -f     # ver lo que hace"

if systemctl --user is-active --quiet tmo-stick-wifi.service 2>/dev/null; then
  echo
  echo "Aviso: el servicio viejo tmo-stick-wifi.service (sincronizar_wifi.py) sigue activo y hace lo mismo."
  echo "Cuando confirmes que tmo-laptop funciona, detenlo con:"
  echo "  systemctl --user disable --now tmo-stick-wifi.service"
fi
