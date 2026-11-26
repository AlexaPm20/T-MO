# Correcciones de diseño

> Documento para un agente de código. **El agente no ve imágenes**: cada punto describe con palabras lo que se ve hoy, la causa en el código (archivo, clase y regla CSS) y el resultado esperado. Las rutas son relativas a la raíz del repo; las de estilos, a `Frontend/src/estilos/modulos/`.
>
> Trabaja un punto a la vez. Al terminar cada uno, corre `npm run lint` y `npm run build` en `Frontend/`, revisa la pantalla en el navegador (`npm run dev`, puerto 5173) y marca el punto como hecho en la tabla.

## Reglas generales

- Se ajusta la interfaz existente; **no** se rehace ni se agrega modo oscuro. Tema claro únicamente.
- Colores, radios, espacios y tamaños de letra salen de las variables de `Frontend/src/estilos/global.css`. No escribas valores fijos si existe la variable:
  - Radios: `--r` (16px, tarjetas) y `--r-s` (10px, elementos internos).
  - Separación entre tarjetas: `--bento` (12px). Espacios: `--s1` (8px), `--s2` (16px), `--s3` (24px).
  - Letra: `--t-2xs` 11px, `--t-xs` 12px, `--t-sm` 13px, `--t-md` 14px, `--t-base` 15px, `--t-lg` 18px (título de tarjeta), `--t-xl` 22–28px (título de página), `--t-kpi` 30–40px (cifra de KPI).
  - Colores: `--p` azul principal, `--p-fondo` relleno azul, `--p-soft` azul muy claro, `--a` lila, `--mu` texto gris, `--ln` líneas, `--card` fondo de tarjeta, `--bad` solo para vencido o peligro.
- Si un estilo se comparte entre pantallas, corrígelo en la regla compartida, no con parches por pantalla.
- Textos de la interfaz, comentarios y commits en español.

## Estado

| # | Pantalla | Corrección | Estado |
| --- | --- | --- | --- |
| 1 | Actividades → detalle de una actividad | Usar todo el alto; comentarios a la altura de la columna izquierda | Hecho |
| 2 | Actividades → detalle de una actividad | Título de la actividad más pequeño | Hecho |
| 3 | Actividades → detalle de una actividad | Área con punto de color en la esquina superior derecha | Hecho |
| 4 | Panel flotante de notificaciones | Quitar la barra azul izquierda de las no leídas | Hecho |
| 5 | Actividades → vista «Por responsable» | 4 tarjetas por fila | Hecho |
| 6 | Todos los KPI (componente `Indicador`) | Cifras alineadas a la misma altura | Hecho |
| 7 | Proyectos → modal de ver y editar | Quitar la franja azul del encabezado del modal | Hecho |
| 8 | Paneles de detalle tipo `Ticket` (incidentes, presupuesto) | Bordes redondeados; más separación entre título y etiquetas | Hecho |
| 9 | Consola → Conocimiento | Rediseño: resumen a pantalla completa + detalle con hoja tipo PDF | Hecho |
| 10 | Mi agente → pestañas «Chat / Oficina» | La barra mide solo lo que ocupan los dos botones | Pendiente |
| 11 | Oficina virtual | Disponible para todos, con los proyectos a los que pertenece cada quien | Pendiente |
| 12 | Oficina virtual | Acciones de los agentes en vivo (Stick y navegador), sin retraso | Pendiente |
| 13 | Oficina virtual | Modo noche según el tema de la web (claro u oscuro) | Pendiente |
| 14 | Menú → nuevo módulo «Archivos» | Todos los entregables (archivos y enlaces) de las actividades del proyecto | Pendiente |

---

## 1. Detalle de actividad: usar todo el espacio

**Dónde:** `Frontend/src/modulos/actividades/DetalleActividad.jsx` (componente que pinta `.panel-actividad`) y `actividades.css`.

**Cómo se ve hoy:** al abrir una actividad, la página tiene dos columnas dentro de `.actividad-cuerpo`:
- Izquierda (`.actividad-principal`): la tarjeta de datos (etiquetas, cuadrícula de 6 datos, botones de estado, Editar y Eliminar) y debajo la tarjeta «Tu trabajo» (archivos, enlaces y el botón «Marcar como terminada»).
- Derecha (`.actividad-comentarios`): la tarjeta «Comentarios» con la lista y el cuadro para escribir.

La tarjeta de comentarios queda corta: mide solo lo que ocupa su contenido (unos 320px cuando no hay comentarios), mientras la columna izquierda llega mucho más abajo. Debajo de los comentarios queda un hueco vacío grande, y debajo de ambas columnas también sobra espacio en pantallas altas.

**Causa:** en `actividades.css`, `.panel-actividad .actividad-comentarios` tiene `align-self: start`, así que no se estira en la fila del grid.

**Resultado esperado:**
- Las dos columnas llenan el alto disponible de la pantalla, hasta el borde inferior del área de contenido, y todo el ancho (sin hueco a la derecha).
- La tarjeta «Comentarios» mide lo mismo de alto que la columna izquierda completa (`align-self: stretch`). Por dentro, es una columna flex:
  - el título «Comentarios» arriba, fijo;
  - la lista de comentarios en medio, con `flex: 1` y su propio scroll; si no hay comentarios, el aviso «Aún no hay comentarios» queda centrado en ese espacio;
  - el cuadro para escribir y el botón «Comentar» pegados abajo.
