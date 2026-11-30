// Rutas por los pasillos: una cuadrícula de 1 x 1 sobre el plano lógico (120 x 120) donde muros y muebles grandes
// son obstáculos. A* busca el camino y después se recorta a tramos rectos con línea de vista.
import { BANCOS_BARRA, CAMA_MEDIDAS, MUROS, OBSTACULOS, camasPara, camasParaSlots } from './datos.js'
import { ESCALA as ESCALA_PLANO, LADO_LOGICO } from './plano.js'

const LADO = LADO_LOGICO
// El lado lógico se exporta para validar posiciones venidas de la escena sin duplicar el número en motor.js.
export const LADO_REJILLA = LADO
// Radio con el que se inflan muros, muebles y camas. Un monito nunca debe quedar a menos de esta distancia.
export const RADIO_PERSONAJE = 2
const HOLGURA = RADIO_PERSONAJE
const HOLGURA_PUESTO = 0.2 // al desactivar el radio, el escritorio conserva su margen chico de siempre
// Medidas de la cama tal como se dibujan en Muebles.jsx, en unidades del plano.
const LARGO_CAMA = CAMA_MEDIDAS.largo / ESCALA_PLANO
const ANCHO_CAMA = CAMA_MEDIDAS.ancho / ESCALA_PLANO
const CABECERA_CAMA = 0.33
const DESPLAZAMIENTO_CAMA = CAMA_MEDIDAS.desplazamientoX / ESCALA_PLANO

// Opciones flexibles: se acepta un número (el radio) o un objeto. Así las llamadas antiguas siguen funcionando.
function opcionesDe(opciones, defecto = {}) {
  if (typeof opciones === 'number') return { ...defecto, radio: opciones }
  return { ...defecto, ...(opciones ?? {}) }
}

function radioDe(opciones, nombre, defecto) {
  const valor = opciones?.[nombre]
  if (Number.isFinite(valor)) return Math.max(0, valor)
  if (Number.isFinite(opciones?.holgura)) return Math.max(0, opciones.holgura)
  return defecto
}

// Marca los centros de celda que quedan dentro del rectángulo inflado. Con radio 0 se incluye el borde; con radio
// positivo se exige estar a más de «radio» unidades, de modo que un pasillo de 4 unidades deja pasar por el centro.
function marcarRect(rejilla, x1, y1, x2, y2, radio = HOLGURA) {
  const ax = Math.min(x1, x2)
  const bx = Math.max(x1, x2)
  const ay = Math.min(y1, y2)
  const by = Math.max(y1, y2)
  let desdeX
  let hastaX
  let desdeY
  let hastaY
  if (radio > 0) {
    desdeX = Math.floor(ax - radio) + 1
    hastaX = Math.ceil(bx + radio) - 1
    desdeY = Math.floor(ay - radio) + 1
    hastaY = Math.ceil(by + radio) - 1
  } else {
    desdeX = Math.ceil(ax)
    hastaX = Math.floor(bx)
    desdeY = Math.ceil(ay)
    hastaY = Math.floor(by)
  }
  desdeX = Math.max(0, desdeX)
  hastaX = Math.min(LADO - 1, hastaX)
  desdeY = Math.max(0, desdeY)
  hastaY = Math.min(LADO - 1, hastaY)
  for (let y = desdeY; y <= hastaY; y++) {
    for (let x = desdeX; x <= hastaX; x++) rejilla[y * LADO + x] = 1
  }
}

// Escritorio de cada puesto (x, y es la silla): el mueble de 2.4 × 1.8 m queda detrás de ella y deja libre el
// asiento y el pasillo. En el plano, la silla está 4.3 unidades delante del centro del escritorio.
export const rectEscritorio = ({ x, y }) => [x - 4, y - 7.3, x + 4, y - 1.3]

// Los bancos de la barra se marcan solo en su fila para dejar el pasillo de atrás libre.
const rectBancoBarra = ({ x, y }) => [x - 0.6, y, x + 0.6, y]

// La silla ocupa su espacio: nadie más pasa por el asiento. La ruta termina en el punto libre más cercano y el
// motor se encarga de la postura final (sentarse, acostarse, etc.).
const rectAsiento = ({ x, y }) => [x - 0.6, y - 0.6, x + 0.6, y + 0.6]

