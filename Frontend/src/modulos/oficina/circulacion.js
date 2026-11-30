// Reservas de celdas y segmentos para los monitos que caminan. Cada cuadro se procesan en orden de prioridad
// determinista: obligaciones primero, después quien lleva más tiempo esperando y, por último, el id estable. El
// que gana reserva las celdas que va a cruzar; el que pierde se detiene, acumula espera y, si hace falta, replanifica
// o se aparta. Así dos monitos no se atraviesan y una espera no se convierte en un bloqueo permanente.
import { estaLibre } from './ruta.js'

export const RADIO_CELDA = 1
export const SEPARACION_CUERPO = 2
export const ESPERA_REPLAN_MS = 700
export const INTERVALO_REPLAN_MS = 1200
export const ESCALON_PRIORIDAD_MS = 900

export function claveCelda(x, y) {
  return `${Math.round(x)},${Math.round(y)}`
}

// Celdas de la rejilla que ocupa un cuerpo de radio «radio» (en celdas).
export function celdasDe(x, y, radio = RADIO_CELDA) {
  const cx = Math.round(x)
  const cy = Math.round(y)
  const celdas = []
  const alcance = Math.max(0, Math.round(radio))
  for (let dy = -alcance; dy <= alcance; dy++) {
    for (let dx = -alcance; dx <= alcance; dx++) {
      if (dx * dx + dy * dy > alcance * alcance) continue
      celdas.push(`${cx + dx},${cy + dy}`)
    }
  }
  return celdas
}

// Celdas que toca un tramo, muestreado a media unidad. Incluye el punto de salida y el de llegada.
export function celdasDelTramo(a, b, radio = RADIO_CELDA) {
  const celdas = new Set()
  if (!a || !b) return celdas
  const largo = Math.hypot(b.x - a.x, b.y - a.y)
  const pasos = Math.max(1, Math.ceil(largo / 0.5))
  for (let i = 0; i <= pasos; i++) {
    const t = i / pasos
    for (const celda of celdasDe(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, radio)) celdas.add(celda)
  }
  return celdas
}

