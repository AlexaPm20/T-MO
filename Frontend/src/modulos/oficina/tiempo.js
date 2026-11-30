// Reloj de simulación independiente del reloj de pared: solo avanza mientras la oficina está visible y cada
// cuadro aporta como máximo DELTA_MAXIMO_S. Al volver de una pestaña oculta o de una suspensión del equipo, la
// simulación sigue donde estaba en vez de saltar al final de la ruta.
export const DELTA_MAXIMO_S = 0.12
// Para los paseos de los NPC (que usan el reloj de three.js): un salto mayor que esto se reparte como pausa.
// Es el mismo tope que el reloj de la simulación, para que un NPC no avance más de lo que avanzaría un cuadro.
export const SALTO_VISIBLE_MAX_S = 0.12

// Avanza el reloj visible. `reloj` es { sim, ultimoCrudo } en milisegundos. Devuelve el delta en segundos.
export function avanzarRelojVisible(reloj, ahoraCrudo, { oculto = false, max = DELTA_MAXIMO_S } = {}) {
  if (!reloj) return 0
  const anterior = reloj.ultimoCrudo
  reloj.ultimoCrudo = ahoraCrudo
  if (oculto) return 0
  const bruto = Number.isFinite(anterior) ? (ahoraCrudo - anterior) / 1000 : 0.05
  const delta = Math.min(max, Math.max(0, bruto))
  reloj.sim = (Number.isFinite(reloj.sim) ? reloj.sim : 0) + delta * 1000
  return delta
}

// Corrige un paseo con agenda absoluta (NPC): si entre dos llamadas pasó más de `max` segundos (pestaña oculta o
// suspensión), recoloca el inicio y el fin de la fase conservando el progreso que tenía y la duración restante. Así
// el avance visible nunca supera `max` y no se salta al destino ni se estira la estancia en varios minutos.
export function corregirSaltoPaseo(estado, ahora, max = SALTO_VISIBLE_MAX_S) {
  if (!estado) return 0
  const anterior = estado.ultimoAhora
  let salto = 0
  if (Number.isFinite(anterior) && Number.isFinite(ahora) && ahora > anterior) {
    salto = ahora - anterior
    if (salto > max && Number.isFinite(estado.inicio) && Number.isFinite(estado.hasta) && estado.hasta > estado.inicio) {
      const duracion = estado.hasta - estado.inicio
      const progreso = Math.max(0, Math.min(1, (anterior - estado.inicio) / duracion))
      estado.inicio = ahora - progreso * duracion
      estado.hasta = ahora + (1 - progreso) * duracion
      salto = max
    }
  }
  estado.ultimoAhora = ahora
  return salto
}