// Cama completa, incluida la cabecera. La orientación coincide con Muebles.jsx: giro 0 apunta la cabecera a +x,
// giro 1 a −y, giro 2 a −x y giro 3 a +y.
export function rectCama({ x, y, giro = 0 }) {
  const cuartos = ((Math.round(Number(giro) / (Math.PI / 2)) % 4) + 4) % 4
  const cx = x + (cuartos % 2 === 0 ? DESPLAZAMIENTO_CAMA : 0)
  const cy = y - (cuartos % 2 === 1 ? DESPLAZAMIENTO_CAMA : 0)
  if (cuartos % 2 === 0) {
    const izquierda = cuartos === 2 ? CABECERA_CAMA : 0
    const derecha = cuartos === 0 ? CABECERA_CAMA : 0
    return [cx - LARGO_CAMA / 2 - izquierda, cy - ANCHO_CAMA / 2, cx + LARGO_CAMA / 2 + derecha, cy + ANCHO_CAMA / 2]
  }
  const arriba = cuartos === 3 ? CABECERA_CAMA : 0
  const abajo = cuartos === 1 ? CABECERA_CAMA : 0
  return [cx - ANCHO_CAMA / 2, cy - LARGO_CAMA / 2 - abajo, cx + ANCHO_CAMA / 2, cy + LARGO_CAMA / 2 + arriba]
}

// «extras» son obstáculos temporales, como la decoración del día libre. El quinto valor de un rectángulo, si
// existe, es un margen mínimo; el radio de la ruta se aplica igual cuando es mayor.
// Opciones: «radio» (por defecto 2), «radioPuesto», «radioBanco» y «camas» (false para no agregar las camas).
export function crearRejilla(puestos = [], extras = [], opciones = {}) {
  if (!Array.isArray(extras)) {
    opciones = extras ?? {}
    extras = []
  }
  const op = opcionesDe(opciones, { radio: HOLGURA, camas: true })
  const radio = radioDe(op, 'radio', HOLGURA)
  const radioPuesto = radioDe(op, 'radioPuesto', Math.max(HOLGURA_PUESTO, radio))
  const radioBanco = radioDe(op, 'radioBanco', 0)
  const rejilla = new Uint8Array(LADO * LADO)
  for (const m of MUROS) {
    marcarRect(rejilla, Math.min(m.x1, m.x2), Math.min(m.y1, m.y2), Math.max(m.x1, m.x2), Math.max(m.y1, m.y2), radio)
  }
  for (const r of OBSTACULOS) marcarRect(rejilla, r[0], r[1], r[2], r[3], radio)
  for (const r of extras) marcarRect(rejilla, r[0], r[1], r[2], r[3], Math.max(radio, r[4] ?? 0))
  for (const b of BANCOS_BARRA) marcarRect(rejilla, ...rectBancoBarra(b), radioBanco)
  for (const p of puestos) {
    marcarRect(rejilla, ...rectEscritorio(p), radioPuesto)
    marcarRect(rejilla, ...rectAsiento(p), radioPuesto)
  }
  // Las camas dependen de cuántos integrantes hay; sin ellas la rejilla no coincide con lo que se ve en el dormitorio.
  if (op.camas !== false) {
    const camas = Array.isArray(op.camas)
      ? op.camas
      : puestos.some((puesto) => Number.isInteger(puesto.camaSlot))
        ? camasParaSlots(puestos.filter((puesto) => Number.isInteger(puesto.camaSlot)).map((puesto) => puesto.camaSlot))
        : camasPara(puestos.length)
    for (const cama of camas) marcarRect(rejilla, ...rectCama(cama), radio)
  }
  return rejilla
}

const celda = (v) => Math.max(0, Math.min(LADO - 1, Math.round(v)))
const libre = (rejilla, x, y) => x >= 0 && y >= 0 && x < LADO && y < LADO && !rejilla[y * LADO + x]

// Revisa la celda y, si se pide radio, también las celdas cuyo centro cae dentro de ese radio.
function libreRadio(rejilla, x, y, radio) {
  if (radio <= 0) return libre(rejilla, x, y)
  const alcance = Math.ceil(radio)
  const r2 = radio * radio
  for (let dy = -alcance; dy <= alcance; dy++) {
    for (let dx = -alcance; dx <= alcance; dx++) {
      if (dx * dx + dy * dy > r2) continue
      if (!libre(rejilla, x + dx, y + dy)) return false
    }
  }
  return true
}

