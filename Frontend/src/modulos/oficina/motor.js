import { useEffect, useRef, useState } from 'react'

import { ALTO_JUNTAS, ALTO_SILLA, DESTINOS, GLOBOS, MIRA, SILLAS_JUNTAS } from './datos'
import { buscarRuta, crearRejilla, largoRuta, puntoEn } from './ruta'

const PAUSA_MS = 50
// Paso al caminar, en unidades del plano por segundo (unos 1.3 m/s de la escena).
const VELOCIDAD = { persona: 4.5, mascota: 6 }
// Pasan la mayor parte del tiempo en su escritorio; los descansos son cortos
const DURACION = {
  ocupado: { trabajo: [120000, 240000], descanso: [10000, 20000] },
  libre: { trabajo: [60000, 120000], descanso: [15000, 30000] },
  mascota: { trabajo: [8000, 18000], descanso: [10000, 25000] },
}
// Cuánto tiempo se ve una petición: las ya resueltas, un momento; las que esperan al líder, hasta 15 minutos.
const MUESTRA_PETICION = 45 * 1000
const MUESTRA_PENDIENTE = 15 * 60 * 1000

const ESTADOS = {
  cafeteria: 'Tomando café', lectura: 'Leyendo', recreativa: 'Descansando', fiesta: 'De fiesta',
  futbolito: 'Jugando futbolito', ventana: 'Descansando', recepcion: 'Platicando',
}

// Número estable entre 0 y 1 a partir de una cadena y un contador.
function azar(texto, n = 0) {
  const base = `${texto}:${n}`.split('').reduce((suma, c) => (suma * 31 + c.charCodeAt(0)) % 100000, 7)
  return ((Math.sin(base) * 10000) % 1 + 1) % 1
}

function perfil(actor) {
  if (actor.tipo === 'mascota') return 'mascota'
  return actor.enLinea && actor.ocupado ? 'ocupado' : 'libre'
}

function duracion(actor, clase, semilla) {
  if (actor.diaLibre && actor.tipo === 'persona') return 20000 + azar(semilla, 13) * 20000
  const [minimo, maximo] = DURACION[perfil(actor)][clase]
  return minimo + azar(semilla, clase.length) * (maximo - minimo)
}

// Cuánto se muestra cada estado en vivo: lo que dura la acción o un instante para el resultado.
const DURACION_EVENTO = {
  escuchando: 60000, pensando: 120000, preparando: 15 * 60 * 1000,
  ejecutado: 6000, cancelado: 4000, error: 4000,
}
const ETIQUETA_EVENTO = {
  escuchando: 'Escuchando', pensando: 'Pensando', preparando: 'Preparando una acción',
  ejecutado: 'Trabajando', cancelado: 'Trabajando', error: 'Trabajando',
}

// Lo que el agente tiene que hacer sí o sí, por encima del paseo: un evento en vivo, una reunión o una petición.
function obligacion(actor, ahora) {
  const evento = actor.evento
  if (evento && evento.estado !== 'listo') {
    const fecha = Date.parse(evento.momento)
    const duracion = DURACION_EVENTO[evento.estado]
    if (duracion && !Number.isNaN(fecha) && ahora - fecha < duracion) {
      return {
        clave: `evento:${evento.estado}:${evento.momento}`,
        destino: { x: actor.x, y: actor.y, pose: 'teclea', mira: MIRA.atras, asiento: ALTO_SILLA, zona: null },
        estado: ETIQUETA_EVENTO[evento.estado] ?? 'Trabajando',
        globo: evento.texto || ETIQUETA_EVENTO[evento.estado] || 'Trabajando…',
      }
    }
  }
  for (const r of actor.reuniones ?? []) {
    if (ahora >= r.inicio && ahora < r.fin) {
      const silla = SILLAS_JUNTAS[r.asiento % SILLAS_JUNTAS.length]
      return {
        clave: `reunion:${r.id}`,
        destino: { x: silla.x, y: silla.y, pose: 'sentado', mira: silla.mira, asiento: ALTO_JUNTAS, zona: 'juntas' },
        estado: r.virtual ? 'En reunión virtual' : 'En reunión', globo: `En reunión: ${r.titulo}`,
      }
    }
  }
  const p = actor.peticion
  if (p) {
    const pendiente = p.estado === 'pendiente'
    if (ahora - p.fecha < (pendiente ? MUESTRA_PENDIENTE : MUESTRA_PETICION)) {
      return {
        clave: `peticion:${p.id}`,
        destino: { x: actor.x, y: actor.y, pose: 'teclea', mira: MIRA.atras, asiento: ALTO_SILLA, zona: null },
        estado: pendiente ? 'Esperando aprobación' : 'Atendiendo una petición',
        globo: pendiente ? 'Esperando aprobación del líder' : GLOBOS[p.tipo] ?? 'Trabajando en una petición…',
      }
    }
  }
  return null
}