export function distanciaPuntoSegmento(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const largo2 = dx * dx + dy * dy
  if (!(largo2 > 0)) return Math.hypot(p.x - a.x, p.y - a.y)
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / largo2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

function orientacion(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function entre(a, b, c) {
  return Math.min(a.x, b.x) - 1e-9 <= c.x && c.x <= Math.max(a.x, b.x) + 1e-9
    && Math.min(a.y, b.y) - 1e-9 <= c.y && c.y <= Math.max(a.y, b.y) + 1e-9
}

function cruzan(a, b, c, d) {
  const o1 = orientacion(a, b, c)
  const o2 = orientacion(a, b, d)
  const o3 = orientacion(c, d, a)
  const o4 = orientacion(c, d, b)
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true
  if (Math.abs(o1) < 1e-9 && entre(a, b, c)) return true
  if (Math.abs(o2) < 1e-9 && entre(a, b, d)) return true
  if (Math.abs(o3) < 1e-9 && entre(c, d, a)) return true
  if (Math.abs(o4) < 1e-9 && entre(c, d, b)) return true
  return false
}

// ¿Dos movimientos se cruzan o pasan demasiado cerca? Se usa para las reservas de segmento del mismo cuadro.
export function segmentosCercanos(a, b, c, d, separacion = SEPARACION_CUERPO * 0.6) {
  if (cruzan(a, b, c, d)) return true
  return distanciaPuntoSegmento(c, a, b) < separacion
    || distanciaPuntoSegmento(d, a, b) < separacion
    || distanciaPuntoSegmento(a, c, d) < separacion
    || distanciaPuntoSegmento(b, c, d) < separacion
}

// Prioridad determinista: una obligación manda sobre el paseo; después gana quien más ha esperado (en escalones
// de ESCALON_PRIORIDAD_MS) y, a igualdad, el id estable. No depende del orden en que llegue la lista de actores.
export function compararPrioridades(a, b) {
  if (Boolean(a.deber) !== Boolean(b.deber)) return a.deber ? -1 : 1
  const nivelA = Math.floor((Number(a.espera) || 0) / ESCALON_PRIORIDAD_MS)
  const nivelB = Math.floor((Number(b.espera) || 0) / ESCALON_PRIORIDAD_MS)
  if (nivelA !== nivelB) return nivelB - nivelA
  if (a.fase !== b.fase) return a.fase === 'ida' ? -1 : 1
  return String(a.id).localeCompare(String(b.id))
}

export function ordenarCaminantes(caminantes) {
  return [...caminantes].sort((a, b) => compararPrioridades(a.prioridad ?? a, b.prioridad ?? b))
}

export class Circulacion {
  constructor({ separacion = SEPARACION_CUERPO, separacionSegmentos = SEPARACION_CUERPO * 0.6 } = {}) {
    this.separacion = separacion
    this.separacionSegmentos = separacionSegmentos
    this.cuerpos = new Map()
    this.reclamos = new Map()
    this.segmentos = []
  }

  // Carga la posición visible del cuadro anterior de todos los actores. Los que ya se movieron en este cuadro
  // actualizan su cuerpo al confirmar su reserva.
  reiniciar(actores, posiciones) {
    this.cuerpos = new Map()
    this.reclamos = new Map()
    this.segmentos = []
    for (const actor of actores ?? []) {
      const p = posiciones?.[actor.id]
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
      this.cuerpos.set(actor.id, { x: p.x, y: p.y })
    }
  }

  conflictoConCuerpos(id, desde, hasta) {
    for (const [otroId, cuerpo] of this.cuerpos) {
      if (otroId === id) continue
      const minima = distanciaPuntoSegmento(cuerpo, desde, hasta)
      if (minima >= this.separacion) continue
      // Si ya estaba encimado y el movimiento lo aleja, se permite salir del roce.
      const antes = Math.hypot(cuerpo.x - desde.x, cuerpo.y - desde.y)
      const despues = Math.hypot(cuerpo.x - hasta.x, cuerpo.y - hasta.y)
      if (antes < this.separacion && despues > antes + 0.01) continue
      return otroId
    }
    return null
  }

  conflictoConReservas(id, desde, hasta) {
    for (const celda of celdasDelTramo(desde, hasta)) {
      const dueno = this.reclamos.get(celda)
      if (dueno && dueno !== id) return dueno
    }
    for (const tramo of this.segmentos) {
      if (tramo.id === id) continue
      if (segmentosCercanos(desde, hasta, tramo.a, tramo.b, this.separacionSegmentos)) return tramo.id
    }
    return null
  }

  // Intenta reservar el paso de «desde» a «hasta» para un caminante. Devuelve ok y, si falla, quién lo bloquea.
  intentar({ id, desde, hasta }) {
    if (!desde || !hasta) return { ok: false, motivo: 'sin-posicion' }
    const cuerpo = this.conflictoConCuerpos(id, desde, hasta)
    if (cuerpo) return { ok: false, motivo: 'cuerpo', bloqueadoPor: cuerpo }
    const reserva = this.conflictoConReservas(id, desde, hasta)
    if (reserva) return { ok: false, motivo: 'reserva', bloqueadoPor: reserva }
    return { ok: true }
  }

  confirmar({ id, desde, hasta }) {
    for (const celda of celdasDelTramo(desde, hasta)) this.reclamos.set(celda, id)
    this.segmentos.push({ id, a: { x: desde.x, y: desde.y }, b: { x: hasta.x, y: hasta.y } })
    this.cuerpos.set(id, { x: hasta.x, y: hasta.y })
  }
}

// Busca un punto cercano y libre para que el monito bloqueado ceda el paso. Prueba primero los costados y luego
// hacia atrás; nunca devuelve un punto dentro de un mueble ni sobre otro cuerpo.
export function elegirApartado({ x, y, direccion = { x: 1, y: 0 }, rejilla, cuerpos = [], separacion = SEPARACION_CUERPO * 0.9, maximo = 1.6 }) {
  if (!rejilla || !Number.isFinite(x) || !Number.isFinite(y)) return null
  const largo = Math.hypot(direccion.x, direccion.y)
  const base = largo > 0 ? Math.atan2(direccion.y, direccion.x) : 0
  const angulos = [Math.PI / 2, -Math.PI / 2, Math.PI / 3, -Math.PI / 3, (2 * Math.PI) / 3, (-2 * Math.PI) / 3, Math.PI]
  for (const distancia of [0.8, 1.2, maximo]) {
    if (distancia > maximo) continue
    for (const giro of angulos) {
      const a = base + giro
      const px = x + Math.cos(a) * distancia
      const py = y + Math.sin(a) * distancia
      const mx = x + Math.cos(a) * distancia * 0.5
      const my = y + Math.sin(a) * distancia * 0.5
      if (!estaLibre(rejilla, mx, my) || !estaLibre(rejilla, px, py)) continue
      if (cuerpos.some((cuerpo) => Number.isFinite(cuerpo.x) && Number.isFinite(cuerpo.y)
        && Math.hypot(cuerpo.x - px, cuerpo.y - py) < separacion)) continue
      return { x: px, y: py }
    }
  }
  return null
}

export function debeReplanificar({ espera, ahora, ultimoReplan, umbral = ESPERA_REPLAN_MS, intervalo = INTERVALO_REPLAN_MS }) {
  if (!(Number(espera) >= umbral)) return false
  if (!Number.isFinite(ultimoReplan)) return true
  return ahora - ultimoReplan >= intervalo
}
