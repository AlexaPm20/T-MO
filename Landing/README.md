# Portada de T'MO

Página pública de presentación de T'MO. Es HTML, CSS y JavaScript sin compilación: no usa npm, frameworks, CDN ni
peticiones a otros dominios. Se puede abrir con cualquier servidor de archivos estáticos.

## Verla en local

Desde la raíz del repositorio:

```bash
python3 -m http.server 8098 -d Landing
```

Abre `http://127.0.0.1:8098/`.

## Estructura

| Ruta | Qué contiene |
| --- | --- |
| `index.html` | Contenido, metadatos, favicons y las ilustraciones SVG en línea. |
| `en/index.html` | Versión en inglés: el mismo contenido traducido; usa los estilos, scripts y medios de la raíz con `../`. |
| `estilos.css` | Tokens de color de la aplicación, escala tipográfica propia de la portada y todos los estilos. |
| `tema.js` | Script síncrono del `<head>`: aplica `data-tema` antes del primer pintado. |
| `landing.js` | Módulo ES con el menú móvil, el botón de tema, las pestañas y las entradas al hacer scroll. |
| `fuentes/` | Plus Jakarta Sans 400, 500, 600, 700 y 800 en WOFF2, servida desde el propio sitio. |
| `medios/logos/` | Logotipo claro y oscuro, isotipo y favicons de la aplicación. |
| `medios/capturas/` | Capturas reales de la aplicación en claro y oscuro, en dos anchos. |
| `medios/compartir.png` | Imagen de Open Graph de 1200 × 630. |

El flujo de Tmo-T AI es una lista en HTML y las capas de tecnología están dibujadas en SVG dentro de `index.html`
para que usen los mismos tokens de color que el resto de la página en ambos temas.

## Tema

Sin preferencia guardada la página sigue al sistema (`prefers-color-scheme`). El botón de la barra cambia entre claro y
oscuro y guarda la elección en `localStorage` con la clave `tmo-tema` (`claro` o `oscuro`). El script `tema.js` lee esa
clave y escribe `data-tema` en `<html>` antes de pintar, así que al recargar no hay destello.

Las capturas tienen una versión para cada tema; el CSS muestra la que corresponde a `data-tema` sin recargar.

## Capturas

Los nombres son un contrato con `index.html`: `medios/capturas/{claro,oscuro}/<modulo>-{1440,720}.webp`, con `modulo`
en `dashboard`, `actividades`, `calendario`, `documentos`, `minutas`, `incidentes`, `presupuesto`, `notificaciones`,
`agente` y `oficina`.

### Regenerar capturas

Con la base y el backend local de T'MO arriba, abre Vite en el puerto `5181` apuntando a ese backend:

```bash
cd Frontend
BACKEND_URL=http://localhost:8010 npx vite --port 5181 --strictPort
```

En otra terminal, desde la raíz del repositorio:

```bash
node scripts/capturas_landing.mjs
```

`BACKEND_URL` es la dirección del backend local de T'MO; el ejemplo `http://localhost:8010` es el puerto que usa esta
máquina. El encabezado del script describe el resto de los requisitos y la cuenta de demostración. Entra con esa cuenta,
captura cada pantalla en los dos temas y convierte los PNG a WebP en los dos anchos. No se versionan PNG de capturas
dentro de `Landing/`.

La imagen de Open Graph (`medios/compartir.png`, 1200 × 630) se regenera desde la misma portada en claro con:

```bash
node scripts/compartir_landing.mjs
```

## Presupuesto y reglas

- La carga inicial (lo que se pide antes de desplazarse) se mantiene por debajo de 600 KB; la página completa, por
  debajo de 3 MB.
- Las capturas que no están a la vista usan `loading="lazy"`; la del dashboard de la portada es la única con
  `fetchpriority="high"`.
- Los colores salen de los tokens de `Frontend/src/estilos/global.css`; la escala tipográfica propia está definida una
  sola vez como `--t-*` en `estilos.css`.
- Sin JavaScript la página se lee completa: las pestañas de módulos se muestran como una lista de secciones.
- El pie muestra la versión de `Frontend/package.json`; hay que actualizarla cuando cambie la versión del proyecto.

## Idiomas

La portada está en español (`index.html`) y en inglés (`en/index.html`). Un cambio de texto o de estructura se hace
en las dos páginas. El botón ES/EN de la barra (y, en teléfono, el enlace del menú) lleva de una a otra, y
`landing.js` toma el idioma de `<html lang>` para los textos de sus botones. Al publicar una versión, el pie de las
dos páginas lleva el número nuevo («Versión» y «Version»).
