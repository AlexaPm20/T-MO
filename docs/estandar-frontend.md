# Estándar de la interfaz

Qué componente, ícono, color y movimiento usar en el frontend. Las rutas son relativas a
`Frontend/src/`. El resto de la arquitectura está en [arquitectura.md](arquitectura.md).

El menú lateral y los paneles flotantes siguen el estándar de la sección «Menú lateral y paneles flotantes».

## Componentes

| Necesito… | Uso | Archivo |
| --- | --- | --- |
| Barra de filtros de una lista | `BarraFiltros` (`derecha` para lo que va al final) | `componentes/BarraFiltros.jsx` |
| Elegir una opción entre varias (filtro, vista, pestañas) | `Interruptor` (`opciones: [{ valor, etiqueta, icono, cuenta }]`; `pestanas` para anunciarse como pestañas; `soloIcono`). Variante `interruptor-blanco` en encabezados y `interruptor-blanco chico` dentro de formularios. Mientras carga, `cuenta: null` oculta el contador | `componentes/BarraFiltros.jsx` |
| Activar o desactivar un filtro suelto («Archivados», «Por revisar») | `Alternar` (`activo`, `onCambio`, `icono`, `etiqueta`) | `componentes/BarraFiltros.jsx` |
| Buscar dentro de la lista | `Busqueda` | `componentes/BarraFiltros.jsx` |
| Encabezado de página con sus botones | `Encabezado` (`titulo`, `sub`, botones como hijos) | `componentes/Encabezado.jsx` |
| Lista vacía o con error | `EstadoContenido` (`titulo`, `descripcion`, `icono`, `compacto` en columnas y paneles, `pie`, botones como hijos). Sin `style` en línea | `componentes/EstadoContenido.jsx` |
| Cargando | `Esqueleto` con `forma`: `pagina`, `kpis`, `tablero`, `tarjetas`, `tabla`, `lista`, `detalle` o `linea`. Solo se dibuja si tarda más de 300 ms (`demora`). No se escribe «Cargando…» | `componentes/Esqueleto.jsx` |
| Tarjeta de cifra (KPI) | `Indicador` (`icono`, `titulo`, `valor`, `claseValor`, `base`; la barra va como hijo) | `layout/Indicador.jsx` |
| Ícono de la cabecera con contador y panel | `Flotante` (`icono`, `titulo`, `cuenta`, `abierto`, `onCambio`) | `componentes/Flotante.jsx` |
| Formulario o vista encima de la página | `Modal` (`titulo`, `ancho`, `extra`, `documento` para Word) | `componentes/Modal.jsx` |
| Detalle lateral del calendario | `Panel` | `componentes/Modal.jsx` |
| Detalle junto a una tabla (incidentes, presupuesto, proyectos) | `Ticket` con `TicketParte`, `Renglones`, `BotonArchivar` y `Evidencia` | `componentes/Ticket.jsx` |
| Menú desplegable / fecha | `Selector` / `SelectorFecha` | `componentes/Selector.jsx`, `componentes/SelectorFecha.jsx` |
| Preguntar antes de una acción | `await confirmar({ titulo, mensaje, aceptar, peligro })` | `componentes/confirmar.js` |
| Mensaje breve de resultado | `aviso(texto)` (dura 2.5 s) | `componentes/aviso.js` |
| Requisitos de contraseña | `ReglasContrasena` | `componentes/ReglasContrasena.jsx` |

`Confirmacion` y `Toast` ya están montados una vez en `layout/Layout.jsx`; las pantallas solo llaman
`confirmar()` y `aviso()`.

## Formularios

- `useErrores(revisar)` e `invalido(errores, campo)` de `utilidades/validacion.js`: cada campo se revisa al
  salir de él y, si tuvo error, en vivo hasta quedar bien; al enviar con errores el foco va al primero.
- Reglas comunes en `utilidades/reglas.js`: `obligatorio`, `correo`, `telefono`, `rangoFechas`, `monto`,
  `contrasena` y `requisitosContrasena`, con mensajes concretos («Faltan 4 números»).
