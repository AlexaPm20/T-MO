// PDF de un reporte o minuta con campos (los que no son Word): título, datos y cada campo de la plantilla con su
// contenido, en la plantilla única de utilidades/pdf.js. Se carga con import() al pulsar «PDF».
import { limpiarHtml } from '../../utilidades/html'
import { ANCHO_UTIL, COLORES_PDF, bloquesDeHtml, descargarPdf, seccion } from '../../utilidades/pdf'

// tipo: 'Reporte' o 'Minuta'; campos: los de la plantilla; meta: la línea de datos (proyecto, equipo, fecha, autor)
export function descargarDocumento({ tipo, nombre, meta, campos = [], contenido = {} }) {
  const bloques = [
    { text: nombre, style: 'titulo' },
    { text: meta, style: 'subtitulo' },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: ANCHO_UTIL, y2: 0, lineWidth: 1.5, lineColor: COLORES_PDF.principal }],
      margin: [0, 0, 0, 6] },
    ...campos.flatMap((campo) => [
      seccion(campo.etiqueta, 'etiqueta'),
      ...(contenido[campo.clave] ? bloquesDeHtml(limpiarHtml(contenido[campo.clave])) : [{ text: '—', style: 'vacio' }]),
    ]),
  ]
  return descargarPdf(nombre, bloques, { tipo, titulo: nombre })
}