- Revisar `Frontend/src/componentes/Comentarios.jsx` para que la lista sea el elemento que crece y hace scroll.
- En pantallas de menos de 1200px (media query existente) las columnas se apilan como hoy; ahí los comentarios no necesitan estirarse.

## 2. Detalle de actividad: título más pequeño

**Dónde:** `actividades.css`, regla `.panel-actividad-cab .titulo`.

**Cómo se ve hoy:** el nombre de la actividad (por ejemplo «prueba 3») aparece debajo de «← Volver a actividades», en azul, negrita y con `font-size: var(--t-xl)` (hasta 28px). Además, la página ya tiene arriba el título del módulo «Actividades» con el mismo tamaño, así que se ven dos títulos enormes seguidos.

**Resultado esperado:** bajar el nombre de la actividad a `var(--t-lg)` (18px), con peso 700 y el mismo color. Debe leerse como el título de la tarjeta, no como un segundo título de página.

## 3. Detalle de actividad: área en la esquina superior derecha

**Dónde:** `DetalleActividad.jsx`, dentro de `<section className="actividad-bloque actividad-resumen">`, y `actividades.css`.

**Cómo se ve hoy:** la primera fila de la tarjeta de datos (`.detalle-actividad-tags`) tiene, en este orden: «Prioridad media», «Pendiente», «Vencida» (si aplica) y al final el área (`<span className="area-etiqueta">`, un punto del color del área seguido de su nombre, por ejemplo «● Contabilidad»). El área queda pegada a las etiquetas y se confunde con ellas.

**Resultado esperado:** que el área salga de `.detalle-actividad-tags` y quede en la **esquina superior derecha** de la tarjeta, en la misma línea que las etiquetas pero alineada a la derecha. Por ejemplo, una fila `row entre` con las etiquetas a la izquierda y el área a la derecha. El punto de color y el nombre se conservan; si no hay área, no se muestra nada.

## 4. Panel de notificaciones: quitar la barra azul izquierda

**Dónde:** `componentes.css`, línea con `.panel-notif .notif.nueva::before` (cerca de la línea 779). Componentes: `Frontend/src/modulos/notificaciones/ItemNotificacion.jsx` y `PanelNotificaciones.jsx`.

**Cómo se ve hoy:** al abrir la campana del encabezado sale un panel flotante. Cada notificación no leída (`.notif.nueva`) tiene: una barra vertical azul de 3px pegada al borde izquierdo, el ícono, el texto, y un punto azul a la derecha (`.notif-punto`). La barra izquierda se ve mal.

**Causa:** la regla `.panel-notif .notif.nueva::before { content: ''; position: absolute; left: 0; ... width: 3px; background: var(--p) }`.

**Resultado esperado:** eliminar esa regla `::before`. La notificación no leída se sigue distinguiendo por el fondo azul claro, el texto en negrita y el punto azul de la derecha. Revisa que la página completa de notificaciones (`NotificacionesPage.jsx`) tampoco tenga esa barra.

## 5. Vista «Por responsable»: 4 tarjetas por fila

**Dónde:** `Frontend/src/modulos/actividades/Vistas.jsx`, componente `VistaResponsables`, y `actividades.css`, regla `.vista-responsables`.

**Cómo se ve hoy:** en Actividades, en la vista por responsable, hay una tarjeta por persona (`.responsable-tarjeta`) con su avatar, nombre, número de actividades, barra de avance con porcentaje, contadores «Pendiente / En proceso / Terminada» y la lista de sus actividades con fecha. En una pantalla de unos 1600px caben **5 tarjetas por fila** y quedan apretadas: los nombres de las actividades se parten en dos renglones y los contadores bajan de línea.

**Causa:** `.vista-responsables { grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)) }`.

**Resultado esperado:** máximo **4 tarjetas por fila** en pantallas anchas, por ejemplo `repeat(4, minmax(0, 1fr))`, con media queries que bajen a 3, 2 y 1 columnas en pantallas más angostas (sin que una tarjeta mida menos de unos 280px).

## 6. KPI: cifras alineadas

**Dónde:** `Frontend/src/layout/Indicador.jsx` (componente compartido; lo usan el dashboard, la consola y presupuesto) y `componentes.css`, regla `.kpi` (cerca de la línea 659).

**Cómo se ve hoy:** en el dashboard hay una fila de 4 KPI: «Avance general» (cifra 93% y debajo una barra de progreso), «En proceso» (solo la cifra 0), «Próximas a vencer» (cifra 1 y debajo la nota «Aviso a 5 días») y «Presupuesto disponible» (solo la cifra $38,400). Cada tarjeta tiene arriba el ícono y la etiqueta. Las cifras quedan a **distintas alturas**: en las tarjetas con algo debajo la cifra sube, pegada al título, y en las que no tienen nada la cifra baja hasta el fondo de la tarjeta.

**Causa:** `.kpi { display: flex; flex-direction: column; justify-content: space-between; min-height: 120px }`. Con `space-between` el espacio libre se reparte de forma distinta según cuántos hijos tenga la tarjeta.

