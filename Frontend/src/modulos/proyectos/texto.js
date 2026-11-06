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