// Elige una zona favorita y un lugar libre en ella. Las personas ocupan el asiento (nadie se encima); las mascotas
// solo se acercan, sin sentarse.
function destino(actor, semilla, ocupados) {
  if (actor.diaLibre) {
    const puntos = DESTINOS.recreativa
    const inicio = Math.floor(azar(actor.id, 11) * puntos.length)
    for (let i = 0; i < puntos.length; i++) {
      const indice = (inicio + i) % puntos.length
      const punto = puntos[indice]
      if (actor.puntoFiesta && punto.x === actor.puntoFiesta.x && punto.y === actor.puntoFiesta.y) continue
      const clave = `fiesta:${indice}`
      if (ocupados.has(clave)) continue
      return { zona: 'fiesta', clave, ...punto, pose: 'baila', estado: 'De fiesta' }
    }
    const punto = actor.puntoFiesta ?? puntos[0]
    return { zona: 'fiesta', ...punto, pose: 'baila', estado: 'De fiesta' }
  }
  const zona = actor.favoritas?.[Math.floor(azar(semilla, 3) * actor.favoritas.length)] ?? 'recreativa'
  const puntos = DESTINOS[zona] ?? DESTINOS.recreativa
  const inicio = Math.floor(azar(semilla, 5) * puntos.length)
  const mascota = actor.tipo === 'mascota'
  for (let i = 0; i < puntos.length; i++) {
    const indice = (inicio + i) % puntos.length
    const clave = `${zona}:${indice}`
    if (!mascota && ocupados.has(clave)) continue
    const punto = puntos[indice]
    if (mascota) {
      return { zona, x: punto.x + (azar(semilla, 7) - 0.5) * 3, y: punto.y + 1.5 + azar(semilla, 9) * 1.5, pose: 'pie' }
    }
    return { zona, clave, ...punto }
  }
  // Todo ocupado: se queda de pie cerca del primer lugar.
  const punto = puntos[inicio]
  return { zona, x: punto.x + (azar(semilla, 7) - 0.5) * 3, y: punto.y + 2 + azar(semilla, 9), pose: 'platica' }
}

function enEscritorio(actor) {
  if (actor.tipo === 'mascota') return { pose: 'pie', estado: 'Descansando' }
  return actor.enLinea
    ? { pose: 'teclea', mira: MIRA.atras, asiento: ALTO_SILLA, estado: 'Trabajando' }
    : { pose: 'sentado', mira: MIRA.atras, asiento: ALTO_SILLA, estado: 'En su escritorio' }
}

const faseBase = (actor) => (actor.tipo === 'persona' ? 'trabajo' : 'descanso')

function casaDe(actor) {
  return actor.diaLibre && actor.puntoFiesta ? actor.puntoFiesta : { x: actor.x, y: actor.y }
}

function enCasa(actor) {
  if (actor.diaLibre && actor.puntoFiesta) {
    return { x: actor.puntoFiesta.x, y: actor.puntoFiesta.y, zona: 'fiesta', pose: 'baila', estado: 'De fiesta' }
  }
  return { x: actor.x, y: actor.y, zona: null, ...enEscritorio(actor) }
}

function inicial(actor, ahora) {
  const base = faseBase(actor)
  return { fase: base, inicio: ahora, hasta: ahora + duracion(actor, base, actor.id) }
}