**Resultado esperado:**
- En todas las tarjetas, la cifra queda a la misma distancia del título, justo debajo de él, tengan o no nota o barra.
- La nota o la barra van debajo de la cifra sin moverla; si no hay, el espacio sobrante queda abajo, vacío.
- Por ejemplo, `justify-content: flex-start` con un `gap` fijo entre título y cifra; las tarjetas de una misma fila siguen midiendo lo mismo de alto.
- Se corrige en `.kpi` (compartido), así que aplica a **todos** los KPI de la app. Revisa el dashboard, la consola (inicio y conocimiento) y presupuesto.

## 7. Modal de proyecto (ver y editar): quitar la franja azul

**Dónde:** `proyectos.css`, regla `.proyecto-modal > .dlg-cab` (línea 45). Componentes: `Frontend/src/modulos/proyectos/DetalleProyecto.jsx` (ver) y `FormProyecto.jsx` (editar y crear); los dos usan `<Modal className="proyecto-modal">` de `Frontend/src/componentes/Modal.jsx`.

**Cómo se ve hoy:** el modal abre con un encabezado (`.dlg-cab`) pintado de azul sólido (`background: var(--p-fondo)`) de unos 60px de alto, que parece un borde grueso. Dentro de ese encabezado están el título del modal («Detalle del proyecto» o «Editar proyecto») y la X para cerrar, pero **no se leen**: el título y la X son azules o grises sobre el fondo azul. En «Detalle», justo debajo viene otra tarjeta azul (`.proyecto-detalle-hero`) con las etiquetas de estado y prioridad y el nombre del proyecto en blanco, así que se ven dos bloques azules seguidos.

**Resultado esperado:**
- El encabezado del modal (`.proyecto-modal > .dlg-cab`) con fondo blanco (`var(--card)`), como los demás modales.
- El título del modal se lee (color `--p` o `--tx`, tamaño `--t-lg`) y la X para cerrar se ve en gris (`--mu`), con fondo al pasar el mouse, como en los otros modales.
- En «Detalle», la tarjeta azul del proyecto (`.proyecto-detalle-hero`) queda como el único bloque azul, con el texto blanco legible.
- Aplica igual al ver, editar y crear proyecto, porque comparten la clase.

## 8. Paneles de detalle tipo `Ticket`: bordes redondeados y separación

**Dónde:** `Frontend/src/componentes/Ticket.jsx` y `ticket.css`. Lo usan `Frontend/src/modulos/incidentes/IncidentesPage.jsx` (detalle del incidente) y `Frontend/src/modulos/presupuesto/PresupuestoPage.jsx`.

**Cómo se ve hoy:** al elegir un incidente, a la derecha de la tabla se abre un panel. Arriba tiene un encabezado azul (`.ticket-cab`) con el título del incidente en blanco (por ejemplo «No llega el correo de aviso»), la X para cerrar y debajo la etiqueta «Prioridad urgente». Luego vienen las secciones «Evidencia», «Descripción» y la fila de «Estado». Dos problemas:
1. El panel tiene **esquinas rectas**, mientras todas las demás tarjetas de la app son redondeadas. La regla `.ticket` no define `border-radius`.
2. El título y la etiqueta de prioridad están **muy juntos**: `.ticket-cab h2` tiene `margin: 4px 0 6px` y la etiqueta va justo debajo.

**Resultado esperado:**
- `.ticket` con `border-radius: var(--r)`, igual que las tarjetas. Como ya tiene `overflow: hidden`, el encabezado azul queda redondeado arriba.
- Unos 10–12px de separación entre el título (o `.ticket-destacado` en presupuesto) y `.ticket-etiquetas`.
- Se corrige en `ticket.css`, así que vale para incidentes y presupuesto. Busca también otros paneles laterales de detalle con encabezado azul que no usen `Ticket` (por ejemplo, documentos y reuniones) y aplícales lo mismo.

## 9. Consola → Conocimiento: rediseño

### 9.0 Situación actual

- **Ruta:** `/consola/conocimiento`, registrada en `Frontend/src/App.jsx` (`<Route path="conocimiento" element={<ConocimientoConsola />} />`, dentro de `/consola`) y en el menú lateral de `Frontend/src/consola/ConsolaLayout.jsx`.
- **Archivos:** `Frontend/src/consola/ConocimientoConsola.jsx`, `Frontend/src/consola/conocimiento/DetallesAnalisis.jsx`, `TarjetaIA.jsx`, `TarjetaTemas.jsx`, `colores.js` y `Frontend/src/consola/conocimiento.css`.
- **Qué se ve hoy:** una sola página larga y vertical:
  1. Encabezado «Conocimiento» con un selector de periodo (últimos 30 días, últimos 90 días, este año) y el botón «Analizar».
  2. Tarjeta «Conclusiones»: frases en lenguaje simple, etiqueta de confiabilidad (buena, regular o baja) y el texto «Último análisis: fecha, con N preguntas».
  3. Dos tarjetas lado a lado: «¿Qué preguntas terminan en la IA?» (`TarjetaIA`, modelo supervisado, árbol de decisión) y «¿De qué pregunta la gente?» (`TarjetaTemas`, modelo no supervisado, k-means con temas).
  4. Tarjeta «Detalles del análisis» con pestañas: **Datos** (archivos usados con botón Descargar, cómo se prepararon y una tabla con las últimas preguntas preparadas), **Calificación** (métricas de los modelos), **Ajustes** (detalle del árbol `max_depth`, número de temas `n_clusters`, % para prueba y botón para analizar) e **Historial** (lista de modelos entrenados).
