import { useEffect, useRef, useState } from 'react'

import { DESTINOS, ZONAS } from './datos'

const PAUSA_MS = 50
const DURACION = {
  especialista: { trabajo: [30000, 75000], descanso: [15000, 30000], camino: [3000, 5000] },
  personal: { trabajo: [18000, 45000], descanso: [12000, 28000], camino: [3000, 5000] },
  npc: { trabajo: [10000, 24000], descanso: [10000, 24000], camino: [2500, 4500] },
  mascota: { trabajo: [8000, 18000], descanso: [10000, 25000], camino: [2200, 4000] },
}

const ZONA_NOMBRE = Object.fromEntries(ZONAS.map((z) => [z.id, z.nombre]))
const ESTADOS = {
  cafeteria: 'Tomando café', lectura: 'Leyendo', recreativa: 'Descansando',
  futbolito: 'Jugando futbolito', ventana: 'En la ventana', recepcion: 'En recepción',
}

// Número estable entre 0 y 1 a partir de una cadena y un contador.
function azar(texto, n = 0) {
  const base = `${texto}:${n}`.split('').reduce((suma, c) => (suma * 31 + c.charCodeAt(0)) % 100000, 7)
  return ((Math.sin(base) * 10000) % 1 + 1) % 1
}

function duracion(tipo, clase, semilla) {
  const [minimo, maximo] = DURACION[tipo]?.[clase] ?? DURACION.especialista[clase]
  return minimo + azar(semilla, clase.length) * (maximo - minimo)
}

function destino(actor, semilla) {
  const zona = actor.favoritas?.[Math.floor(azar(semilla, 3) * actor.favoritas.length)] ?? 'recreativa'
  const puntos = DESTINOS[zona] ?? DESTINOS.recreativa
  const punto = puntos[Math.floor(azar(semilla, 5) * puntos.length)]
  return { zona, x: punto.x + (azar(semilla, 7) - 0.5) * 1.8, y: punto.y + (azar(semilla, 9) - 0.5) * 1.8 }
}

function estadoDe(actor, fase, zona) {
  if (fase === 'ida' || fase === 'vuelta') return 'Caminando'
  if (fase === 'trabajo') return actor.tipo === 'personal' ? 'En línea' : 'Trabajando'
  return ESTADOS[zona] ?? 'Descansando'
}

function inicial(actor, ahora) {
  const base = actor.tipo === 'especialista' ? 'trabajo' : 'descanso'
  return {
    fase: base, inicio: ahora, hasta: ahora + duracion(actor.tipo, base === 'trabajo' ? 'trabajo' : 'descanso', actor.id),
    desde: { x: actor.x, y: actor.y }, zona: null,
  }
}

// Un solo reloj para todos los agentes; no hay intervalos por persona y no se consulta el backend.
export function useMovimiento(actores) {
  const [posiciones, setPosiciones] = useState(() => Object.fromEntries(actores.map((actor) => [actor.id, {
    x: actor.x, y: actor.y, estado: actor.tipo === 'especialista' ? 'Trabajando' : 'Descansando', zona: null,
  }])))
  const agendas = useRef({})

  useEffect(() => {
    const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    agendas.current = Object.fromEntries(actores.map((actor) => [actor.id, inicial(actor, performance.now())]))
    if (reducir) return undefined

    let cuadro = 0
    let ultimo = 0
    const mover = (ahora) => {
      cuadro = requestAnimationFrame(mover)
      if (document.hidden || ahora - ultimo < PAUSA_MS) return
      ultimo = ahora
      setPosiciones((previas) => {
        const siguientes = { ...previas }
        for (const actor of actores) {
          let agenda = agendas.current[actor.id] ?? (agendas.current[actor.id] = inicial(actor, ahora))
          let posicion = previas[actor.id] ?? { x: actor.x, y: actor.y, estado: 'Trabajando', zona: null }
          if (ahora >= agenda.hasta) {
            if (agenda.fase === 'trabajo' || agenda.fase === 'descanso') {
              const ir = destino(actor, `${actor.id}:${Math.round(ahora / 1000)}`)
              agenda = { fase: 'ida', inicio: ahora, hasta: ahora + duracion(actor.tipo, 'camino', actor.id), desde: posicion, destino: ir, zona: ir.zona }
            } else if (agenda.fase === 'ida') {
              posicion = { x: agenda.destino.x, y: agenda.destino.y, estado: estadoDe(actor, 'descanso', agenda.zona), zona: agenda.zona }
              agenda = { fase: 'estancia', inicio: ahora, hasta: ahora + duracion(actor.tipo, 'descanso', actor.id), desde: posicion, zona: agenda.zona }
            } else if (agenda.fase === 'estancia') {
              agenda = { fase: 'vuelta', inicio: ahora, hasta: ahora + duracion(actor.tipo, 'camino', actor.id),
                         desde: posicion, destino: { x: actor.x, y: actor.y, zona: null }, zona: agenda.zona }
            } else {
              agenda = { fase: actor.tipo === 'especialista' ? 'trabajo' : 'descanso', inicio: ahora,
                         hasta: ahora + duracion(actor.tipo, actor.tipo === 'especialista' ? 'trabajo' : 'descanso', actor.id),
                         desde: { x: actor.x, y: actor.y }, zona: null }
            }
            agendas.current[actor.id] = agenda
            if (agenda.fase === 'trabajo' || agenda.fase === 'descanso') {
              posicion = { x: actor.x, y: actor.y, estado: estadoDe(actor, agenda.fase, null), zona: null }
            }
          }
          if (agenda.fase === 'ida' || agenda.fase === 'vuelta') {
            const avance = Math.min(1, Math.max(0, (ahora - agenda.inicio) / Math.max(1, agenda.hasta - agenda.inicio)))
            const suave = avance < 0.5 ? 2 * avance * avance : 1 - Math.pow(-2 * avance + 2, 2) / 2
            posicion = {
              x: agenda.desde.x + (agenda.destino.x - agenda.desde.x) * suave,
              y: agenda.desde.y + (agenda.destino.y - agenda.desde.y) * suave,
              estado: 'Caminando', zona: agenda.zona,
            }
          }
          siguientes[actor.id] = posicion
        }
        return siguientes
      })
    }
    cuadro = requestAnimationFrame(mover)
    return () => cancelAnimationFrame(cuadro)
  }, [actores])

  return posiciones
}

export { ZONA_NOMBRE }
