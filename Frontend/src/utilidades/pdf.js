// Plantilla única de los PDF de T-MO (reportes, minutas y reporte de conocimiento): hoja carta vertical, márgenes de
// 2 cm, colores del tema claro, encabezado «T-MO · <tipo>» con el título y pie «Página X de Y». El archivo se arma en
// el navegador con pdfmake y se descarga directo, sin el cuadro de imprimir y sin tocar el tema de la página.
// Este módulo pesa (pdfmake y la fuente): se carga con import() al pulsar el botón de descarga.
import pdfMake from 'pdfmake'
import htmlToPdfmake from 'html-to-pdfmake'

// Plus Jakarta Sans incluida en el build (sin CDN: funciona sin internet)
import jakartaNormal from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff?url'
import jakartaNegrita from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-700-normal.woff?url'
import jakartaCursiva from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-italic.woff?url'
import jakartaNegritaCursiva from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-700-italic.woff?url'

import { COLORES_PDF as C } from './colores'

export { C as COLORES_PDF }

// Medidas en puntos (1 cm = 28.35 pt). Carta: 612 × 792.
const CM = 28.35
const MARGEN = 2 * CM
const ARRIBA = 2 * CM + 26 // el encabezado vive dentro del margen superior
const ABAJO = 2 * CM
export const ANCHO_UTIL = 612 - MARGEN * 2

const FUENTE = 'Jakarta'

// Estilos compartidos; los bloques los usan por nombre
const ESTILOS = {
  titulo: { fontSize: 18, bold: true, color: C.principal, margin: [0, 0, 0, 4] },
  subtitulo: { fontSize: 9.5, color: C.tenue, margin: [0, 0, 0, 10] },
  seccion: { fontSize: 13, bold: true, color: C.texto, margin: [0, 16, 0, 8] },
  subseccion: { fontSize: 11, bold: true, color: C.texto, margin: [0, 12, 0, 6] },
  etiqueta: { bold: true, color: C.texto, margin: [0, 10, 0, 3] },
  nota: { fontSize: 9, color: C.tenue },
  vacio: { color: C.tenue, italics: true },
  encabezadoTabla: { bold: true, fontSize: 9, color: C.tenue, fillColor: C.fondo },
}

// Bordes finos solo entre filas, como las tablas de la app
const DISENO_TABLA = {
  hLineWidth: (i, nodo) => (i === 0 || i === nodo.table.body.length ? 0 : i === nodo.table.headerRows ? 1 : 0.5),
  vLineWidth: () => 0,
  hLineColor: (i, nodo) => (i === nodo.table.headerRows ? C.linea : C.lineaSuave),
  paddingLeft: (i) => (i === 0 ? 6 : 8),
  paddingRight: () => 6,
  paddingTop: () => 5,
  paddingBottom: () => 5,
}

// Título de sección. headlineLevel sirve para que nunca quede solo al final de una hoja (ver saltoAntes).
export const seccion = (texto, estilo = 'seccion') => ({ text: texto, style: estilo, headlineLevel: 1 })

// Un bloque que se mueve completo a la hoja siguiente si no cabe (solo para bloques más chicos que una hoja)
export const junto = (...bloques) => ({ stack: bloques.flat().filter(Boolean), unbreakable: true })

// Tabla con encabezado que se repite en cada hoja, sin partir filas y sin dejar el encabezado solo.
// columnas: [{ titulo, ancho = '*', alinear }] o textos; filas: arreglos de celdas (texto o nodo de pdfmake).
export function tabla(columnas, filas, { anchos } = {}) {
  const cols = columnas.map((c) => (typeof c === 'string' ? { titulo: c } : c))
  const celda = (valor, i) => {
    const nodo = valor != null && typeof valor === 'object' ? valor : { text: valor == null ? '—' : String(valor) }
    return cols[i].alinear ? { alignment: cols[i].alinear, ...nodo } : nodo
  }
  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      keepWithHeaderRows: 1,
      widths: anchos ?? cols.map((c) => c.ancho ?? '*'),
      body: [
        cols.map((c) => ({ text: c.titulo ?? '', style: 'encabezadoTabla', alignment: c.alinear })),
        ...filas.map((fila) => fila.map(celda)),
      ],
    },
    layout: DISENO_TABLA,
    fontSize: 9.5,
    margin: [0, 2, 0, 8],
  }
}