- Solo se puede ver el **último** análisis; no hay forma de abrir uno anterior.

### 9.1 Objetivo

Dos pantallas:
- Una **principal**, a todo el ancho, que resume el último análisis y lista los anteriores.
- Una de **detalle** para cada análisis, con ruta propia y dos columnas: a la izquierda, información y configuración; a la derecha, el análisis presentado como un documento, con una o varias hojas blancas que parecen las páginas de un PDF.

Referencia de distribución (de otro sistema; solo se toma la estructura, no colores ni estilo): una pantalla de «Reportes» con una columna izquierda de unos 300px que tiene, de arriba abajo, «Reporte seleccionado» (nombre), un selector de formato, los botones «Descargar PDF» y «Descargar CSV» y la lista «Recientes» (cada elemento con nombre, rango de fechas, estado «Listo» y formato). A la derecha, sobre un fondo gris, una hoja blanca tamaño carta con su encabezado («Reporte de…», «Página 1 de 2») y el texto del análisis, y debajo la siguiente hoja.

Todo con el estilo de T-MO: tema claro, variables de `global.css`, tarjetas con `--r`, KPI con `Indicador`, menús con `Selector`.

### 9.2 Pantalla principal: `/consola/conocimiento`

Ocupa todo el ancho del área de contenido de la consola.

1. **Encabezado** (`Encabezado`): título «Conocimiento», subtítulo actual, selector de periodo y botón «Analizar» con el ícono `Sparkles`. Al terminar un análisis, navega a su detalle.
2. **Último análisis**, una tarjeta a lo ancho:
   - Fila de KPI con `Indicador`: preguntas analizadas, confiabilidad (con su color: `pill-ok`, `pill-warn` o `pill-bad`), número de temas encontrados y % de preguntas que terminan en la IA.
   - Debajo, las conclusiones (lista con el ícono `Lightbulb`, como hoy).
   - Pie: fecha del análisis y periodo analizado a la izquierda; botón «Ver detalle» a la derecha, que lleva a `/consola/conocimiento/<id>`.
3. **Análisis anteriores**, una tarjeta con tabla: fecha, periodo (inicio–fin), número de preguntas y confiabilidad. Toda la fila es clicable (`className="clic"`, `tabIndex={0}`, Enter abre) y lleva al detalle.
4. **Sin análisis:** se conserva el estado vacío actual («Aún no hay análisis. Pulsa Analizar…»).

Las dos tarjetas de resultados y las pestañas de detalles **ya no van aquí**; pasan al detalle.

### 9.3 Pantalla de detalle: `/consola/conocimiento/:id`

`:id` es el id de la extracción (`Extraccion`). Se puede recargar y compartir. Arriba, un botón «← Volver a conocimiento», igual al «← Volver a actividades» de `DetalleActividad.jsx`.

Dos columnas que llenan el alto de la pantalla; cada una con su propio scroll:

**Columna izquierda** (fija, unos 300–320px; tarjetas apiladas con separación `--bento`):

1. **Análisis seleccionado:** fecha, periodo analizado, número de preguntas y etiqueta de confiabilidad.
2. **Descargas:**
   - «Descargar PDF»: descarga la hoja de la derecha (ver 9.5).
   - «Descargar CSV»: las preguntas preparadas en que se basaron las conclusiones de **ese** análisis.
   - Los archivos de datos que hoy salen en la pestaña «Datos» (cada uno con su botón Descargar).
3. **Recientes:** lista de los análisis, del más nuevo al más viejo, con fecha, número de preguntas y confiabilidad. El que se está viendo queda resaltado (fondo `--p-soft`, texto `--p`). Al elegir otro cambia la URL y la hoja.
4. **Nuevo análisis:** periodo (`Selector`), detalle del árbol, número de temas, % para prueba y el botón «Analizar». Es lo que hoy está en la pestaña «Ajustes». Al terminar, navega al detalle del análisis nuevo.

**Columna derecha** (todo el ancho restante): el visor del documento.

- Fondo gris claro (por ejemplo `--bg` o `--gris-claro`) que ocupa toda la columna.
- Encima, una o varias **hojas** blancas centradas, una debajo de otra, con proporción de carta (ancho máximo de unos 816px y alto mínimo de 1056px, es decir, 8.5 × 11 in), sombra suave, esquinas apenas redondeadas y márgenes internos amplios, de unos 48–64px.
- Cada hoja tiene un encabezado pequeño («T-MO · Análisis de conocimiento» a la izquierda, «Página N de M» a la derecha) y una línea fina debajo.
- Contenido, en este orden y como texto de documento, sin tarjetas dentro:
  1. **Título y datos:** «Análisis de conocimiento», fecha, periodo, número de preguntas y confiabilidad.
  2. **Conclusiones:** las frases en lenguaje simple.
  3. **¿Qué preguntas terminan en la IA?:** lo que hoy muestra `TarjetaIA`, con su gráfica.
  4. **¿De qué pregunta la gente?:** lo que hoy muestra `TarjetaTemas`, con su gráfica.
  5. **Datos usados:** qué datos se usaron y cómo se prepararon (contenido de la pestaña «Datos», sin la tabla larga de preguntas, que va en el CSV).
  6. **Calificación:** las métricas de los dos modelos (contenido de la pestaña «Calificación»).
