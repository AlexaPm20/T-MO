#!/usr/bin/env bash
# Restaura TMO (base gestion_equipos + carpeta media) desde una carpeta con respaldos:
# ~/traspaso (tmo.dump y tmo_media.tar.gz) o ~/respaldos/tmo (toma los más recientes).
# Solo restaura en una base vacía, antes de deploy/instalar.sh.
# Uso, desde la carpeta del proyecto:  bash deploy/restaurar.sh ~/traspaso
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
origen="${1:?Uso: bash deploy/restaurar.sh <carpeta con los respaldos>}"
contenedor="${TMO_CONTENEDOR:-gestion_equipos_db}"
reciente() { ls -t "$origen"/$1 2>/dev/null | head -1 || true; }
dump="$(reciente 'tmo*.dump')"
media="$(reciente 'tmo_media*.tar.gz')"
[[ -n "$dump" ]] || { echo "No hay tmo*.dump en $origen"; exit 1; }
[[ -f "$raiz/Backend/.env" ]] || { echo "Falta Backend/.env: corre antes bash deploy/configurar_env.sh"; exit 1; }

# Una base recién creada arranca un servidor temporal para inicializarse, lo apaga y arranca el
# definitivo; el healthcheck ya pasa con el temporal. Se espera al mensaje del arranque definitivo.
listo() {
  local i
  for i in $(seq 60); do
    docker logs "$1" 2>&1 | grep -qE 'init process complete; ready for start up|Skipping initialization' \
      && docker exec "$1" pg_isready -q && return 0
    sleep 2
  done
  echo "$1 no terminó de arrancar"; exit 1
}
sql() { docker exec "$contenedor" sh -c 'psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"' _ "$1"; }

[[ -n "${TMO_SIN_COMPOSE:-}" ]] || (cd "$raiz/Backend" && docker compose up -d --wait)
listo "$contenedor"
tablas="$(sql "select count(*) from information_schema.tables where table_schema = 'public'")"
if [[ "$tablas" != 0 ]]; then
  echo "La base ya tiene $tablas tablas; no se restaura encima."
  echo "Para empezar de cero (borra la base):  cd Backend && docker compose down -v && cd .."
  exit 1
fi

echo "Restaurando $(basename "$dump")…"
docker exec -i "$contenedor" sh -c \
  'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$dump"
echo "Tablas restauradas: $(sql "select count(*) from information_schema.tables where table_schema = 'public'")"

if [[ -n "$media" ]]; then
  tar -xzf "$media" -C "$raiz/Backend"
  echo "Media restaurada desde $(basename "$media")"
fi
echo "Listo. Sigue con: bash deploy/instalar.sh"
