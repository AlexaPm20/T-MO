# Diseño del frontend — barrido (fases 0 a 4)

**Actualizado:** 3 de diciembre de 2026 · **Versión:** 0.20.1 · **Rama:** `dev`

| Fase | Alcance | Estado |
|---|---|---|
| 0 | Diagnóstico visual | Terminada |
| 1 | Base visual compartida y pantallas críticas (`0ee250a`) | Terminada y desplegada |
| 2 | Plantillas con nombre corto, filtros, Usuarios en móvil, botones de icono, Actividades | Terminada (0.20.1) |
| 2b | Tamaños de selects y separación en Calendario | Terminada (0.20.1) |
| 3 | Bordes iguales en cards y evidencias de Incidentes/Presupuesto | Terminada (0.20.1) |
| 4 | Verificación, lint/build, versión y despliegue | Terminada (0.20.1) |

## Qué quedó (0.20.1)

- **Selects:** una sola regla en `estandar-ui.css`: filtros de 140 a 260 px según su valor, `title` con el texto completo
  (`Selector.jsx`), en ≤560 px cada uno toma el ancho de su valor y pasa a su renglón antes de cortar; en tablas
  (`.celda-selector`) llenan su columna; fechas de filtro con el mismo trato.
- **Historial del agente y Registro de la consola:** componente `componentes/FiltrosPlegables.jsx` (+ `filtros-plegables.css`):
  una fila en escritorio (dos como máximo a 901–1280 px) y, en ≤900 px, buscador visible y panel «Filtros · N» plegable.
- **Usuarios y equipos:** la tabla de personas cabe a 1440 y a ≤1280 px se desplaza dentro de su card con la columna de
  acciones fija y sombra; ícono de invitaciones en la fila del título en móvil.
- **Calendario:** `gap` de `var(--s3)` (escritorio) y `var(--s2)` (≤560 px) entre la barra y el calendario; ícono de
  reuniones visible en móvil.
- **Actividades:** la barra se fuerza a una fila desde 1280 px (antes desbordaba 16 px a 1200).
- **Botones:** solo-icono a 32 px (`.btn.chico[aria-label]:has(> svg)`); Oficina con controles de 40 px (las reglas de 34 px
  de `agente.css` se quitaron).
- **Cards y evidencias:** `.card` y cards propias con `var(--r)`, superficies internas con `var(--r-s)`; `.ticket-cab` hereda
  las esquinas del ticket; se borraron reglas muertas `.evidencia-documento*` / `.evidencia-hoja*`. `.panel-notif` se queda en
  `var(--r-panel)` como las demás capas flotantes.
- **Documentos:** sin permiso de eliminar queda un hueco del mismo tamaño (`.doc-accion-hueco`), así las acciones de todas
  las filas y tarjetas miden igual.
- **Íconos de PDF y Word** en toda la app: `componentes/IconosDocumento.jsx` (`IconoPdf` banda roja «PDF», `IconoWord`
  banda azul «W», colores `--bad-fondo` / `--p-fondo`), usados en Documentos, el visor, Plantillas, `IconoArchivo` de
  `VistaPrevia.jsx` (archivos y evidencias) y la consola.
- **Oficina:** corregida la variable `ultimaCentralVisto` → `ultimoCentralVisto` en `modulos/oficina/motor.js`.

## Verificación hecha

20 rutas × 1440/1200/390 px × claro/oscuro, con líder y miembro: scroll horizontal de página 0, ningún select cortado sin
`title` (y ninguno cortado en las pantallas con filtros), sin controles encimados, sin errores de consola; acciones de
Documentos de igual ancho con y sin «Eliminar»; `oxlint` sin errores (los 17 avisos que quedan ya existían) y build correcto.

## Pendiente

- Borrar la rama remota `pendientes` (su commit ya está en `dev`) cuando Alexa lo confirme.
- Las capturas de la landing (`scripts/capturas_landing.mjs`) son anteriores a 0.20.1; regenerarlas cuando se quiera mostrar
  los íconos y bordes nuevos.
- A 1440 con el detalle de un incidente o gasto abierto, la tabla queda angosta (conceptos en 2–3 renglones) pero legible;
  si molesta, ocultar columnas secundarias por clase mientras el detalle está abierto.
