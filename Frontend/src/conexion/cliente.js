// Cliente de la API REST (Django) con JWT: access en cada petición y refresh automático al expirar.

import { enMantenimiento, revisarMantenimiento } from './mantenimiento'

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

// Guarda o borra los tokens JWT y reprograma la renovación anticipada.
export function guardarTokens(tokens) {
  try {
    if (tokens) localStorage.setItem(CLAVE, JSON.stringify(tokens))
    else localStorage.removeItem(CLAVE)
  } catch {
    // almacenamiento bloqueado: la sesión dura lo que la pestaña
  }
  if (tokens) programarRefresco()
  else if (temporizador) { clearTimeout(temporizador); temporizador = null }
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
let temporizador = null
const MARGEN_REFRESCO = 5 * 60 * 1000

function expiracion(token) {
  try {
    const base = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const conRelleno = base + '='.repeat((4 - (base.length % 4)) % 4)
    return JSON.parse(atob(conRelleno)).exp * 1000
  } catch { return 0 }
}

// Renueva el pase de acceso antes de que caduque. Una sola petición aunque coincidan varias llamadas.
async function refrescar() {
  const tokens = leerTokens()
  if (!tokens?.refresh) return 'auth'
  if (enMantenimiento() || (typeof navigator !== 'undefined' && !navigator.onLine)) return false
  refrescando ??= fetch(`${PREFIJO_API}${AUTH_REFRESH}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh: tokens.refresh }),
  })
    .then(async (r) => {
      revisarMantenimiento(r)
      if (r.status === 401 || r.status === 403) return 'auth'
      if (!r.ok) return false
      guardarTokens({ ...tokens, ...(await r.json()) })
      return true
    })
    .catch(() => false)
    .finally(() => { refrescando = null })
  return refrescando
}

function manejarRenovacion(resultado) {
  if (resultado === true) return
  if (resultado === 'auth' && typeof window !== 'undefined') {
    guardarTokens(null)
    window.dispatchEvent(new Event('sesion-expirada'))
    return
  }
  // Un fallo de red se reintenta; no se cierra la sesión por un corte momentáneo.
  if (typeof navigator === 'undefined' || navigator.onLine) {
    temporizador = setTimeout(programarRefresco, 30_000)
  }
}

// Programa una renovación cinco minutos antes (o al 20 % si falta menos) del vencimiento.
export function programarRefresco() {
  if (temporizador) { clearTimeout(temporizador); temporizador = null }
  const tokens = leerTokens()
  if (!tokens?.access) return
  const restante = expiracion(tokens.access) - Date.now()
  if (!restante) return
  if (restante <= 0) {
    refrescar().then(manejarRenovacion)
    return
  }
  const margen = Math.min(MARGEN_REFRESCO, Math.max(15_000, restante * 0.2))
  const espera = Math.max(5_000, restante - margen)
  temporizador = setTimeout(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      temporizador = setTimeout(programarRefresco, 30_000)
      return
    }
    refrescar().then(manejarRenovacion)
  }, espera)
}

// En mantenimiento la petición queda en espera hasta recargar (lo pide AvisoMantenimiento): así no hay errores en pantalla,
// reintentos ni temporizadores golpeando al servidor. Con `esperar: false` falla, para quien deba seguir de todos modos.
function pausa(esperar) {
  if (esperar) return new Promise(() => {})
  throw new ErrorApi(503, { detail: 'Estamos en mantenimiento.' })
}

// Petición a la API con el token; reintenta una vez si expiró
export async function api(ruta, { metodo = 'GET', datos, reintento = true, formato = 'json', esperar = true } = {}) {
  if (enMantenimiento()) return pausa(esperar)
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
    if (enMantenimiento()) return pausa(esperar)
    throw new ErrorApi(0, { detail: 'No se pudo conectar con el servidor. Revisa tu conexión y vuelve a intentarlo.' })
  }
  if (revisarMantenimiento(respuesta)) return pausa(esperar)

  if (respuesta.status === 401 && reintento && tokens?.refresh) {
    const resultado = await refrescar()
    if (resultado === true) return api(ruta, { metodo, datos, reintento: false, formato, esperar })
    if (resultado === 'auth') {
      guardarTokens(null)
      window.dispatchEvent(new Event('sesion-expirada'))
    }
  }
  if (!respuesta.ok && enMantenimiento()) return pausa(esperar)
  if (respuesta.status === 204) return null
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, await respuesta.json().catch(() => null))
  return formato === 'blob' ? respuesta.blob() : respuesta.json().catch(() => null)
}

// Descarga un archivo de la API con el token y lo guarda con su nombre
if (typeof window !== 'undefined') {
  window.addEventListener('online', programarRefresco)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) programarRefresco() })
  programarRefresco()
}

// Guarda un archivo como descarga directa del navegador, con su nombre. Sirve para lo que llega de la API y para lo que
// ya está en memoria (por ejemplo, el PDF de la vista rápida).
export function guardarArchivo(blob, nombre) {
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.append(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// Descarga un archivo de la API con el token y lo guarda con su nombre
export async function descargar(ruta, nombre) {
  guardarArchivo(await api(ruta, { formato: 'blob' }), nombre)
}
