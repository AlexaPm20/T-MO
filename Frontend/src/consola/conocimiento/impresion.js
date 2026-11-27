// Impresión del reporte de conocimiento: el PDF sale siempre en tema claro (aunque la web esté en oscuro) y con el
// ancho de la hoja carta, para que se vea igual sin importar desde dónde se exporte.
import { useEffect } from 'react'

const raiz = () => document.documentElement

// Pone el tema claro y la clase `imprimiendo` (hojas con ancho carta); guarda el tema que había para devolverlo
export function prepararImpresion() {
  const html = raiz()
  if (html.classList.contains('imprimiendo')) return
  html.dataset.temaAntesDeImprimir = html.dataset.tema ?? ''
  html.classList.add('sin-transiciones', 'imprimiendo')
  html.dataset.tema = 'claro'
}

export function terminarImpresion() {
  const html = raiz()
  if (!html.classList.contains('imprimiendo')) return
  const previo = html.dataset.temaAntesDeImprimir
  if (previo) html.dataset.tema = previo
  else delete html.dataset.tema
  delete html.dataset.temaAntesDeImprimir
  html.classList.remove('imprimiendo')
  requestAnimationFrame(() => requestAnimationFrame(() => html.classList.remove('sin-transiciones')))
}

// Ctrl+P también imprime en claro mientras la página del reporte está abierta
export function useImpresionClara() {
  useEffect(() => {
    window.addEventListener('beforeprint', prepararImpresion)
    window.addEventListener('afterprint', terminarImpresion)
    return () => {
      window.removeEventListener('beforeprint', prepararImpresion)
      window.removeEventListener('afterprint', terminarImpresion)
      terminarImpresion()
    }
  }, [])
}

// Botón «Reporte en PDF»: prepara la hoja, deja que las gráficas se vuelvan a medir con el ancho carta y abre la
// impresión; el nombre del archivo sale del título de la página mientras dura.
export function imprimirReporte(nombre) {
  prepararImpresion()
  const anterior = document.title
  document.title = nombre
  const restaurar = () => { document.title = anterior; terminarImpresion() }
  window.addEventListener('afterprint', restaurar, { once: true })
  setTimeout(() => {
    window.print()
    setTimeout(restaurar, 1000) // por si el navegador no avisa «afterprint»
  }, 150)
}
