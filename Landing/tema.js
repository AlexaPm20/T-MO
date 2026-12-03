// Tema de la portada: se aplica antes del primer pintado para que no haya destello.
// Sin preferencia guardada sigue al sistema; el botón (landing.js) guarda la elección.
;(() => {
  const clave = 'tmo-tema'
  const raiz = document.documentElement
  const medio = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)')
  let guardado = null
  try {
    guardado = localStorage.getItem(clave)
  } catch {
    // Sin almacenamiento: solo se sigue al sistema durante esta visita.
  }
  const elegido = guardado === 'claro' || guardado === 'oscuro'
  const tema = elegido ? guardado : medio && medio.matches ? 'oscuro' : 'claro'
  raiz.dataset.tema = tema
  // La clase avisa que el botón de tema puede mostrarse; sin JS no se ofrece un control muerto.
  raiz.classList.add('js-tema')
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', tema === 'oscuro' ? '#0D1020' : '#f0f1f7')
})()
