// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { ARCHIVOS } from '../modulos/api'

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
  const respuesta = await fetch(rutaDe(documento))
  if (!respuesta.ok) throw new Error('No se pudo descargar el documento.')
  return new File([await respuesta.blob()], 'documento.docx', { type: TIPO_DOCX })
}

// Espera los milisegundos indicados
const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms))

// Exporta a PDF un documento Word
export async function pdfDeWord(documento, nombre) {
  const [SuperDoc, fuente] = await Promise.all([cargarSuperDoc(), fuenteDe(documento)])
  const lienzo = document.createElement('div')
  lienzo.className = 'word-render' // invisible, pero en pantalla y con tamaño para que SuperDoc mida y pagine
  document.body.append(lienzo)
  let editor = null
  try {
    await new Promise((listo, fallo) => {
      editor = new SuperDoc({
        selector: lienzo, document: fuente, documentMode: 'viewing', role: 'viewer', ui: false,
        viewOptions: { layout: 'print' }, onReady: listo,
        onContentError: () => fallo(new Error('El documento está dañado o no es un Word válido.')),
      })
    })
    // La paginación sigue después de onReady: se espera a que el número de páginas deje de cambiar
    let paginas = -1
    for (let intento = 0; intento < 40; intento++) {
      await esperar(200)
      const ahora = lienzo.querySelectorAll('.superdoc-page').length
      if (ahora && ahora === paginas) break
      paginas = ahora
    }
    const hojas = [...lienzo.querySelectorAll('.superdoc-page')]
    if (!hojas.length) throw new Error('No se pudo preparar el documento para imprimir.')
    const { width, height } = hojas[0].getBoundingClientRect()
    // SuperDoc solo dibuja el contenido de las páginas cercanas a la vista: se recorre cada una,
    // se espera a que tenga contenido y se copia en ese momento
    const copias = []
    for (const hoja of hojas) {
      hoja.scrollIntoView({ block: 'start' })
      for (let intento = 0; intento < 15 && !hoja.querySelector('.superdoc-fragment'); intento++) await esperar(100)
      await esperar(50)
      copias.push(hoja.cloneNode(true))
    }
    // Se conservan los contenedores de SuperDoc (sus clases traen los estilos) con copias de las páginas
    const marco = lienzo.querySelector('.superdoc').cloneNode(false)
    const capa = lienzo.querySelector('.presentation-editor').cloneNode(false)
    capa.removeAttribute('style')
    capa.append(...copias)
    marco.append(capa)
    await imprimir(marco, width, height, nombre)
  } finally {
    editor?.destroy()
    lienzo.remove()
  }
}

// Carta vertical a 96 ppp: 8.5 × 11 pulgadas
const CARTA_ANCHO = 816
const CARTA_ALTO = 1056

// Imprime las hojas en un iframe invisible: la app no cambia de tema y todas las hojas salen en carta vertical
async function imprimir(contenido, ancho, alto, nombre) {
  const marco = document.createElement('iframe')
  marco.setAttribute('aria-hidden', 'true')
  marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  document.body.append(marco)
  const doc = marco.contentDocument
  // Se copian los estilos de la app para que las hojas de SuperDoc se vean igual
  const estilos = [...document.querySelectorAll('link[rel="stylesheet"], style')].map((n) => n.outerHTML).join('')
  const titulo = String(nombre || 'documento').replace(/[<>&"]/g, '')
  doc.open()
  doc.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${titulo}</title>${estilos}
<style>
  @page { size: letter portrait; margin: 0 }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; color: #000 }
  .hoja-carta { width: ${CARTA_ANCHO}px; height: ${CARTA_ALTO}px; overflow: hidden; break-after: page; position: relative }
  .hoja-carta:last-child { break-after: auto }
  .hoja-carta > .contenido-hoja { position: absolute; top: 0; left: 50%; transform-origin: top center }
</style></head><body></body></html>`)
  doc.close()
  // Cada página de SuperDoc va en su propia hoja carta, escalada para caber sin deformarse
  const escala = Math.min(CARTA_ANCHO / ancho, CARTA_ALTO / alto)
  const capa = contenido.querySelector('.presentation-editor') ?? contenido
  for (const pagina of [...capa.children]) {
    const hoja = doc.createElement('div')
    hoja.className = 'hoja-carta'
    const caja = doc.createElement('div')
    caja.className = 'contenido-hoja'
    caja.style.width = `${ancho}px`
    caja.style.transform = `translateX(-50%) scale(${escala})`
    // Se conservan los contenedores de SuperDoc (sus clases traen los estilos)
    const envoltura = contenido.cloneNode(false)
    const capaCopia = capa === contenido ? envoltura : capa.cloneNode(false)
    if (capaCopia !== envoltura) envoltura.append(capaCopia)
    capaCopia.append(doc.importNode(pagina, true))
    caja.append(envoltura)
    hoja.append(caja)
    doc.body.append(hoja)
  }
  // Espera fuentes e imágenes antes de abrir la impresión
  await doc.fonts?.ready
  await Promise.all([...doc.images].map((img) => (img.complete ? null
    : new Promise((listo) => { img.onload = listo; img.onerror = listo }))))
  const quitar = () => marco.remove()
  marco.contentWindow.addEventListener('afterprint', quitar, { once: true })
  setTimeout(quitar, 60000) // por si el navegador no avisa al terminar
  marco.contentWindow.focus()
  marco.contentWindow.print()
}
