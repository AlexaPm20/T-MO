// Transiciones explícitas entre estar de pie y sentarse/levantarse, o entre caminar y acostarse/despertar.
// No cambian la postura ni la estética: solo marcan los 0.32 s en los que el Actor debe interpolar el cuerpo con
// más calma para que el cambio de altura del asiento/cama no parezca un salto.
export const DURACION_TRANSICION_POSE_MS = 320

// Posturas que comparten el cuerpo sentado (incluye dormirse en un sillón) y la única postura acostada.
const SENTADO = new Set(['sentado', 'sentado_mesa', 'teclea', 'cafe', 'come', 'lee', 'juega', 'futbolito', 'pingpong', 'duerme'])

export function esPoseSentada(pose) {
  return SENTADO.has(pose)
}

export function necesitaTransicionPose(desde, hacia) {
  if (!desde || !hacia || desde === hacia) return false
  if (desde === 'acostado' || hacia === 'acostado') return true
  return SENTADO.has(desde) !== SENTADO.has(hacia)
}

// Devuelve los metadatos de la transición o null si el cambio de postura no necesita una pausa extra. `ahora` se
// expresa en el mismo reloj que usará quien la consuma (el Actor usa performance.now()).
export function crearTransicionPose(desde, hacia, ahora, duracion = DURACION_TRANSICION_POSE_MS) {
  if (!necesitaTransicionPose(desde, hacia)) return null
  const inicio = Number.isFinite(ahora) ? ahora : 0
  return { desde, hacia, inicio, hasta: inicio + duracion, duracion }
}