// ¿Se puede estar parado en ese punto del plano (sin muro ni mueble)? El cuarto argumento es un radio opcional de
// despeje adicional; por defecto basta con que la celda esté libre, como antes.
export function estaLibre(rejilla, x, y, opciones = 0) {
  const radio = typeof opciones === 'number' ? opciones : (opciones?.radio ?? 0)
  const cx = Math.round(x)
  const cy = Math.round(y)
  if (cx < 0 || cy < 0 || cx >= LADO || cy >= LADO) return false
  return libreRadio(rejilla, cx, cy, Math.max(0, Number(radio) || 0))
}

// Copia de la rejilla con celdas temporales bloqueadas alrededor de otros actores. Se usa para replanificar una
// ruta cuando el pasillo está ocupado, sin modificar la rejilla permanente de muebles y muros.
export function rejillaConBloqueos(rejilla, puntos = [], radio = 1) {
  const copia = new Uint8Array(rejilla)
  const alcance = Math.max(0, Math.round(Number(radio) || 0))
  for (const punto of puntos ?? []) {
    if (!punto || !Number.isFinite(punto.x) || !Number.isFinite(punto.y)) continue
    const cx = Math.max(0, Math.min(LADO - 1, Math.round(punto.x)))
    const cy = Math.max(0, Math.min(LADO - 1, Math.round(punto.y)))
    for (let dy = -alcance; dy <= alcance; dy++) {
      for (let dx = -alcance; dx <= alcance; dx++) {
        if (dx * dx + dy * dy > alcance * alcance) continue
        const x = cx + dx
        const y = cy + dy
        if (x >= 0 && y >= 0 && x < LADO && y < LADO) copia[y * LADO + x] = 1
      }
    }
  }
  return copia
}

// La celda libre más cercana al punto, en distancia euclidiana. Si no hay ninguna, devuelve la celda original.
function celdaLibre(rejilla, x, y, radio = 0) {
  const cx = celda(x)
  const cy = celda(y)
  if (libreRadio(rejilla, cx, cy, radio)) return [cx, cy]
  let mejor = null
  let mejorDist = Infinity
  for (let r = 1; r <= LADO && r <= Math.ceil(mejorDist); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        if (!libreRadio(rejilla, cx + dx, cy + dy, radio)) continue
        const distancia = dx * dx + dy * dy
        if (distancia < mejorDist) {
          mejorDist = distancia
          mejor = [cx + dx, cy + dy]
        }
      }
    }
  }
  return mejor ?? [cx, cy]
}

// Punto de llegada libre para un destino que puede caer dentro de un mueble (una silla, una cama o una mesa).
// Si el punto ya está libre se conserva; si no, se devuelve el centro de la celda libre más cercana.
export function puntoLlegada(rejilla, x, y, opciones = {}) {
  const radio = typeof opciones === 'number' ? opciones : (opciones?.radio ?? 0)
  if (estaLibre(rejilla, x, y, radio)) return { x, y }
  const [cx, cy] = celdaLibre(rejilla, x, y, radio)
  return { x: cx, y: cy }
}

