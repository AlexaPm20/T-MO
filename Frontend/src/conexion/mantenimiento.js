// Modo mantenimiento del sitio (durante un deploy): el servidor contesta 503 con la cabecera X-Mantenimiento en todas
// las rutas. Aquí se detecta, venga de la API (cliente.js) o del sondeo a /latido, y componentes/AvisoMantenimiento.jsx
// lo muestra. Una vez detectado se queda así hasta recargar la página.
// Un 503 sin la cabecera, un 502 o la red caída no son mantenimiento.

let activo = false
let sondeando = false
let ultimoSondeo = 0
const oyentes = new Set()

const CADA_VISIBLE = 15_000
const CADA_OCULTA = 60_000

export const enMantenimiento = () => activo

// Para useSyncExternalStore
export function suscribirMantenimiento(alCambiar) {
  oyentes.add(alCambiar)
  return () => oyentes.delete(alCambiar)
}

// Revisa una respuesta del servidor; true si es la del modo mantenimiento
export function revisarMantenimiento(respuesta) {
  if (respuesta.status !== 503 || !respuesta.headers.has('X-Mantenimiento')) return false
  if (!activo) {
    activo = true
    oyentes.forEach((avisar) => avisar())
  }
  return true
}

// Pregunta a /latido, que contesta Caddy (204, sin pasar por Django). Su bitácora también sirve para contar cuántas
// personas hay conectadas. Solo en producción: Vite no tiene esa ruta.
export async function sondearMantenimiento() {
  if (!import.meta.env.PROD || activo || sondeando || !navigator.onLine) return
  sondeando = true
  ultimoSondeo = Date.now()
  try {
    revisarMantenimiento(await fetch('/latido', { cache: 'no-store', signal: AbortSignal.timeout(10_000) }))
  } catch {
    // sin red o servidor caído: no es mantenimiento
  } finally {
    sondeando = false
  }
}

// Único temporizador del latido: cada 15 s con la pestaña a la vista; oculta, solo el latido por minuto que cuenta a
// quien tiene sesión.
export function iniciarSondeo(haySesion) {
  if (!import.meta.env.PROD) return
  const revisar = () => {
    if (!document.hidden) sondearMantenimiento()
    else if (haySesion() && Date.now() - ultimoSondeo >= CADA_OCULTA - 1000) sondearMantenimiento()
  }
  revisar()
  setInterval(revisar, CADA_VISIBLE)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sondearMantenimiento() })
  // Una página diferida que no se pudo descargar también puede ser el mantenimiento
  window.addEventListener('vite:preloadError', sondearMantenimiento)
}
