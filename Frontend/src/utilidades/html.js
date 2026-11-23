import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

// Colores para el HTML que se abre aparte (PDF)
import { COLOR_TEXTO } from './colores'

// El contenido de reportes y minutas es HTML del editor. Antes de guardarlo o mostrarlo se deja
// solo el formato que el editor produce (negritas, cursivas, subrayado, listas y párrafos).

const PERMITIDAS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'P', 'BR', 'DIV', 'SPAN'])
const PELIGROSAS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE'])

// Quita etiquetas y atributos no permitidos de un nodo
function limpiarNodo(nodo) {
  for (const hijo of [...nodo.childNodes]) {
    if (hijo.nodeType === Node.TEXT_NODE) continue
    if (hijo.nodeType !== Node.ELEMENT_NODE || PELIGROSAS.has(hijo.tagName)) {
      hijo.remove()
      continue
    }
    limpiarNodo(hijo)
    if (!PERMITIDAS.has(hijo.tagName)) hijo.replaceWith(...hijo.childNodes)
    else for (const atributo of [...hijo.attributes]) hijo.removeAttribute(atributo.name)
  }
}

// HTML seguro para mostrar
export function limpiarHtml(html) {
  const doc = new DOMParser().parseFromString(`<div>${html ?? ''}</div>`, 'text/html')
  const raiz = doc.body.firstElementChild
  limpiarNodo(raiz)
  return raiz.innerHTML
}

// Texto plano de un HTML
export function textoDe(html) {
  return new DOMParser().parseFromString(html ?? '', 'text/html').body.textContent.trim()
}

// Escapa texto para HTML
const escapar = (texto) => texto.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Abre el documento para guardarlo como PDF
export function exportarPdf(titulo, html) {
  const ventana = window.open('', '_blank', 'width=900,height=1000')
  if (!ventana) return false
  ventana.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapar(titulo)}</title>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  @page { size: letter; margin: 2cm }
  body { font: 14px/1.7 'Plus Jakarta Sans', system-ui, sans-serif; color: ${COLOR_TEXTO}; margin: 0 }
  h3 { font-size: 20px; color: #244CA5; margin: 0 0 4px }
  .sub { color: #5f5b78 } hr { border: 0; border-top: 2px solid #244CA5; margin: 12px 0 16px }
  ul, ol { padding-left: 20px } .vacio-campo { color: #aaa }
</style></head><body>${html}</body></html>`)
  ventana.document.close()
  const imprimir = () => {
    ventana.focus()
    ventana.print()
  }
  if (ventana.document.readyState === 'complete') imprimir()
  else ventana.addEventListener('load', imprimir)
  return true
}

// HTML estático de un elemento de React
export function htmlDe(elemento) {
  const contenedor = document.createElement('div')
  const raiz = createRoot(contenedor)
  flushSync(() => raiz.render(elemento))
  const html = contenedor.innerHTML
  raiz.unmount()
  return html
}