- La paginación puede ser por secciones (por ejemplo, 1–4 en la página 1 y 5–6 en la página 2), sin cálculo exacto de alto.

**Qué pasa con `DetallesAnalisis.jsx`:** las pestañas desaparecen. «Datos» y «Calificación» pasan a la hoja; «Ajustes» pasa a la columna izquierda («Nuevo análisis»); «Historial» se reemplaza por «Recientes». Reutiliza los subcomponentes que sirvan y borra los que queden sin uso.

**Pantallas angostas** (menos de 1100px): la columna izquierda pasa arriba y la hoja abajo, a todo el ancho.

### 9.4 Backend (`Backend/analitica/`)

Lo que hay hoy:
- `GET analitica/resumen/` (`ResumenView` → `servicio.resumen()`) devuelve **solo lo más reciente**: la última extracción, el último modelo supervisado y el último no supervisado, cada uno por separado, más `conclusiones` (`_conclusiones(supervisado, no_supervisado)`) y `confiabilidad` (`_confiabilidad(supervisado)`).
- `GET analitica/extracciones/` y `GET analitica/extracciones/<id>/` ya existen (`ExtraccionSerializer`: `id`, `fecha_extraccion`, `periodo_inicio`, `periodo_fin`, `cantidad_registros`, `estructura`, `conjuntos`…), pero no traen conclusiones ni confiabilidad.
- `GET analitica/modelos/?extraccion=<id>` ya filtra los modelos de una extracción.
- `GET analitica/datos/` devuelve las últimas 200 preguntas preparadas, sin filtrar por extracción.
- `POST analitica/analizar/` devuelve el resumen, que trae `ultima_extraccion.id`.

Cambios necesarios:
1. **Resumen de una extracción:** que `servicio.resumen(extraccion=None)` acepte una extracción. Si se pasa, toma los modelos **de esa extracción** (`modelos.filter(conjunto_datos__extraccion=extraccion)`) y calcula sus conclusiones y su confiabilidad. Exponerlo como `GET analitica/resumen/?extraccion=<id>` (404 si no existe). Sin parámetro, sigue igual.
2. **Lista de análisis:** que el listado de extracciones incluya la confiabilidad de cada una (campo calculado o un endpoint ligero), para la tabla de la pantalla principal y la lista «Recientes» sin pedir un resumen por fila.
3. **CSV de una extracción:** `GET analitica/extracciones/<id>/csv/` (o `analitica/datos/?extraccion=<id>&formato=csv`) que devuelva las preguntas preparadas de esa extracción como archivo CSV (`Content-Disposition: attachment`), con las mismas columnas de `DatoOrigenSerializer`.
4. **Permisos:** todo con `IsAuthenticated` y `EsAdminAgente`, como las vistas actuales.
5. **Pruebas:** agregar casos en las pruebas del backend: resumen con `?extraccion=` existente e inexistente, y el CSV.
6. Agregar las rutas nuevas en `Frontend/src/modulos/api/analitica.js` como constantes con su comentario de método, siguiendo el formato de las existentes.

### 9.5 PDF

- Generarlo en el navegador, sin dependencias nuevas: el botón «Descargar PDF» llama a `window.print()`, y una hoja de estilos `@media print` oculta todo menos las hojas del documento (menú, encabezado, columna izquierda y fondo gris). Cada hoja sale en su propia página (`break-after: page`), en tamaño carta (`@page { size: letter; margin: 0 }`).
- El nombre sugerido del archivo sale del `document.title`: ponlo temporalmente como «Analisis-conocimiento-AAAA-MM-DD» antes de imprimir y regrésalo después.
- Si con impresión no queda bien, avisar antes de agregar una librería.

### 9.6 Rutas y ancho

- En `Frontend/src/App.jsx`, dentro de `/consola`, agregar `<Route path="conocimiento/:id" element={<DetalleConocimiento />} />` (componente nuevo en `Frontend/src/consola/conocimiento/`).
- El ítem «Conocimiento» del menú de `ConsolaLayout.jsx` debe seguir marcado como activo en `/consola/conocimiento/:id`.
- Las dos pantallas usan todo el ancho del área de contenido de la consola; la de detalle, también todo el alto, con el scroll dentro de cada columna y no en la página.

## 10. Mi agente: pestañas «Chat / Oficina» a lo ancho de sus botones

**Dónde:** `Frontend/src/modulos/agente/AgentePage.jsx` (`<Interruptor pestanas className="agente-pestanas" …>`) y `agente.css`.

**Cómo se ve hoy:** al entrar a «Mi agente», debajo del encabezado aparece el interruptor con dos botones, «Chat» (seleccionado, pastilla azul) y «Oficina». El contorno gris redondeado del interruptor se estira por **todo el ancho de la pantalla**, aunque los botones ocupan solo unos 150px a la izquierda; el resto es una barra vacía.