// Recorrido de celdas (DDA/supercover): enumera todas las celdas que cruza el segmento real, no una línea entre
// los extremos redondeados ni puntos muestreados. Las celdas se centran en coordenadas enteras, así que se recorren
// con un desplazamiento de media unidad; al pasar justo por una esquina también revisa las dos celdas vecinas.
const EPS = 1e-9
function hayVista(rejilla, a, b, radio = 0) {
  const u0 = a.x + 0.5
  const v0 = a.y + 0.5
  const u1 = b.x + 0.5
  const v1 = b.y + 0.5
  let x = Math.floor(u0)
  let y = Math.floor(v0)
  const x1 = Math.floor(u1)
  const y1 = Math.floor(v1)
  const dx = u1 - u0
  const dy = v1 - v0
  const pasoX = dx > 0 ? 1 : dx < 0 ? -1 : 0
  const pasoY = dy > 0 ? 1 : dy < 0 ? -1 : 0
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity
  let tMaxX = dx > 0 ? (x + 1 - u0) / dx : dx < 0 ? (x - u0) / dx : Infinity
  let tMaxY = dy > 0 ? (y + 1 - v0) / dy : dy < 0 ? (y - v0) / dy : Infinity
  for (;;) {
    if (!libreRadio(rejilla, x, y, radio)) return false
    if (x === x1 && y === y1) return true
    if (tMaxX < tMaxY - EPS) {
      x += pasoX
      tMaxX += tDeltaX
    } else if (tMaxY < tMaxX - EPS) {
      y += pasoY
      tMaxY += tDeltaY
    } else {
      // Cruce exacto por una esquina: no debe colarse entre dos muebles.
      if (!libreRadio(rejilla, x + pasoX, y, radio) || !libreRadio(rejilla, x, y + pasoY, radio)) return false
      x += pasoX
      y += pasoY
      tMaxX += tDeltaX
      tMaxY += tDeltaY
    }
  }
}