- Los botones se quedan habilitados: al pulsar se señalan los campos que faltan. Solo se deshabilitan mientras
  guardan (`disabled` + `aria-busy`, que muestra el indicador que gira) o cuando falta una sola cosa evidente,
  con el texto de lo que falta debajo.

## Íconos

Todos de `lucide-react`.

| Acción | Ícono |
| --- | --- |
| Crear | `Plus` |
| Editar | `Pencil` |
| Eliminar (se borra en el servidor, con confirmación) | `Trash2` |
| Quitar de una lista o de un formulario sin guardar | `X` |
| Cerrar | `X` |
| Volver | `ArrowLeft` |
| Descargar | `Download` |

- **Tamaño:** 16 px en todos los botones de acción, también en los `chico`.
- **Excepciones:** la X de cerrar de `Modal`, `Panel` y `Ticket` y el botón de enviar del chat del agente
  miden 18; el ícono de `Indicador` mide 20.
- Los botones del encabezado llevan ícono a la izquierda. Cancelar, Guardar y el «Cerrar» del pie de una
  ventana van solo con texto.
- Un mismo elemento guardado o sin guardar cambia de ícono: con `referenciaId` (ya está en el servidor) usa
  `Trash2` y pide confirmación; recién agregado usa `X` y se quita sin preguntar.

## Colores y sombras

Todas las variables están en `:root` y `:root[data-tema="oscuro"]` de `estilos/global.css`; ningún otro archivo
redefine la paleta.

| Variable | Para qué |
| --- | --- |
| `--p`, `--p-dark`, `--p-soft` | Azul principal: botón principal, *hover*, fondos suaves |
| `--p-fondo` | Relleno principal que lleva texto blanco; en oscuro es más oscuro que `--p` |
| `--a`, `--a-soft`, `--a-soft-fuerte`, `--a-oscuro`, `--a-texto` | Lila de acento; `--a-soft-fuerte` es el *hover* del botón secundario |
| `--a-fondo` | Relleno de acento que lleva texto blanco |
| `--side`, `--side-grad` | Fondo oscuro del menú lateral |
| `--grad`, `--grad-acento` | Degradados de chips activos y elementos destacados |
| `--bg`, `--fondo`, `--card`, `--hoja`, `--gris-claro` | Fondos de página, tarjetas y hojas |
| `--tx`, `--cuerpo`, `--mu` | Texto: títulos, cuerpo y secundario |
| `--ln`, `--ln-fuerte` | Bordes y líneas, normal y marcado |
| `--ln-campo`, `--ln-campo-suave` | Bordes de campos, incluidos los que antes eran transparentes |
| `--placeholder`, `--deshabilitado`, `--tenue` | Texto de ayuda, controles deshabilitados y contenido tenue |
| `--neutro-soft`, `--neutro` | Fondo y texto de etiquetas y estados neutros |
| `--ok`, `--warn`, `--bad` y `--ok-soft`, `--warn-soft`, `--bad-soft` | Texto, íconos y fondos suaves para estados |
| `--ok-fondo`, `--warn-fondo`, `--bad-fondo` | Rellenos de estado que llevan texto blanco |
| `--velo` | Fondo oscurecido detrás de capas |
| `--grafica-ideal`, `--grafica-alerta` | Línea ideal y avisos de las gráficas |
| `--sombra-baja` | Chips y pastillas |
| `--sombra`, `--sombra-media` | Tarjetas (reposo y *hover*) |
| `--sombra-flotante` | Paneles que flotan |
| `--sombra-alta` | Ventanas |
| `--sombra-p` | Brillo azul del botón principal |

Donde las variables no llegan (iframes del editor, PDF, paletas guardadas en el servidor) se usan las
constantes de `utilidades/colores.js`: `COLOR_TEXTO` (el mismo valor de `--tx`) y `COLORES_AREA`
(paleta de las áreas de trabajo).

### Tema claro y oscuro

