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
  const etiquetas = { nombre: 'Nombre', objetivos: 'Objetivos', descripcion: 'Descripción', presupuesto: 'Presupuesto', fecha_fin: 'Fin estimado', fecha_inicio: 'Fecha de inicio', non_field_errors: '' }
  return Object.entries(datos).map(([campo, errores]) => {
    const texto = Array.isArray(errores) ? errores.join(' ') : typeof errores === 'string' ? errores : mensajeDe(errores)
    return texto ? `${etiquetas[campo] === '' ? '' : `${etiquetas[campo] || campo}: `}${texto}` : ''
  }).filter(Boolean).join(' ')
}

let refrescando = null

async function fetchConLimite(url, opciones, tiempoMs) {
  try {
    return await fetch(url, { ...opciones, signal: AbortSignal.timeout(tiempoMs) })
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      const escritura = opciones.method && opciones.method !== 'GET'
      throw new ErrorApi(408, { detail: escritura
        ? 'El servidor tardó demasiado en responder. Actualiza la lista antes de volver a guardar para comprobar si se registró.'
        : 'El servidor tardó demasiado en responder. Comprueba la conexión e inténtalo de nuevo.' })
    }
    throw error
  }
}

// Renueva el token access con el refresh
async function refrescar() {
  const tokens = leerTokens()
  if (!tokens?.refresh) return false
  refrescando ??= fetchConLimite(`${PREFIJO_API}${AUTH_REFRESH}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh: tokens.refresh }),
  }, 15000)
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
  const tokens = leerTokens()
  const esFormulario = datos instanceof FormData
  const respuesta = await fetchConLimite(`${PREFIJO_API}${ruta}`, {
    method: metodo,
    headers: {
      ...(datos && !esFormulario ? { 'Content-Type': 'application/json' } : {}),
      ...(tokens?.access ? { Authorization: `Bearer ${tokens.access}` } : {}),
    },
    body: datos ? (esFormulario ? datos : JSON.stringify(datos)) : undefined,
  }, esFormulario || formato === 'blob' ? 60000 : metodo === 'GET' ? 15000 : 30000)

  if (respuesta.status === 401 && reintento && tokens?.refresh) {
    if (await refrescar()) return api(ruta, { metodo, datos, reintento: false, formato })
    guardarTokens(null)
    window.dispatchEvent(new Event('sesion-expirada'))
  }
  if (respuesta.status === 204) return null
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, await respuesta.json().catch(() => null))
  return formato === 'blob' ? respuesta.blob() : respuesta.json().catch(() => null)
}

export async function descargar(ruta, nombre) {
  const archivo = await api(ruta, { formato: 'blob' })
  const url = URL.createObjectURL(archivo)
  const enlace = document.createElement('a')
  enlace.href = url; enlace.download = nombre; document.body.appendChild(enlace)
  enlace.click(); enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