// Comprueba una ruta completa: todos sus puntos y todos sus tramos, no solo los extremos.
export function rutaLibre(rejilla, ruta, opciones = {}) {
  const radio = typeof opciones === 'number' ? opciones : (opciones?.radio ?? 0)
  if (!Array.isArray(ruta) || !ruta.length) return false
  for (const p of ruta) if (!estaLibre(rejilla, p.x, p.y, radio)) return false
  for (let i = 1; i < ruta.length; i++) {
    if (!hayVista(rejilla, ruta[i - 1], ruta[i], radio)) return false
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

// Devuelve los puntos del camino de «desde» a «hasta» (incluidos). Si el destino cae dentro de un mueble, termina
// en el punto libre más cercano. Opciones: «radio» para exigir despeje adicional sobre la rejilla ya inflada.
export function buscarRuta(rejilla, desde, hasta, opciones = {}) {
  if (!rejilla || !desde || !hasta) return [desde, hasta]
  const op = opcionesDe(opciones, { radio: 0 })
  const radio = radioDe(op, 'radio', 0)
  const inicio = estaLibre(rejilla, desde.x, desde.y, radio) ? { x: desde.x, y: desde.y } : puntoLlegada(rejilla, desde.x, desde.y, { radio })
  const meta = estaLibre(rejilla, hasta.x, hasta.y, radio) ? { x: hasta.x, y: hasta.y } : puntoLlegada(rejilla, hasta.x, hasta.y, { radio })
  if (hayVista(rejilla, inicio, meta, radio)) return [inicio, meta]
  const sx = celda(inicio.x)
  const sy = celda(inicio.y)
  const gx = celda(meta.x)
  const gy = celda(meta.y)
  const inicioCelda = sy * LADO + sx
  let metaCelda = gy * LADO + gx
  const costo = new Float32Array(LADO * LADO).fill(Infinity)
  const previo = new Int32Array(LADO * LADO).fill(-1)
  const cerrada = new Uint8Array(LADO * LADO)
  const abierta = new Monticulo()
  costo[inicioCelda] = 0
  abierta.meter(inicioCelda, 0)
  while (!abierta.vacio) {
    const actual = abierta.sacar()
    if (cerrada[actual]) continue // entrada vieja: ya se visitó con un costo menor
    cerrada[actual] = 1
    if (actual === metaCelda) break
    const x = actual % LADO
    const y = (actual - x) / LADO
    for (const [dx, dy, paso] of VECINOS) {
      const nx = x + dx
      const ny = y + dy
      if (!libreRadio(rejilla, nx, ny, radio)) continue
      if (dx && dy && (!libreRadio(rejilla, x + dx, y, radio) || !libreRadio(rejilla, x, y + dy, radio))) continue // sin cortar esquinas
      const vecino = ny * LADO + nx
      const nuevo = costo[actual] + paso
      if (nuevo < costo[vecino]) {
        costo[vecino] = nuevo
        previo[vecino] = actual
        abierta.meter(vecino, nuevo + Math.hypot(gx - nx, gy - ny))
      }
    }
  }
  let fin = meta
  if (previo[metaCelda] === -1 && metaCelda !== inicioCelda) {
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
    if (cercana === -1 || cercana === inicioCelda) return [inicio]
    metaCelda = cercana
    fin = { x: cercana % LADO, y: Math.floor(cercana / LADO) }
  }

  const celdas = []
  for (let c = metaCelda; c !== -1; c = previo[c]) celdas.push({ x: c % LADO, y: Math.floor(c / LADO) })
  celdas.reverse()
  const puntos = [inicio, ...celdas, fin]
  // Desde cada quiebre se busca el punto más lejano con línea de vista libre. Así ningún tramo, ni el último, se
  // cuela entre dos sillas o muebles.
  const ruta = [puntos[0]]
  let i = 0
  while (i < puntos.length - 1) {
    let siguiente = i + 1
    for (let k = puntos.length - 1; k > i; k--) {
      if (hayVista(rejilla, puntos[i], puntos[k], radio)) { siguiente = k; break }
    }
    ruta.push(puntos[siguiente])
    i = siguiente
  }
  if (rutaLibre(rejilla, ruta, { radio })) return ruta
  // Si la simplificación falló, se usa el camino crudo del A*; sus celdas consecutivas sí son seguras.
  return puntos
}

// Ruta completa hasta un destino real: empieza exactamente en la posición actual (aunque esté dentro de una silla
// o una cama) y, si el destino es un asiento/cama y la ruta llegó, termina exactamente en ese punto. Devuelve
// además «completa» para que el motor no coloque a nadie en un destino inalcanzable: en ese caso la ruta se queda
// en el último punto seguro y el llamador decide esperar o replanificar.
export function rutaHastaDestino(rejilla, desde, meta, opciones = {}) {
  if (!rejilla || !desde || !meta) return { ruta: [], completa: false, llegada: null }
  const op = opcionesDe(opciones, { radio: 0 })
  const objetivo = meta.acceso
    ? (estaLibre(rejilla, meta.acceso.x, meta.acceso.y, op)
      ? meta.acceso
      : puntoLlegada(rejilla, meta.acceso.x, meta.acceso.y, op))
    : (estaLibre(rejilla, meta.x, meta.y, op) ? { x: meta.x, y: meta.y } : puntoLlegada(rejilla, meta.x, meta.y, op))
  // Al levantarse de un sofá, la celda del asiento puede estar inflada por el respaldo o por un mueble vecino.
  // Si el origen trae un acceso, se arranca desde ahí y se antepone la posición real para que el primer paso
  // sea salir del asiento, no un salto al otro lado del mueble.
  const arranque = desde.acceso && !estaLibre(rejilla, desde.x, desde.y, op) ? desde.acceso : desde
  const ruta = buscarRuta(rejilla, arranque, objetivo, opciones)
  const fin = ruta[ruta.length - 1]
  const completa = Boolean(fin) && Math.hypot(fin.x - objetivo.x, fin.y - objetivo.y) <= 1.05
  const salida = { x: desde.x, y: desde.y }
  if (ruta.length && Math.hypot(ruta[0].x - salida.x, ruta[0].y - salida.y) > 0.05) ruta.unshift(salida)
  else if (!ruta.length && (arranque.x !== desde.x || arranque.y !== desde.y)) ruta.push(salida)
  const asiento = meta.asiento != null || meta.pose === 'acostado'
  if (completa && asiento) {
    const ultimo = ruta[ruta.length - 1]
    if (Math.hypot(ultimo.x - meta.x, ultimo.y - meta.y) > 0.05) ruta.push({ x: meta.x, y: meta.y })
  }
  return { ruta, completa }
}

export function largoRuta(ruta) {
  let total = 0
  if (!Array.isArray(ruta)) return total
  for (let i = 1; i < ruta.length; i++) total += Math.hypot(ruta[i].x - ruta[i - 1].x, ruta[i].y - ruta[i - 1].y)
  return total
}

// Punto a cierta distancia recorrida sobre la ruta. La distancia se limita al recorrido (nunca se sale de la ruta).
export function puntoEn(ruta, distancia) {
  if (!Array.isArray(ruta) || !ruta.length) return { x: 0, y: 0 }
  const total = largoRuta(ruta)
  if (!(distancia > 0)) return ruta[0]
  if (distancia >= total) return ruta[ruta.length - 1]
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
