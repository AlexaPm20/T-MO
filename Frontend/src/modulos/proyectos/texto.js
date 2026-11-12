// Archivos del módulo
import { limpiarHtmlProyecto } from './htmlPermitido'

// HTML seguro de objetivos y descripción; el texto plano anterior se muestra con sus saltos de línea
export function htmlProyecto(valor) {
  const texto = String(valor ?? '')
  if (/<\/?[a-z][^>]*>/i.test(texto)) return limpiarHtmlProyecto(texto)
  const nodo = document.createElement('div')
  nodo.textContent = texto
  return nodo.innerHTML.replace(/\r?\n/g, '<br>')
}

// Texto plano (con sus saltos de línea) de los objetivos o la descripción, para editarlos en un campo de texto
export function textoProyecto(valor) {
  const texto = String(valor ?? '')
  if (!/<\/?[a-z][^>]*>/i.test(texto)) return texto
  const nodo = document.createElement('div')
  nodo.innerHTML = limpiarHtmlProyecto(texto)
  nodo.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
  nodo.querySelectorAll('li').forEach((li) => li.prepend('• '))
  nodo.querySelectorAll('p, div, li, h1, h2, h3, h4').forEach((bloque) => bloque.append('\n'))
  return nodo.textContent.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

// Texto plano a HTML sencillo (un párrafo por renglón) para guardarlo
export function htmlDeTexto(texto) {
  const escapar = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  return String(texto ?? '').trim().split(/\r?\n/).map((renglon) => (renglon.trim() ? `<p>${escapar(renglon)}</p>` : '')).join('')
}
