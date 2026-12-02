# Convertidor de documentos: Gotenberg con LibreOffice y las fuentes de T'MO.
# Solo se usa la parte de LibreOffice; las rutas de Chromium se apagan en docker-compose.yml.
FROM gotenberg/gotenberg:8.40.0

USER root

# Equivalentes libres de Calibri, Cambria, Arial y Times (miden igual que las de Word). Debian ya
# trae algunas, pero se declaran aquí para que la imagen no dependa de lo que traiga la base.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        fonts-crosextra-carlito \
        fonts-crosextra-caladea \
        fonts-liberation2 \
    && rm -rf /var/lib/apt/lists/*

# Plus Jakarta Sans: la usan los documentos generados sin Word y los Word que la nombren.
COPY fuentes/ /usr/share/fonts/truetype/plus-jakarta-sans/
RUN fc-cache -f

USER gotenberg
