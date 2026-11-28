// Rutas por los pasillos: una cuadrícula de 1 x 1 sobre el plano (100 x 100) donde muros y muebles grandes son
// obstáculos. A* busca el camino y después se recorta a tramos rectos con línea de vista.
import { BANCOS_BARRA, MUROS, OBSTACULOS } from './datos'

const LADO = 100
const HOLGURA = 0.9 // medio cuerpo del personaje
const HOLGURA_PUESTO = 0.2 // el escritorio no debe tapar la silla ni cerrar el pasillo entre puestos

function marcarRect(rejilla, x1, y1, x2, y2, holgura = HOLGURA) {
  for (let y = Math.max(0, Math.floor(y1 - holgura)); y <= Math.min(LADO - 1, Math.ceil(y2 + holgura)); y++) {
    for (let x = Math.max(0, Math.floor(x1 - holgura)); x <= Math.min(LADO - 1, Math.ceil(x2 + holgura)); x++) {
      rejilla[y * LADO + x] = 1
    }
  }
}

// Escritorio de cada puesto (x, y es la silla): el mueble queda detrás de ella y deja libre el asiento y el pasillo.
export const rectEscritorio = ({ x, y }) => [x - 3.2, y - 5.1, x + 3.2, y - 1.8]

// Los bancos de la barra se marcan solo en su fila para dejar el pasillo de atrás libre.
const rectBancoBarra = ({ x, y }) => [x - 0.6, y, x + 0.6, y]

// La silla ocupa su espacio: nadie más pasa por el asiento. Al iniciar o terminar una ruta se libera solo la
// zona del asiento propio (ver rejillaDeRuta), para que su dueño pueda entrar y salir.
const rectAsiento = ({ x, y }) => [x - 0.6, y - 0.6, x + 0.6, y + 0.6]

// «extras» son obstáculos temporales, como la decoración del día libre.
export function crearRejilla(puestos = [], extras = []) {
  const rejilla = new Uint8Array(LADO * LADO)
  for (const m of MUROS) marcarRect(rejilla, Math.min(m.x1, m.x2), Math.min(m.y1, m.y2), Math.max(m.x1, m.x2), Math.max(m.y1, m.y2))
  for (const r of OBSTACULOS) marcarRect(rejilla, ...r)
  for (const r of extras) marcarRect(rejilla, ...r)
  // Los bancos altos ocupan su fila; el pasillo de atrás queda libre para llegar a los demás.
  for (const b of BANCOS_BARRA) marcarRect(rejilla, ...rectBancoBarra(b), 0)
  for (const p of puestos) {
    marcarRect(rejilla, ...rectEscritorio(p), HOLGURA_PUESTO)
    marcarRect(rejilla, ...rectAsiento(p), HOLGURA_PUESTO)
  }
  return rejilla
}

const celda = (v) => Math.max(0, Math.min(LADO - 1, Math.round(v)))
const libre = (rejilla, x, y) => x >= 0 && y >= 0 && x < LADO && y < LADO && !rejilla[y * LADO + x]
// ¿Se puede estar parado en ese punto del plano (sin muro ni mueble)?
export const estaLibre = (rejilla, x, y) => libre(rejilla, Math.round(x), Math.round(y))

// Al empezar o terminar en un asiento, se libera solo su zona inmediata: así el dueño entra y sale, pero la
// ruta no atraviesa las sillas de los demás.
const RADIO_DESPEJE = 1.5
function rejillaDeRuta(rejilla, desde, hasta) {
  let copia = null
  for (const p of [desde, hasta]) {
    const cx = Math.round(p.x)
    const cy = Math.round(p.y)
    // El destino siempre tiene un pequeño acceso libre; el origen solo si está dentro de un asiento.
    if (p !== hasta && libre(rejilla, cx, cy)) continue
    if (!copia) copia = new Uint8Array(rejilla)
    for (let y = Math.max(0, Math.floor(p.y - RADIO_DESPEJE)); y <= Math.min(LADO - 1, Math.ceil(p.y + RADIO_DESPEJE)); y++) {
      for (let x = Math.max(0, Math.floor(p.x - RADIO_DESPEJE)); x <= Math.min(LADO - 1, Math.ceil(p.x + RADIO_DESPEJE)); x++) {
        copia[y * LADO + x] = 0
      }
    }
  }
  return copia || rejilla
}