- El tema inicial es **Claro**. En «Mi perfil» se puede elegir **Claro**, **Oscuro** o **Según el sistema**.
- La preferencia se guarda en `localStorage` con la clave `tmo-tema`; «Según el sistema» sigue en vivo
  `prefers-color-scheme`. Si no hay preferencia guardada o el almacenamiento no está disponible, se usa Claro.
- Un script en `index.html` aplica `data-tema` antes del primer pintado para evitar el destello de otro tema.
  `TemaProvider` mantiene el estado de React sincronizado y `color-scheme` adapta los controles nativos.
- El tema se aplica en toda la aplicación, incluida la consola del agente. La vista previa de documentos y
  minutas, y los PDF/HTML exportados, conservan la hoja blanca; el ticket sí usa los colores del tema.
- Para leer o cambiar el tema desde React, usar `useTema()` de `tema/contexto.js`, que expone
  `preferencia`, `tema` y `cambiarTema`.
- Para probar los tres modos, abrir «Mi perfil», seleccionar cada opción y recargar. En «Según el sistema»,
  cambiar el tema del sistema operativo o emular `prefers-color-scheme` en las herramientas del navegador.

**Regla de color:** todo color nuevo de la interfaz debe ser una variable en `estilos/global.css`, con valor
para `:root` (claro) y para `:root[data-tema="oscuro"]`. En componentes CSS y JSX se consumen esas variables;
no se agregan colores literales ni se redefine la paleta en otros archivos. La excepción son los colores
deliberadamente fijos de documentos, hojas de vista previa y contenido exportado, que deben seguir blancos.
Al añadir o cambiar variables, comprobar ambos temas y mantener intactos los valores claros existentes.

## Movimiento

CSS puro en `estilos/modulos/animaciones.css`. Solo se animan `transform` y `opacity`.

| Variable | Valor | Para qué |
| --- | --- | --- |
| `--anim-rapida` | 150 ms | Colores, *hover* y salidas |
| `--anim-media` | 220 ms | Entradas de menús, ventanas, avisos y listas |
| `--curva` | `cubic-bezier(.2, .7, .2, 1)` | Salida suave, sin rebote |
| `--anim-desliza` | 300 ms | Lo que recorre distancia (pastilla del `Interruptor`) |
| `--curva-desliza` | `cubic-bezier(.45, 0, .2, 1)` | Acompaña a `--anim-desliza` |

- Nada pasa de 220 ms salvo la pastilla del `Interruptor` y las barras de avance que se llenan (600 ms).
- Utilidades: `.aparece`, `.aparece-arriba` y `.escala-entrada`. Las salidas usan la curva `--curva-salida`.
- Todo lo que aparece tiene también salida. Según quién lo monta:

| Caso | Cómo sale | Dónde |
|---|---|---|
| Capas que el padre desmonta (`.dlg` dentro de `.modal`, `.panel`, `.ticket`) | `useSalida` deja una copia inerte (`.fantasma`) que hace la salida desde el punto en que iba (`SALIDA_MS` = 170 ms); si se abre otra capa del mismo tipo mientras sale (`[data-relevo]`), el velo no parpadea; el foco vuelve a quien la abrió | `componentes/salida.js` |
| Capas que siguen montadas (menú del `Selector`, calendario de `SelectorFecha`, `Flotante`, avisos) | `usePresencia` + transiciones con `@starting-style`, reversibles a media animación; `inert` mientras salen | `utilidades/presencia.js` |
| Elementos de listas, tablas y tarjetas | `useListaPresente` deja ~140 ms lo que se quita (`sale-lista`) y marca lo nuevo (`entra-lista`); con más de 12 cambios de golpe no hay salida y lo nuevo usa la cascada | `modulos/presenciaLista.js` |
| Cambio de vista, pestaña o filtro / cifras y contadores | `useCruce` (el contenido vuelve a entrar) / `useCambio` (relevo del número) | `modulos/presenciaLista.js` |
| Secciones que se expanden | `Desplegable` (`grid-template-rows` 0fr→1fr) | `modulos/Desplegable.jsx` |
| Mensajes de error en línea | `TextoAviso` | `modulos/TextoAviso.jsx` |
| Cambio de página | `<ViewTransition>` de React con la sección como key: la anterior sale (150 ms) mientras entra la nueva; el título de la cabecera se cruza igual. Las capas abiertas llevan `view-transition-class: capa` para seguir encima. Sin la API, entrada `.pagina-entra` | `layout/transicionPagina.js`, `layout/Layout.jsx`, `consola/ConsolaLayout.jsx` |

