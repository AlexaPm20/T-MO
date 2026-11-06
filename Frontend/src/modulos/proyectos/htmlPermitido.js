// Librerías
import crearPurificador from 'dompurify'

// Mismas etiquetas, atributos y estilos que permite el backend (proyectos/html.py)
const etiquetas = ['p', 'br', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'code', 'address', 'hr', 'ul', 'ol', 'li', 'a', 'img', 'figure', 'figcaption', 'table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'video', 'audio', 'source', 'iframe']
const comunes = ['style', 'title', 'dir', 'id']
const porEtiqueta = {
  a: ['href', 'target', 'rel', 'name'], img: ['src', 'alt', 'width', 'height'],
  table: ['border', 'cellpadding', 'cellspacing', 'width', 'height'], th: ['colspan', 'rowspan', 'scope', 'width', 'height'], td: ['colspan', 'rowspan', 'width', 'height'],
  col: ['span', 'width'], colgroup: ['span', 'width'], ol: ['start', 'type', 'reversed'], li: ['value'],
  video: ['src', 'poster', 'width', 'height', 'controls', 'muted', 'preload'], audio: ['src', 'controls', 'muted', 'preload'], source: ['src', 'type'],
  iframe: ['src', 'width', 'height', 'allowfullscreen', 'loading'],
}
const estilos = new Set(['color', 'background-color', 'text-align', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-decoration', 'text-indent', 'line-height', 'vertical-align', 'margin', 'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'padding', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom', 'width', 'height', 'max-width', 'min-width', 'border', 'border-width', 'border-style', 'border-color', 'border-collapse', 'border-spacing', 'list-style-type', 'float', 'display'])
const purificador = crearPurificador(window)
export const elementosTiny = etiquetas.map((tag) => `${tag}[${[...comunes, ...(porEtiqueta[tag] || [])].join('|')}]`).join(',')
export const estilosTiny = [...estilos].join(',')

// Solo videos incrustados de YouTube o Vimeo
function iframePermitido(valor) {
  try {
    const url = new URL(valor)
    return url.protocol === 'https:' && !url.username && (!url.port || url.port === '443') && (
      ['www.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname) && url.pathname.startsWith('/embed/') ||
      url.hostname === 'player.vimeo.com' && url.pathname.startsWith('/video/'))
  } catch { return false }
}

// Limpia el HTML antes de mostrarlo
export function limpiarHtmlProyecto(html) {
  const fragmento = purificador.sanitize(html || '', { ALLOWED_TAGS: etiquetas, ALLOWED_ATTR: [...new Set([...comunes, ...Object.values(porEtiqueta).flat()])], ALLOW_DATA_ATTR: false, RETURN_DOM_FRAGMENT: true })
  for (const nodo of fragmento.querySelectorAll('*')) {
    const tag = nodo.tagName.toLowerCase()
    for (const atributo of [...nodo.attributes]) {
      if (![...comunes, ...(porEtiqueta[tag] || [])].includes(atributo.name)) nodo.removeAttribute(atributo.name)
    }
    if (tag === 'iframe') {
      if (!iframePermitido(nodo.getAttribute('src'))) { nodo.remove(); continue }
      nodo.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation')
      nodo.setAttribute('loading', 'lazy')
    }
    for (const atributo of ['src', 'poster']) {
      if (tag === 'iframe' || !nodo.hasAttribute(atributo)) continue
      try { if (!['http:', 'https:'].includes(new URL(nodo.getAttribute(atributo), location.origin).protocol)) nodo.removeAttribute(atributo) } catch { nodo.removeAttribute(atributo) }
    }
    if (nodo.hasAttribute('style')) {
      const seguro = document.createElement('span').style
      for (const propiedad of [...nodo.style]) {
        const valor = nodo.style.getPropertyValue(propiedad)
        if (estilos.has(propiedad) && !/[\\]|url\s*\(|expression\s*\(|var\s*\(|@/i.test(valor)) seguro.setProperty(propiedad, valor)
      }
      if (seguro.cssText) nodo.setAttribute('style', seguro.cssText)
      else nodo.removeAttribute('style')
    }
    if (tag === 'a' && nodo.getAttribute('target') === '_blank') nodo.setAttribute('rel', 'noopener noreferrer')
  }
  const contenedor = document.createElement('div')
  contenedor.appendChild(fragmento)
  return contenedor.innerHTML
}