**Causa:** `.agente-pagina` es `display: flex; flex-direction: column`, así que sus hijos se estiran a lo ancho (`align-items: stretch` por defecto). La clase `.agente-pestanas` no tiene reglas que lo eviten.

**Resultado esperado:**
- El interruptor mide solo lo que ocupan sus dos botones más su relleno: `.agente-pagina > .agente-pestanas { align-self: flex-start }` (o `width: fit-content`).
- Debe verse bien desde la primera carga, sin cambiar de tamaño al recargar ni al cambiar de pestaña. Si la pastilla animada (`.interruptor-pastilla`, en `animaciones.css`) se mide antes de que el contenedor tenga su ancho final, recalcularla tras el primer render.
- Con el punto 11, la pestaña la ve todo el mundo, no solo Alexa.

## 11. Oficina virtual para todos, por proyecto

**Dónde:** backend `Backend/agente/oficina.py` (`exigir_acceso`, `CORREOS_PERMITIDOS`, `proyectos()`), `Backend/agente/views.py` (`OficinaView`, `OficinaProyectoView`; rutas `api/agente/oficina/` y `api/agente/oficina/<id>/` en `Backend/config/urls.py`). Frontend: `Frontend/src/modulos/agente/AgentePage.jsx` (variable `esAlexa`, comparada con dos correos fijos) y `Frontend/src/modulos/oficina/OficinaAgente.jsx`.

**Cómo funciona hoy:** solo la cuenta de Alexa ve la pestaña «Oficina». El backend rechaza a cualquier otro usuario con 403 («La oficina virtual está disponible solo para Alexa.») y `proyectos()` devuelve **todos** los proyectos del sistema para el selector.

**Resultado esperado:**
- **Todos los usuarios** ven la pestaña «Oficina» en «Mi agente».
- El selector de proyectos de la oficina lista solo los proyectos donde la persona es líder o miembro (`PROYECTO_MIEMBRO`), los activos primero. **Sin excepción por correo**: Alexa también ve solo los suyos.
- Al abrir la oficina se preselecciona el proyecto activo de la app (`Frontend/src/layout/proyectoActivo.js`) si la persona pertenece a él.
- `OficinaProyectoView` responde 403 (`PermissionDenied`) si la persona no pertenece al proyecto pedido, y 404 si no existe.
- Borrar `CORREOS_PERMITIDOS`, `exigir_acceso` (o cambiarla por «pertenece al proyecto») y la variable `esAlexa` del frontend.
- Si la persona no pertenece a ningún proyecto, la oficina muestra un estado vacío («Aún no perteneces a ningún proyecto»).
- **Pruebas:** un miembro ve solo sus proyectos en `GET api/agente/oficina/`; un usuario ajeno recibe 403 en `GET api/agente/oficina/<id>/`.
- Actualizar la memoria de decisiones: la oficina deja de ser exclusiva de Alexa.

## 12. Oficina virtual: acciones de los agentes en vivo

### 12.0 Cómo funciona hoy

- La oficina pinta un agente (monito) por integrante del proyecto. `OficinaAgente.jsx` consulta `GET api/agente/oficina/<id>/` **cada 10 segundos** (`CADA = 10 * 1000`) y `Frontend/src/modulos/oficina/motor.js` decide qué hace cada monito.
- Lo único que muestra de la actividad del agente son las **peticiones ya guardadas** (`PeticionAgente`, función `_peticiones` en `oficina.py`: las de los últimos 10 minutos y las pendientes de aprobación de hoy). Es decir, solo se ve algo **después** de que la acción quedó registrada, y con hasta 10 s de retraso. No se ve cuando alguien está escribiendo, hablando al Stick o esperando la respuesta de la IA.

### 12.1 Qué debe verse

Cada vez que una persona usa su agente, ya sea desde el chat del navegador (teclado o micrófono del navegador) o desde el StickS3, el monito de esa persona en la oficina muestra un globo sobre su cabeza, frente a su computadora. Los estados, en orden:

| Estado | Cuándo empieza | Texto del globo (ejemplo) | Cuándo termina |
| --- | --- | --- | --- |
| `escuchando` | El Stick empieza a grabar (botón presionado) o el micrófono del navegador se activa | «Escuchando…» | Al soltar el botón o terminar la grabación |
| `pensando` | Llega el mensaje al servidor (texto del chat o audio transcrito del Stick) | «Pensando…» | Cuando hay respuesta |
| `preparando` | Una tool `preparar_*` guarda una `ACCION_AGENTE` | «Preparando: crear actividad “X”. Espera confirmación» | Al confirmar, cancelar o vencer (15 min) |
| `ejecutado` | `confirmar_accion` ejecuta la acción | «Actividad creada», «Reunión agendada»… | Se muestra unos 6 s y vuelve a su rutina |
| `cancelado` / `error` | Se cancela, vence o falla | «Acción cancelada» / «No se pudo…» | Unos 4 s |

