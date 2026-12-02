// Descargas directas de reportes y minutas: el navegador guarda el archivo con el nombre del documento, sin ventanas de
// impresión ni cuadros de «Guardar como PDF». El PDF de los documentos con Word lo convierte el servidor (y lo guarda en
// su caché); el de los documentos con campos se arma en el navegador con pdfDocumento.js, que se carga solo al pulsar.

// Conexión con el backend (API)
import { api, descargar, guardarArchivo } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { PDF_BORRADOR, RUTAS_DOCUMENTO } from '../api'

// Utilidades
import { TIPO_DOCX } from '../../utilidades/word'

// Archivos del módulo
import { pdfEnMemoria } from './vistaPdf'

// Cómo se llama cada tipo en la hoja del PDF
const TIPO = { reporte: 'Reporte', minuta: 'Minuta' }

// Nombre del archivo con el nombre del documento y sin caracteres que los sistemas no aceptan (igual que el servidor)
const nombreDe = (nombre, extension) =>
  `${String(nombre ?? '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'documento'}.${extension}`

// PDF de un reporte o minuta guardado. Con Word lo convierte el servidor (si la vista rápida ya lo tiene en memoria, se
// guarda tal cual); sin Word se arma en el navegador con el contenido y los campos de su plantilla (meta: la línea de
// datos que va bajo el título).
export async function descargarPdf(tipo, doc, { meta, campos, cliente } = {}) {
  if (doc.archivo) {
    const enMemoria = pdfEnMemoria(cliente, tipo, doc)
    if (enMemoria) return guardarArchivo(enMemoria, nombreDe(doc.nombre, 'pdf'))
    return descargar(RUTAS_DOCUMENTO[tipo].pdf(doc.id), nombreDe(doc.nombre, 'pdf'))
  }
  try {
    const { descargarDocumento } = await import('./pdfDocumento')
    return await descargarDocumento({ tipo: TIPO[tipo], nombre: doc.nombre, meta, campos, contenido: doc.contenido })
  } catch (e) {
    throw new Error(`No se pudo generar el PDF: ${e.message}`)
  }
}

// Word de un reporte o minuta guardado: el .docx tal cual o el que arma el servidor con la hoja del documento
export function descargarWord(tipo, doc) {
  return descargar(RUTAS_DOCUMENTO[tipo].word(doc.id), nombreDe(doc.nombre, 'docx'))
}

// PDF del borrador Word que se está editando, sin guardarlo: el servidor lo convierte y no lo registra en ninguna parte
export async function descargarPdfBorrador(blob, nombre, equipo) {
  const datos = new FormData()
  datos.append('archivo', new File([blob], nombreDe(nombre, 'docx'), { type: TIPO_DOCX }))
  datos.append('nombre', String(nombre ?? '').trim())
  datos.append('equipo', String(equipo ?? ''))
  guardarArchivo(await api(PDF_BORRADOR, { metodo: 'POST', datos, formato: 'blob' }), nombreDe(nombre, 'pdf'))
}
