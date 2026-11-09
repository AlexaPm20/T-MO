#!/usr/bin/env bash
# Respaldo de TMO: pg_dump de gestion_equipos + carpeta media.
# Guarda 7 días en ~/respaldos/tmo y, si rclone tiene el remoto "gdrive", sube a
# Google Drive (gdrive:servidor/tmo) y borra allá lo de más de 30 días.
# Lo ejecuta el timer tmo-respaldo.timer; a mano:  bash deploy/respaldar.sh
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
destino="$HOME/respaldos/tmo"
fecha="$(date +%F_%H%M)"
mkdir -p "$destino"

docker exec gestion_equipos_db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "$destino/tmo_$fecha.dump"
tar -czf "$destino/tmo_media_$fecha.tar.gz" -C "$raiz/Backend" media
find "$destino" -type f -mtime +7 -delete
echo "Respaldo local: $destino ($fecha)"

if command -v rclone >/dev/null && rclone listremotes | grep -qx 'gdrive:'; then
  rclone copy "$destino" gdrive:servidor/tmo --max-age 2d
  rclone delete gdrive:servidor/tmo --min-age 30d
  echo "Copiado a Google Drive: gdrive:servidor/tmo"
fi