- Si la respuesta es una consulta sin acción (por ejemplo «¿Qué vence esta semana?»), el globo pasa de «Pensando…» a desaparecer, sin estado `preparando`.
- El monito camina a su computadora al empezar `escuchando` o `pensando`, si no estaba ahí.
- Se ve igual sin importar el origen. Opcional: un ícono pequeño en el globo que indique el origen (Stick o navegador).
- Los estados se muestran a **todos** los que tengan abierta la oficina de ese proyecto, no solo a quien usa el agente.
- **Privacidad:** el globo nunca muestra el texto de la pregunta, solo el tipo de acción y el nombre del objeto (actividad, reunión).

### 12.2 Velocidad: aviso instantáneo (menos de 1 s)

Se elige **eventos del servidor en tiempo real**, no consultas más frecuentes.

- **Emisión:** en cada punto del 12.1 el backend hace `NOTIFY` en un canal de PostgreSQL (por ejemplo `tmo_oficina`), con un JSON corto: `{proyecto, usuario, estado, tipo, objeto, origen, momento}`. Puntos a instrumentar:
  - chat del navegador: al recibir el mensaje y al responder (`Backend/agente/chat.py`);
  - voz del Stick y del navegador: al empezar la grabación y al terminar la transcripción (`voz.py`, `voz_navegador.py` y el firmware de `IoT/micropython/`, que deberá avisar al servidor al presionar el botón si hoy no lo hace);
  - preparar, confirmar, cancelar y vencer acciones (`tools.py`, modelo `ACCION_AGENTE`).
  - El `NOTIFY` va después del commit (`transaction.on_commit`) y en un helper único, por ejemplo `agente/eventos_oficina.py`.
- **Proyecto del evento:** el de la acción si la tiene; si no, el proyecto de la conversación (`proyecto_de_voz` en `voz.py` o el proyecto activo del chat). Si no se puede saber, se envía a todos los proyectos de la persona.
- **Entrega al navegador:** Server-Sent Events (`EventSource`), en `GET api/agente/oficina/<id>/eventos/`. El servidor hace `LISTEN tmo_oficina`, filtra por proyecto y reenvía. Es el mismo mecanismo que ya usa `Backend/reuniones/management/commands/enviar_recordatorios.py`; reutiliza ese patrón.
- **Cuidado con gunicorn:** producción corre `gunicorn --workers 2 --threads 8` (`deploy/tmo-gunicorn.service`), es decir, 16 hilos en total. Cada `EventSource` abierto ocupa un hilo mientras dura, así que con pocas oficinas abiertas se acaba la capacidad de la API. Antes de implementar, proponer una de estas opciones y **esperar aprobación**:
  - (a) un proceso aparte y asíncrono solo para los eventos (por ejemplo un servicio `tmo-eventos` con uvicorn), detrás de Caddy en la ruta `/api/agente/oficina/*/eventos/`, con su unidad systemd en `deploy/` y su paso en `instalar.sh`;
  - (b) otra alternativa que no bloquee los hilos de gunicorn.
- **Autenticación:** `EventSource` no manda el header `Authorization`. Usar un token corto de un solo uso: `POST api/agente/oficina/<id>/eventos/token/` devuelve un token válido por 60 s, que va en la URL (`?t=…`), y el servidor valida que la persona pertenece al proyecto.
- **Frontend:** `OficinaAgente.jsx` abre el `EventSource` al mostrar un proyecto y lo cierra al cambiar de proyecto o salir. Los eventos alimentan el estado del monito en `motor.js`. La consulta de 10 s se queda como respaldo (para presencia, reuniones y vencidas) y, si la conexión de eventos se cae, se reconecta sola. Mientras está desconectada, la consulta baja a cada 3 s.
- **En el servidor de desarrollo** (`manage.py runserver`) debe funcionar igual, para probar sin desplegar.
- **Pruebas:** que cada punto del 12.1 emita su evento (con `NOTIFY` simulado) y que un usuario ajeno al proyecto no pueda suscribirse.

## 13. Oficina virtual: modo noche según el tema de la web

**Dónde:** `Frontend/src/modulos/oficina/Escena3D.jsx` (luces, cielo y fondo de la escena), `Muebles.jsx`, `Personaje.jsx`, `oficina.css`; tema de la web en `Frontend/src/tema/tema.js` y `Frontend/src/tema/TemaProvider.jsx`.

**Cómo funciona hoy:** la web ya tiene tema claro, oscuro y «sistema», que se elige en Mi perfil y se aplica como `data-tema="oscuro"` en `<html>` (variables de `:root[data-tema="oscuro"]` en `global.css`). La oficina 3D ignora el tema: siempre se ve de día, con fondo y luces claras, aunque el resto de la página esté en oscuro.

**Resultado esperado:**
- La escena sigue el tema **efectivo** de la web: con «oscuro», o con «sistema» cuando el sistema está en oscuro, la oficina se ve de **noche**; con «claro», de día. Obtén el tema efectivo del contexto de `TemaProvider` y no leas el DOM.
- Noche: fondo y cielo azul muy oscuro, luz ambiental baja y fría, lámparas de techo y de escritorio encendidas (luces puntuales cálidas con un brillo suave), pantallas de las computadoras encendidas, ventanas oscuras y sombras más marcadas. Los monitos, los globos y los nombres deben seguir leyéndose bien.
- Al cambiar el tema con la oficina abierta, la escena cambia con una transición corta (unos 600 ms), sin recargar la escena.
- La ficha del agente (`FichaAgente.jsx`) y los controles alrededor de la escena usan las variables del tema, para que también se vean bien en oscuro.
- Respeta `prefers-reduced-motion`: sin transición si está activo.
- Nota: las reglas generales de este documento dicen «tema claro únicamente» para el rediseño de pantallas; este punto es una excepción pedida para la oficina, y aprovecha el tema oscuro que ya existe.

