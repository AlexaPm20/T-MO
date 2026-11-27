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
