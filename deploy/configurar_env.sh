#!/usr/bin/env bash
# Crea Backend/.env de producción a partir de deploy/backend.env.ejemplo.
# Genera DJANGO_SECRET_KEY y DB_PASSWORD; pide la contraseña de aplicación de Gmail
# (y la URL de Tailscale y el Gmail si la plantilla aún no los trae).
# Uso, desde la carpeta del proyecto:  bash deploy/configurar_env.sh
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
plantilla="$raiz/deploy/backend.env.ejemplo"
destino="$raiz/Backend/.env"
[[ -f "$destino" ]] && { echo "Ya existe Backend/.env; actualiza solo las variables necesarias, conservando las claves existentes."; exit 1; }

clave() { python3 -c 'import secrets; print(secrets.token_urlsafe(50))'; }
url="" gmail=""
if grep -q 'TU-TAILNET.ts.net' "$plantilla"; then
  read -rp "Nombre del tailnet (ej. tail1234ab.ts.net): " url
fi
if grep -q 'tu_cuenta@gmail.com' "$plantilla"; then
  read -rp "Cuenta de Gmail que envía los correos: " gmail
fi
read -rsp "Contraseña de aplicación de Gmail (16 letras): " app; echo
app="${app// /}"
[[ ${#app} -eq 16 ]] || echo "Aviso: la contraseña de aplicación suele tener 16 letras (tiene ${#app})."

umask 077
sed -e "s#TU-TAILNET.ts.net#${url:-TU-TAILNET.ts.net}#g" \
    -e "s#tu_cuenta@gmail.com#${gmail:-tu_cuenta@gmail.com}#g" \
    -e "s#^DJANGO_SECRET_KEY=.*#DJANGO_SECRET_KEY=$(clave)#" \
    -e "s#^DB_PASSWORD=.*#DB_PASSWORD=$(clave)#" \
    -e "s#^IA_PUENTE_CLAVE=.*#IA_PUENTE_CLAVE=$(clave)#" \
    -e "s#^EMAIL_HOST_PASSWORD=.*#EMAIL_HOST_PASSWORD=$app#" \
    "$plantilla" > "$destino"
echo "Backend/.env creado. Revisa las opciones localmente antes de instalar."