// Si el punto cae dentro de un obstáculo (un asiento junto a la mesa), se usa la celda libre más cercana para la
// búsqueda; el último tramo llega igual al punto exacto.
function celdaLibre(rejilla, x, y) {
  const cx = celda(x)
  const cy = celda(y)
  if (libre(rejilla, cx, cy)) return [cx, cy]
  for (let radio = 1; radio < 12; radio++) {
    for (let dy = -radio; dy <= radio; dy++) {
      for (let dx = -radio; dx <= radio; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === radio && libre(rejilla, cx + dx, cy + dy)) return [cx + dx, cy + dy]
      }
    }
  }
  return [cx, cy]
}

function hayVista(rejilla, a, b) {
  // Recorrido de celdas (supercover): revisa todas las celdas que toca la línea, no solo puntos muestreados.
  let x = Math.floor(a.x)
  let y = Math.floor(a.y)
  const x1 = Math.floor(b.x)
  const y1 = Math.floor(b.y)
  const dx = Math.abs(x1 - x)
  const dy = Math.abs(y1 - y)
  const sx = x < x1 ? 1 : -1
  const sy = y < y1 ? 1 : -1
  let error = dx - dy
  for (;;) {
    if (!libre(rejilla, x, y)) return false
    if (x === x1 && y === y1) return true
    const e2 = 2 * error
    // Si el trazo avanza en diagonal, revisa también las dos celdas de los lados: no debe colarse por
    // la esquina entre dos muebles.
    if (e2 > -dy && e2 < dx && (!libre(rejilla, x + sx, y) || !libre(rejilla, x, y + sy))) return false
    if (e2 > -dy) { error -= dy; x += sx }
    if (e2 < dx) { error += dx; y += sy }
  }
}

// Revisa que una ruta simplificada no haya dejado ningún tramo escondido entre muebles.
function tramosVisibles(rejilla, ruta) {
  for (let i = 1; i < ruta.length; i++) {
    if (!hayVista(rejilla, ruta[i - 1], ruta[i])) return false
  }
  return true
}

// Montículo binario mínimo para la lista abierta de A*, en arreglos paralelos (sin crear objetos por nodo).
class Monticulo {
  constructor() { this.nodos = []; this.prioridades = [] }
  get vacio() { return this.nodos.length === 0 }
  meter(nodo, prioridad) {
    const n = this.nodos
    const p = this.prioridades
    let i = n.length
    n.push(nodo)
    p.push(prioridad)
    while (i > 0) {
      const padre = (i - 1) >> 1
      if (p[padre] <= prioridad) break
      n[i] = n[padre]
      p[i] = p[padre]
      i = padre
    }
    n[i] = nodo
    p[i] = prioridad
  }
  sacar() {
    const n = this.nodos
    const p = this.prioridades
    const tope = n[0]
    const nodo = n.pop()
    const prioridad = p.pop()
    if (n.length) {
      let i = 0
      for (;;) {
        const a = 2 * i + 1
        if (a >= n.length) break
        const b = a + 1
        const menor = b < n.length && p[b] < p[a] ? b : a
        if (p[menor] >= prioridad) break
        n[i] = n[menor]
        p[i] = p[menor]
        i = menor
      }
      n[i] = nodo
      p[i] = prioridad
    }
    return tope
  }
}

const VECINOS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]

