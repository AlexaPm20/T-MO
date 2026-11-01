import { limpiarHtmlProyecto } from './htmlPermitido'

export function htmlProyecto(valor) {
  const texto = String(valor ?? '')
  if (/<\/?[a-z][^>]*>/i.test(texto)) return limpiarHtmlProyecto(texto)
  const nodo = document.createElement('div')
  nodo.textContent = texto
  return nodo.innerHTML.replace(/\r?\n/g, '<br>')
}
