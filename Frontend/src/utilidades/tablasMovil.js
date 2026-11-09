// En teléfonos cada tabla se muestra como una lista de tarjetas (global.css, ≤560px): cada celda
// muestra el nombre de su columna, que se copia del encabezado a data-label.

function etiquetar(tabla) {
  const titulos = [...tabla.querySelectorAll(':scope > thead th')].map((th) => th.textContent.trim())
  if (!titulos.length) return
  for (const fila of tabla.querySelectorAll(':scope > tbody > tr')) {
    let columna = 0
    for (const celda of fila.cells) {
      const titulo = celda.colSpan > 1 ? '' : (titulos[columna] ?? '')
      if (celda.dataset.label !== titulo) celda.dataset.label = titulo
      columna += celda.colSpan || 1
    }
  }
}

// Etiqueta las tablas actuales y las que React agregue después
export function etiquetarTablas() {
  let pendiente = false
  const correr = () => {
    pendiente = false
    document.querySelectorAll('.tabla table').forEach(etiquetar)
  }
  new MutationObserver(() => {
    if (!pendiente) {
      pendiente = true
      requestAnimationFrame(correr)
    }
  }).observe(document.body, { childList: true, subtree: true })
  correr()
}