// Devuelve los puntos del camino de «desde» a «hasta» (incluidos). Sin camino posible, va en línea recta.
export function buscarRuta(rejilla, desde, hasta) {
  if (!rejilla) return [desde, hasta]
  const mapa = rejillaDeRuta(rejilla, desde, hasta)
  if (hayVista(mapa, desde, hasta)) return [desde, hasta]
  const [sx, sy] = celdaLibre(mapa, desde.x, desde.y)
  const [gx, gy] = celdaLibre(mapa, hasta.x, hasta.y)
  const inicio = sy * LADO + sx
  let meta = gy * LADO + gx
  const costo = new Float32Array(LADO * LADO).fill(Infinity)
  const previo = new Int32Array(LADO * LADO).fill(-1)
  const cerrada = new Uint8Array(LADO * LADO)
  const abierta = new Monticulo()
  costo[inicio] = 0
  abierta.meter(inicio, 0)
  while (!abierta.vacio) {
    const actual = abierta.sacar()
    if (cerrada[actual]) continue // entrada vieja: ya se visitó con un costo menor
    cerrada[actual] = 1
    if (actual === meta) break
    const x = actual % LADO
    const y = (actual - x) / LADO
    for (const [dx, dy, paso] of VECINOS) {
      const nx = x + dx
      const ny = y + dy
      if (!libre(mapa, nx, ny)) continue
      if (dx && dy && (!libre(mapa, x + dx, y) || !libre(mapa, x, y + dy))) continue // sin cortar esquinas
      const vecino = ny * LADO + nx
      const nuevo = costo[actual] + paso
      if (nuevo < costo[vecino]) {
        costo[vecino] = nuevo
        previo[vecino] = actual
        abierta.meter(vecino, nuevo + Math.hypot(gx - nx, gy - ny))
      }
    }
  }
  if (previo[meta] === -1 && meta !== inicio) {
    // Sin ruta completa: se acerca a la celda alcanzable más cercana al destino, pero nunca cruza un obstáculo.
    let cercana = -1
    let menor = Infinity
    for (let c = 0; c < LADO * LADO; c++) {
      if (!cerrada[c] || costo[c] === Infinity) continue
      const x = c % LADO
      const y = (c - x) / LADO
      const distancia = Math.hypot(gx - x, gy - y)
      if (distancia < menor) {
        menor = distancia
        cercana = c
      }
    }
    if (cercana === -1 || cercana === inicio) return [desde]
    meta = cercana
  }

  const celdas = []
  for (let c = meta; c !== -1; c = previo[c]) celdas.push({ x: c % LADO, y: Math.floor(c / LADO) })
  celdas.reverse()
  const puntos = [desde, ...celdas, hasta]
  // Desde cada quiebre se busca el punto más lejano con línea de vista libre. Así ningún tramo, ni el
  // último, se cuela entre dos sillas o muebles.
  const ruta = [puntos[0]]
  let i = 0
  while (i < puntos.length - 1) {
    let siguiente = i + 1
    for (let k = puntos.length - 1; k > i; k--) {
      if (hayVista(mapa, puntos[i], puntos[k])) { siguiente = k; break }
    }
    ruta.push(puntos[siguiente])
    i = siguiente
  }
  if (tramosVisibles(mapa, ruta)) return ruta
  // Si la simplificación falló, se usa el camino crudo del A*; sus celdas consecutivas sí son seguras.
  return puntos
}

export function largoRuta(ruta) {
  let total = 0
  for (let i = 1; i < ruta.length; i++) total += Math.hypot(ruta[i].x - ruta[i - 1].x, ruta[i].y - ruta[i - 1].y)
  return total
}

// Punto a cierta distancia recorrida sobre la ruta.
export function puntoEn(ruta, distancia) {
  let resta = distancia
  for (let i = 1; i < ruta.length; i++) {
    const a = ruta[i - 1]
    const b = ruta[i]
    const tramo = Math.hypot(b.x - a.x, b.y - a.y)
    if (resta <= tramo) {
      const t = tramo ? resta / tramo : 1
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    }
    resta -= tramo
  }
  return ruta[ruta.length - 1]
}