// HTML del editor (ya limpio con limpiarHtml) como bloques de pdfmake: negritas, cursivas, subrayado, listas y párrafos
export function bloquesDeHtml(html) {
  if (!html?.trim()) return [{ text: '—', style: 'vacio' }]
  const bloques = htmlToPdfmake(html, {
    window,
    removeExtraBlanks: true,
    defaultStyles: {
      p: { margin: [0, 0, 0, 6] },
      ul: { marginBottom: 6, marginLeft: 4 },
      ol: { marginBottom: 6, marginLeft: 4 },
      li: { marginBottom: 2 },
    },
  })
  // html-to-pdfmake devuelve un objeto si el HTML es texto plano; el resto del código siempre espera un arreglo
  return Array.isArray(bloques) ? bloques : [bloques]
}

// Un título nunca queda solo al pie de la hoja: si después de él no hay nada en esa hoja, pasa a la siguiente
function saltoAntes(nodo, { getFollowingNodesOnPage }) {
  return nodo.headlineLevel === 1 && getFollowingNodesOnPage().length === 0
}

// Definición completa del documento con la plantilla
export function documentoPdf({ tipo, titulo, contenido }) {
  return {
    pageSize: 'LETTER',
    pageOrientation: 'portrait',
    pageMargins: [MARGEN, ARRIBA, MARGEN, ABAJO],
    info: { title: titulo, creator: 'T-MO', producer: 'T-MO' },
    defaultStyle: { font: FUENTE, fontSize: 10.5, lineHeight: 1.3, color: C.cuerpo },
    styles: ESTILOS,
    header: () => ({
      margin: [MARGEN, 1.2 * CM, MARGEN, 0],
      stack: [
        {
          columns: [
            { text: `T-MO · ${tipo}`, bold: true, color: C.principal, width: 'auto' },
            { text: titulo ?? '', color: C.tenue, alignment: 'right', width: '*', margin: [16, 0, 0, 0] },
          ],
          fontSize: 8.5,
        },
        { canvas: [{ type: 'line', x1: 0, y1: 4, x2: ANCHO_UTIL, y2: 4, lineWidth: 1.2, lineColor: C.principal }] },
      ],
    }),
    footer: (pagina, total) => ({
      text: `Página ${pagina} de ${total}`,
      alignment: 'right', fontSize: 8.5, color: C.tenue,
      margin: [MARGEN, 0.6 * CM, MARGEN, 0],
    }),
    pageBreakBefore: saltoAntes,
    content: contenido,
  }
}

// Las fuentes se registran una vez, con URL completa (pdfmake las descarga del mismo servidor)
let fuentesListas = false
function prepararFuentes() {
  if (fuentesListas) return
  const absoluta = (ruta) => new URL(ruta, window.location.href).href
  pdfMake.addFonts({
    [FUENTE]: {
      normal: absoluta(jakartaNormal),
      bold: absoluta(jakartaNegrita),
      italics: absoluta(jakartaCursiva),
      bolditalics: absoluta(jakartaNegritaCursiva),
    },
  })
  // Solo se permite descargar recursos de este mismo sitio
  pdfMake.setUrlAccessPolicy((url) => new URL(url).origin === window.location.origin)
  fuentesListas = true
}

// Nombre de archivo sin caracteres que los sistemas no aceptan
export const nombreArchivo = (nombre) =>
  `${String(nombre ?? '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'documento'}.pdf`

// Documento de pdfmake listo para descargar (.download) u obtener como Blob (.getBlob)
export function crearPdf(contenido, { tipo = 'Documento', titulo = '' } = {}) {
  prepararFuentes()
  return pdfMake.createPdf(documentoPdf({ tipo, titulo, contenido }))
}

// Genera el PDF y lo descarga. opciones: { tipo, titulo }
export function descargarPdf(nombre, contenido, { tipo = 'Documento', titulo = nombre } = {}) {
  return crearPdf(contenido, { tipo, titulo }).download(nombreArchivo(nombre))
}
