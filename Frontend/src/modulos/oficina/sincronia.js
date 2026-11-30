// Reglas puras para mezclar las tres fuentes de posición de una escena compartida: la simulación local, la fila
// propia/remota que publica cada navegador y la instantánea completa del director. Se usan desde motor.js y se
// prueban sin navegador.

// Una fila de EscenaAgente se considera fresca mientras su «actualizado» del servidor esté dentro de esta ventana.
export const VENTANA_FILA_MS = 6 * 1000
// Si una fuente desaparece un instante (una petición perdida, un cambio de director), se conserva la última
// posición válida este tiempo antes de devolver el monito a la simulación local.
export const RETENCION_FUENTE_MS = 1600

// Filas válidas por usuario. Descarta las que llegan fuera de orden (sello «actualizado» menor que el ya aceptado)
// y las que ya no son frescas respecto al reloj del servidor. `ultimos` es un Map opcional que conserva el sello
// más nuevo visto entre cuadros.
export function filasFrescas(filas, referencia, { ventana = VENTANA_FILA_MS, ultimos = null } = {}) {
  const mapa = new Map()
  if (!Array.isArray(filas) || !Number.isFinite(referencia)) return mapa
  for (const fila of filas) {
    if (!fila?.usuario) continue
    const sello = Date.parse(fila.actualizado)
    if (!Number.isFinite(sello) || referencia - sello >= ventana) continue
    const previo = ultimos?.get?.(fila.usuario)
    if (Number.isFinite(previo) && sello < previo) continue
    const actual = mapa.get(fila.usuario)
    if (actual && Date.parse(actual.actualizado) > sello) continue
    mapa.set(fila.usuario, fila)
  }
  if (ultimos) {
    for (const [usuario, fila] of mapa) ultimos.set(usuario, Date.parse(fila.actualizado))
  }
  return mapa
}

export function latidoDe(central) {
  return Date.parse(central?.latido)
}

// La instantánea del director solo se acepta si su latido es más nuevo que el último aplicado. Así una respuesta
// vieja de la red no borra una escena más reciente.
export function snapshotMasNuevo(central, ultimoLatido) {
  const latido = latidoDe(central)
  if (!Number.isFinite(latido)) return false
  return !Number.isFinite(ultimoLatido) || latido > ultimoLatido
}

// Fuente que debe verse para un actor. La propia siempre es local (autoridad del monito), después manda su fila
// si está en línea, y si no la instantánea del director. El director no se pisa con su propia instantánea.
export function elegirFuente({ esMia = false, fila = null, central = null, soyDirector = false } = {}) {
  if (esMia) return 'local'
  if (fila) return 'fila'
  if (central && !soyDirector) return 'central'
  return 'local'
}

export function distanciaEntre(a, b) {
  if (!a || !b) return Infinity
  return Math.hypot(b.x - a.x, b.y - a.y)
}

// Acerca una posición a otra con un factor de suavizado y un tope de paso por cuadro. El tope evita que un cambio
// de fuente (fila ↔ instantánea ↔ local) de varios metros entre directo en un solo cuadro.
export function acercarLimitado(actual, destino, { factor = 0.16, maxPaso = Infinity } = {}) {
  if (!destino) return actual
  if (!actual) return { x: destino.x, y: destino.y }
  const dx = destino.x - actual.x
  const dy = destino.y - actual.y
  const distancia = Math.hypot(dx, dy)
  if (!(distancia > 0)) return { x: actual.x, y: actual.y }
  const avance = Math.min(distancia, Math.max(0, Math.min(maxPaso, distancia * Math.max(0, factor))))
  const escala = avance / distancia
  return { x: actual.x + dx * escala, y: actual.y + dy * escala }
}
