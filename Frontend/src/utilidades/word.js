// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { ARCHIVOS } from '../modulos/api'

// Utilidades
import { blobCacheado, cachearArchivo } from './cacheArchivos'

// Plantillas y reportes Word (.docx), que se editan en la página con EditorWord

export const TIPO_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// URL del archivo; en desarrollo usa el proxy de Vite
export function rutaDe(url) {
  try {
    const ruta = new URL(url)
    return import.meta.env.DEV && ruta.pathname.startsWith('/media/') ? ruta.pathname : url
  } catch {
    return url
  }
}

// Valida el .docx antes de subirlo
export function errorDocx(fichero) {
  const extension = fichero.name.slice(fichero.name.lastIndexOf('.')).toLowerCase()
  if (extension === '.pdf') return 'Los PDF no son documentos editables. Sube un archivo Word (.docx).'
  if (extension === '.doc') return 'Los .doc antiguos no se pueden editar: guárdalo como .docx desde Word.'
  if (extension !== '.docx') return 'Solo se aceptan documentos Word (.docx).'
  if (fichero.size > 10 * 1024 * 1024) return 'El archivo no puede pesar más de 10 MB.'
  return ''
}

// Sube el .docx y devuelve su URL
export async function subirDocx(blob, nombre) {
  const datos = new FormData()
  const base = nombre.trim().replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'documento'
  datos.append('archivo', new File([blob], `${base}.docx`, { type: TIPO_DOCX }))
  datos.append('carpeta', 'documentos')
  return (await api(ARCHIVOS, { metodo: 'POST', datos })).url
}

// Carga SuperDoc bajo demanda
export async function cargarSuperDoc() {
  const [{ SuperDoc }] = await Promise.all([import('superdoc'), import('superdoc/style.css')])
  return SuperDoc
}

// Convierte una URL en File para SuperDoc
export async function fuenteDe(documento) {
  if (typeof documento !== 'string') return documento
  // Si la plantilla o el documento ya está en la caché de archivos (preparación o precarga), no se vuelve a pedir
  const guardado = await blobCacheado(documento)
  if (guardado) return new File([guardado], 'documento.docx', { type: TIPO_DOCX })
  const respuesta = await fetch(rutaDe(documento))
  if (!respuesta.ok) throw new Error('No se pudo descargar el documento.')
  return new File([await respuesta.blob()], 'documento.docx', { type: TIPO_DOCX })
}

// Adelanta lo que tarda en abrir un Word: el motor de SuperDoc y los .docx indicados (quedan en la caché de archivos).
// Con ahorro de datos o red lenta no hace nada; los errores se ignoran porque al abrir se vuelve a intentar.
export function precargarWord(urls = []) {
  const conexion = typeof navigator !== 'undefined' ? navigator.connection : null
  if (conexion?.saveData || ['slow-2g', '2g'].includes(conexion?.effectiveType)) return
  cargarSuperDoc().catch(() => undefined)
  for (const url of new Set(urls.filter(Boolean))) cachearArchivo(url).catch(() => undefined)
}