// Un solo reloj para todos los agentes; no hay intervalos por persona y no se consulta el backend.
// Los datos de cada actor (en línea, reuniones, peticiones) pueden cambiar en cada consulta sin reiniciar las rutas:
// solo se reinicia todo si cambia quiénes están en la oficina.
// Cada posición trae la postura (pose), hacia dónde mira, la altura del asiento y, si hay, el globo que muestra.
// Las posiciones viven en un objeto mutable que la escena lee en cada cuadro (sin redibujar React 20 veces por
// segundo); el resumen (estado y globo de cada uno) sí es estado de React, y solo cambia cuando cambia algo visible.
export function useMovimiento(actores, desfaseReloj = 0) {
  const posiciones = useRef({})
  const [resumen, setResumen] = useState({})
  const agendas = useRef({})
  const ocupados = useRef(new Map())
  const vigentes = useRef(actores)
  const reloj = useRef(desfaseReloj)
  const clave = actores.map((actor) => `${actor.id}:${actor.diaLibre
    ? `${actor.puntoFiesta?.x ?? actor.x},${actor.puntoFiesta?.y ?? actor.y}`
    : 'trabajo'}`).join('|')

  useEffect(() => {
    vigentes.current = actores
    reloj.current = desfaseReloj
  }, [actores, desfaseReloj])

  useEffect(() => {
    const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    agendas.current = Object.fromEntries(vigentes.current.map((actor) => [actor.id, inicial(actor, performance.now())]))
    ocupados.current = new Map()
    const rejilla = crearRejilla(vigentes.current.filter((a) => a.tipo === 'persona'))
    posiciones.current = Object.fromEntries(vigentes.current.map((actor) => [actor.id, enCasa(actor)]))
    const resumir = () => {
      let cambio = false
      const nuevo = {}
      for (const actor of vigentes.current) {
        const p = posiciones.current[actor.id]
        nuevo[actor.id] = { estado: p?.estado, globo: p?.globo }
      }
      setResumen((previo) => {
        for (const id of Object.keys(nuevo)) {
          if (previo[id]?.estado !== nuevo[id].estado || previo[id]?.globo !== nuevo[id].globo) cambio = true
        }
        return cambio || Object.keys(previo).length !== Object.keys(nuevo).length ? nuevo : previo
      })
    }
    resumir()
    if (reducir) return undefined

    const liberar = (agenda) => {
      if (agenda.destino?.clave) ocupados.current.delete(agenda.destino.clave)
    }
    // Sale caminando por los pasillos hacia «meta»; la duración depende del largo real de la ruta.
    const caminar = (actor, desde, meta, ahora, extra) => {
      const ruta = buscarRuta(rejilla, { x: desde.x, y: desde.y }, { x: meta.x, y: meta.y })
      const largo = largoRuta(ruta)
      const tiempo = Math.max(600, (largo / (VELOCIDAD[actor.tipo] ?? VELOCIDAD.persona)) * 1000)
      return { inicio: ahora, hasta: ahora + tiempo, ruta, largo, destino: meta, ...extra }
    }

    let cuadro = 0
    let ultimo = 0
    const mover = (ahora) => {
      cuadro = requestAnimationFrame(mover)
      if (document.hidden || ahora - ultimo < PAUSA_MS) return
      ultimo = ahora
      const horaServidor = Date.now() + reloj.current
      {
        const previas = posiciones.current
        const siguientes = previas
        for (const actor of vigentes.current) {
          let agenda = agendas.current[actor.id] ?? (agendas.current[actor.id] = inicial(actor, ahora))
          let posicion = previas[actor.id] ?? enCasa(actor)

          // Una reunión o petición interrumpe lo que esté haciendo; al terminar, regresa a su escritorio.
          const deber = actor.tipo === 'persona' ? obligacion(actor, horaServidor) : null
          if ((deber?.clave ?? null) !== (agenda.deber ?? null)) {
            liberar(agenda)
            if (deber) {
              agenda = { fase: 'ida', ...caminar(actor, posicion, deber.destino, ahora, { deber: deber.clave }) }
            } else {
              agenda = { fase: 'vuelta', ...caminar(actor, posicion, casaDe(actor), ahora) }
            }
          }

          if (ahora >= agenda.hasta) {
            if (agenda.fase === 'trabajo' || agenda.fase === 'descanso') {
              const ir = destino(actor, `${actor.id}:${Math.round(ahora / 1000)}`, ocupados.current)
              if (ir.clave) ocupados.current.set(ir.clave, actor.id)
              agenda = { fase: 'ida', ...caminar(actor, posicion, ir, ahora) }
            } else if (agenda.fase === 'ida') {
              agenda = { ...agenda, fase: 'estancia', inicio: ahora,
                         hasta: agenda.deber ? Infinity : ahora + duracion(actor, 'descanso', actor.id) }
            } else if (agenda.fase === 'estancia') {
              liberar(agenda)
              if (actor.diaLibre && !agenda.deber) {
                const ir = destino(actor, `${actor.id}:${Math.round(ahora / 1000)}`, ocupados.current)
                if (ir.clave) ocupados.current.set(ir.clave, actor.id)
                agenda = { fase: 'ida', ...caminar(actor, posicion, ir, ahora) }
              } else {
                agenda = { fase: 'vuelta', ...caminar(actor, posicion, casaDe(actor), ahora) }
              }
            } else {
              agenda = inicial(actor, ahora)
            }
            agendas.current[actor.id] = agenda
          }
          agendas.current[actor.id] = agenda

          if (agenda.fase === 'ida' || agenda.fase === 'vuelta') {
            const avance = Math.min(1, Math.max(0, (ahora - agenda.inicio) / Math.max(1, agenda.hasta - agenda.inicio)))
            const punto = puntoEn(agenda.ruta, avance * agenda.largo)
            posicion = { x: punto.x, y: punto.y, estado: 'Caminando', pose: 'camina', zona: agenda.destino.zona ?? null,
                         globo: agenda.deber ? deber?.globo : undefined }
          } else if (agenda.fase === 'estancia') {
            const d = agenda.destino
            posicion = { x: d.x, y: d.y, zona: d.zona, pose: d.pose ?? 'pie', mira: d.mira, asiento: d.asiento,
                         estado: agenda.deber ? deber.estado : ESTADOS[d.zona] ?? 'Descansando',
                         globo: agenda.deber ? deber.globo : undefined }
          } else {
            posicion = enCasa(actor) // «en línea» puede cambiar con cada consulta
          }
          siguientes[actor.id] = posicion
        }
      }
      resumir()
    }
    cuadro = requestAnimationFrame(mover)
    return () => cancelAnimationFrame(cuadro)
  }, [clave])

  return { posiciones, resumen }
}
