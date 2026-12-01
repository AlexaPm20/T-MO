// Una sola pestaña activa por navegador. La pestaña nueva avisa a las demás; la anterior queda bloqueada.
// No cierra sesión ni borra tokens: la sesión es la misma, solo se evita trabajar en dos pestañas a la vez.
const CANAL = 'tmo-pestana-unica'
const CLAVE = 'tmo-pestana-activa'

const nuevoId = () => {
  try { return crypto.randomUUID() } catch { return `${Date.now()}-${Math.random()}` }
}

export function reclamarPestana(alBloquear) {
  const id = nuevoId()
  let cerrado = false
  let canal = null
  const bloquear = () => { if (!cerrado) alBloquear() }

  if ('BroadcastChannel' in window) {
    canal = new BroadcastChannel(CANAL)
    canal.onmessage = (evento) => {
      if (evento.data?.tipo === 'tomar-control' && evento.data.id !== id) bloquear()
    }
    canal.postMessage({ tipo: 'tomar-control', id })
  }

  const alCambiarAlmacen = (evento) => {
    if (evento.key !== CLAVE || !evento.newValue) return
    try {
      const activa = JSON.parse(evento.newValue)
      if (activa?.id && activa.id !== id) bloquear()
    } catch { /* valor ajeno: se ignora */ }
  }
  window.addEventListener('storage', alCambiarAlmacen)
  try { localStorage.setItem(CLAVE, JSON.stringify({ id, ts: Date.now() })) } catch { /* sin almacenamiento */ }

  return () => {
    cerrado = true
    window.removeEventListener('storage', alCambiarAlmacen)
    if (canal) {
      canal.postMessage({ tipo: 'liberar', id })
      canal.close()
    }
    try {
      const activa = JSON.parse(localStorage.getItem(CLAVE) || 'null')
      if (activa?.id === id) localStorage.removeItem(CLAVE)
    } catch { /* sin almacenamiento */ }
  }
}