- Las clases de movimiento de los módulos viven en `estilos/modulos/movimiento-modulos.css`.
- Las entradas solo corren al montar, nunca al recargar datos.
- Con `prefers-reduced-motion: reduce` todo queda instantáneo.
- Efectos de scroll en `utilidades/scroll.js`: `useProgresoLectura`, `useAparecerAlScroll` y `useParalaje`
  (este solo en las pantallas de acceso).

## Confirmaciones

Se usa `confirmar()`, nunca la ventana del navegador. Piden confirmación:

- Eliminar o quitar algo guardado, desvincular o salir de un proyecto (con `peligro: true`: botón rojo e
  ícono de aviso).
- Archivar un gasto o un incidente (desarchivar no pregunta).
- Quitar un archivo o enlace ya guardado del proyecto (lo que aún no se guarda se quita sin preguntar).
- Eliminar un comentario.

Si el componente padre ya confirma antes de llamar `onEliminar`, el hijo no vuelve a preguntar.

## Menú lateral y paneles flotantes

| Pieza | Regla | Dónde |
|---|---|---|
| Menú lateral | Tarjeta oscura (`--side`) separada `--menu-separacion` (12 px) del borde, radio 24 px, `--menu-ancho` 260 px. Enlaces de 46 px, radio 12 px, texto blanco al 70 % y blanco al pasar el mouse | `layout/Sidebar.jsx`, `estilos/modulos/estructura.css` |
| Opción activa | Píldora azul sólida (`--p`) que se desliza al navegar con clic en el menú; en los demás casos salta a su lugar | `layout/pastillaMenu.js` |
| Pie del menú | «Proyecto activo» arriba; debajo, separada con una línea, la tarjeta del usuario con «Cerrar sesión»; al final la versión | `layout/Sidebar.jsx` |
| Modo colapsado (escritorio) | Clic en el logo o el nombre del sistema (botón con `aria-expanded`); solo íconos (72 px), globo con el nombre al pasar el mouse o con el foco; la elección se guarda en `localStorage` | `layout/menuColapsado.js` |
| Animación del menú | Al colapsar o expandir, la píldora sigue el ancho en el mismo cuadro, la marca y las opciones de dos renglones no brincan, el pie se desvanece, cambia de arreglo a la mitad (`.pie-colapsado`) y reaparece; los globos se deslizan entre opciones y salen con desvanecido. En teléfono el cajón sale deslizándose y el velo (siempre montado) se desvanece | `layout/Sidebar.jsx`, `estilos/modulos/estructura.css` |
| Menú en teléfono (≤ 900 px) | Cajón flotante a 12 px del borde con fondo oscurecido (también en la consola); se cierra con la X, Escape, clic fuera y al navegar; el foco va a la primera opción y vuelve al botón de menú; el contenido queda `inert` mientras está abierto | `layout/Layout.jsx` |
| Paneles y ventanas | Tarjeta flotante: radio `--r-panel` (24 px), `--separa-pantalla` (12 px) del borde y borde `--ln`. Aplica a `.panel`, `.ticket` en teléfono, `.dlg` (documento, vista previa, confirmaciones), `.panel-notif`, `.selector-panel` y `.sel-fecha-panel` | bloque final de `estilos/modulos/componentes.css` |
| Sombra de ventana | `--sombra-ventana` para `.dlg` y la caja de acceso | `estilos/global.css` |
