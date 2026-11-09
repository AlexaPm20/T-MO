#!/usr/bin/env bash
# Respaldo de TMO: pg_dump de gestion_equipos + carpeta media.
# Guarda 7 días en ~/respaldos/tmo y, si rclone tiene el remoto "gdrive-tmo" (o "gdrive"), sube a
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

# Cada proyecto usa su propia cuenta de Drive (remoto gdrive-tmo); si no existe, el común gdrive.
remoto=""
if command -v rclone >/dev/null; then
  for r in gdrive-tmo gdrive; do rclone listremotes | grep -qx "$r:" && { remoto="$r"; break; }; done
fi
if [[ -n "$remoto" ]]; then
  # Al arrancar sin red (o con un corte), reintenta durante unos 10 minutos.
  for intento in $(seq 10); do
    rclone copy "$destino" "$remoto:servidor/tmo" --max-age 2d && break
    (( intento < 10 )) || { echo "No se pudo subir a Google Drive"; exit 1; }
    echo "Sin acceso a Google Drive; reintento en 60 s ($intento/10)"; sleep 60
  done
  rclone delete "$remoto:servidor/tmo" --min-age 30d || true
  echo "Copiado a Google Drive: $remoto:servidor/tmo"
fi