## 14. Nuevo módulo «Archivos»

### 14.0 Situación actual

- Cada actividad tiene **entregables** (modelo `Entregable` en `Backend/actividades/models.py`, tabla `ENTREGABLE`): `nombre`, `url`, `tipo` (`archivo` o `enlace`), `fecha_registro`, `actividad` y `usuario` (quien lo subió). Se suben en la sección «Tu trabajo» del detalle de la actividad (`DetalleActividad.jsx`) y se crean y borran con las vistas de `Backend/actividades/views.py`.
- No existe una pantalla que junte los entregables de todo el proyecto: para ver un archivo hay que abrir cada actividad.

### 14.1 Qué debe hacer

Un módulo nuevo, «Archivos», que muestra **todos los entregables de las actividades del proyecto activo**, separados en archivos y enlaces. Solo entregables de actividades; no incluye archivos del proyecto, evidencias de incidentes ni adjuntos de reportes o minutas.

### 14.2 Menú y ruta

- En `Frontend/src/layout/menu.js`, agregar `{ ruta: 'archivos', etiqueta: 'Archivos', icono: <ícono de carpeta o clip>, roles: ['lider', 'miembro'], seccion: 'Documentos' }`, después de «Minutas». Si el ícono no existe en el mapa de íconos del menú, agregarlo (lucide `Paperclip` o `FolderOpen`).
- En `Frontend/src/App.jsx`, agregar la página a `PAGINAS`.
- Componente nuevo: `Frontend/src/modulos/archivos/ArchivosPage.jsx`, con su hoja de estilos en `Frontend/src/estilos/modulos/` si hace falta.

### 14.3 Pantalla

- **Encabezado** (`Encabezado`): título «Archivos», subtítulo «Entregables de las actividades de <proyecto>».
- **Barra de filtros** (`BarraFiltros`):
  - Izquierda: `Interruptor` con «Archivos (N)» y «Enlaces (N)». Los contadores aparecen solo aquí. Después, `Selector className="chico"` para filtrar por persona (quién lo subió) y por actividad.
  - Derecha: `Busqueda` por nombre de archivo o enlace, o por nombre de la actividad.
- **Tabla** dentro de una `card`, ordenada por fecha, la más reciente primero:
  - **Archivos:** ícono según el tipo (PDF, imagen, Word, Excel, comprimido u otro, como `IconoArchivo` de `DetalleActividad.jsx`), nombre, actividad (enlace que abre el detalle de la actividad: `/actividades?actividad=<id>`), quién lo subió (`Avatar` y nombre), fecha y una acción «Descargar». Clic en el nombre: vista previa si es imagen o PDF (reutiliza `Frontend/src/componentes/VistaPrevia.jsx`); si no, descarga.
  - **Enlaces:** ícono de enlace, nombre, dominio (por ejemplo `drive.google.com`), actividad, quién lo subió, fecha y una acción «Abrir», que abre en otra pestaña con `rel="noopener noreferrer"`.
- **Estados:** carga con `Esqueleto`; vacío con `EstadoContenido` («Aún no hay archivos en las actividades de este proyecto» o «… enlaces …»); sin resultados de búsqueda o filtro, con su propio mensaje.
- **Permisos:** líder y miembros ven **todos** los entregables del proyecto. Desde aquí **solo** se ve, descarga y abre; no se borra ni se sube (eso se hace en la actividad).
- Las actividades archivadas o terminadas también cuentan.

### 14.4 Backend

- Endpoint nuevo de solo lectura: `GET api/entregables/?proyecto=<id>` (`ReadOnlyModelViewSet` con `FiltroProyectoMixin` de `comun/api.py`, `campo_proyecto = 'actividad__proyecto'`), registrado en `Backend/config/urls.py`. Filtros opcionales: `tipo` (`archivo`/`enlace`), `usuario`, `actividad` y `buscar`.
- Cada entregable devuelve: `id`, `nombre`, `url`, `tipo`, `fecha_registro`, `actividad` (`id` y `titulo`), `usuario` (`id`, nombre y foto) y, si es fácil obtenerlo, el tamaño del archivo.
- Visible para cualquier integrante del proyecto (líder o miembro); 403 si no pertenece.
- Usar `select_related('actividad', 'usuario')` para no hacer una consulta por fila.
- **Pruebas** en `comun/tests.py` (base `ApiTestCase`): un miembro ve los entregables de su proyecto y no los de otro; el filtro por tipo funciona; sin `?proyecto=` responde como los demás listados.
- Frontend: constante de la ruta en `Frontend/src/modulos/api/` (archivo nuevo `archivos.js` o el de actividades), reexportada en `index.js`, y consulta con TanStack Query.
