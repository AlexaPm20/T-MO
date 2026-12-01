// Cliente de la API REST (Django) con JWT: access en cada petición y refresh automático al expirar.

// Variables de la API (rutas del backend)
import { AUTH_REFRESH, PREFIJO_API } from '../modulos/api'

const CLAVE = 'gestion-equipos.tokens'

// Lee los tokens JWT guardados
export function leerTokens() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) ?? null
  } catch {
    return null
  }
}

// Guarda o borra los tokens JWT
export function guardarTokens(tokens) {
  try {
    if (tokens) localStorage.setItem(CLAVE, JSON.stringify(tokens))
    else localStorage.removeItem(CLAVE)
  } catch {
    // almacenamiento bloqueado: la sesión dura lo que la pestaña
  }
}

export class ErrorApi extends Error {
  constructor(status, datos) {
    super(mensajeDe(datos) || `Error ${status}`)
    this.status = status
    this.datos = datos
  }
}

// Primer mensaje de error legible de la respuesta de la API
function mensajeDe(datos) {
  if (!datos || typeof datos !== 'object') return ''
  if (typeof datos.detail === 'string') return datos.detail
  const primero = Object.values(datos)[0]
  return Array.isArray(primero) ? String(primero[0]) : typeof primero === 'string' ? primero : ''
}

let refrescando = null

// Renueva el token access con el refresh
async function refrescar() {
  const tokens = leerTokens()
  if (!tokens?.refresh) return false
  refrescando ??= fetch(`${PREFIJO_API}${AUTH_REFRESH}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh: tokens.refresh }),
  })
    .then(async (r) => {
      if (!r.ok) return false
      guardarTokens({ ...tokens, ...(await r.json()) })
      return true
    })
    .finally(() => { refrescando = null })
  return refrescando
}

// Petición a la API con el token; reintenta una vez si expiró
export async function api(ruta, { metodo = 'GET', datos, reintento = true, formato = 'json' } = {}) {
  if (metodo !== 'GET' && typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ErrorApi(0, { detail: 'Sin conexión. Los cambios no se guardaron; vuelve a intentarlo cuando regrese la red.' })
  }
  const tokens = leerTokens()
  const esFormulario = datos instanceof FormData
  let respuesta
  try {
    respuesta = await fetch(`${PREFIJO_API}${ruta}`, {
      method: metodo,
      headers: {
        ...(datos && !esFormulario ? { 'Content-Type': 'application/json' } : {}),
        ...(tokens?.access ? { Authorization: `Bearer ${tokens.access}` } : {}),
      },
      body: datos ? (esFormulario ? datos : JSON.stringify(datos)) : undefined,
    })
  } catch {
    throw new ErrorApi(0, { detail: 'No se pudo conectar con el servidor. Revisa tu conexión y vuelve a intentarlo.' })
  }

  if (respuesta.status === 401 && reintento && tokens?.refresh) {
    if (await refrescar()) return api(ruta, { metodo, datos, reintento: false, formato })
    guardarTokens(null)
    window.dispatchEvent(new Event('sesion-expirada'))
  }
  if (respuesta.status === 204) return null
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, await respuesta.json().catch(() => null))
  return formato === 'blob' ? respuesta.blob() : respuesta.json().catch(() => null)
}

// Descarga un archivo de la API con el token y lo guarda con su nombre
export async function descargar(ruta, nombre) {
  const url = URL.createObjectURL(await api(ruta, { formato: 'blob' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
