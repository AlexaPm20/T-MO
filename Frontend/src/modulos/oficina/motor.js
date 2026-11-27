import { useCallback, useEffect, useRef, useState } from 'react'

import {
  ALTO_JUNTAS, ALTO_SILLA, CAFETERA, DESTINOS, FIESTA, GLOBOS, LUGARES_LIBRERO, MIRA, OBSTACULOS_FIESTA, PESOS_FIESTA,
  REFRI, SILLAS_JUNTAS,
} from './datos'
import { buscarRuta, crearRejilla, largoRuta, puntoEn } from './ruta'

const PAUSA_MS = 50
// Paso al caminar, en unidades del plano por segundo (unos 1.3 m/s de la escena).
const VELOCIDAD = { persona: 4.5, mascota: 6 }
// Con la web abierta o el Stick encendido pasan casi todo el tiempo en su escritorio, con pausas cortas. Fuera de
// línea pasean por la oficina y apenas se sientan un rato en su lugar.
const DURACION = {
  ocupado: { trabajo: [240000, 420000], estancia: [10000, 20000] },
  activo: { trabajo: [180000, 330000], estancia: [12000, 25000] },
  ausente: { trabajo: [8000, 20000], estancia: [30000, 70000] },
  mascota: { trabajo: [8000, 18000], estancia: [10000, 25000] },
}
// Si descansan en un sillón o una banca, a veces se quedan dormidos un buen rato.
const SIESTA = { estancia: [70000, 150000], espera: [15000, 30000], probabilidad: 0.55 }
// Fuera de línea, al terminar algo casi siempre siguen paseando en vez de volver al escritorio.
const SIGUE_PASEANDO = 0.7
// En la fiesta cambian de actividad cada tanto; en el refri o la cafetera tardan unos segundos; donde los mando, un rato.
const FIESTA_MS = [18000, 40000]
const USO_MS = [5000, 8000]
const ORDEN_MS = 20000
// Cuánto tiempo se ve una petición: las ya resueltas, un momento; las que esperan al líder, hasta 15 minutos.
const MUESTRA_PETICION = 45 * 1000
const MUESTRA_PENDIENTE = 15 * 60 * 1000

const ESTADOS = {
  cafeteria: 'Tomando café', lectura: 'Leyendo', recreativa: 'Descansando', fiesta: 'De fiesta',
  futbolito: 'Jugando futbolito', ventana: 'Descansando', sillones: 'Descansando', recepcion: 'Platicando',
}
const ESTADO_POSE = {
  come: 'Comiendo', soda: 'Tomando soda', baila: 'Bailando', platica: 'Platicando', refri: 'Abriendo el refri',
  sirve: 'Sirviendo café',
}

// Número estable entre 0 y 1 a partir de una cadena y un contador.
function azar(texto, n = 0) {
  const base = `${texto}:${n}`.split('').reduce((suma, c) => (suma * 31 + c.charCodeAt(0)) % 100000, 7)
  return ((Math.sin(base) * 10000) % 1 + 1) % 1
}
const entre = ([minimo, maximo], t) => minimo + t * (maximo - minimo)
const hacia = (desde, a) => Math.atan2(a.x - desde.x, a.y - desde.y)

// En línea (usó la web hace poco) o con el Stick encendido: su agente trabaja.
export const estaActivo = (actor) => Boolean(actor.enLinea || actor.stick)

function perfil(actor) {
  if (actor.tipo === 'mascota') return 'mascota'
  if (!estaActivo(actor)) return 'ausente'
  return actor.ocupado ? 'ocupado' : 'activo'
}

function duracion(actor, clase, semilla) {
  return entre(DURACION[perfil(actor)][clase], azar(semilla, clase.length))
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

// Fiesta del día libre: elige una actividad según su peso (casi siempre distinta de la anterior) y un lugar libre.
function destinoFiesta(semilla, ocupados, anterior) {
  const r = azar(semilla, 23)
  let elegida = PESOS_FIESTA.length - 1
  let acumulado = 0
  for (let i = 0; i < PESOS_FIESTA.length; i++) {
    acumulado += PESOS_FIESTA[i][1]
    if (r < acumulado) {
      elegida = i
      break
    }
  }
  for (let k = 0; k < PESOS_FIESTA.length; k++) {
    const [actividad] = PESOS_FIESTA[(elegida + k) % PESOS_FIESTA.length]
    if (k === 0 && actividad === anterior && azar(semilla, 29) < 0.7) continue
    const puntos = FIESTA[actividad]
    const inicio = Math.floor(azar(semilla, 31) * puntos.length)
    for (let j = 0; j < puntos.length; j++) {
      const indice = (inicio + j) % puntos.length
      const clave = `fiesta:${actividad}:${indice}`
      if (!ocupados.has(clave)) return { zona: 'fiesta', clave, actividad, ...puntos[indice] }
    }
  }
  // Todo lleno: platica de pie frente a la pista
  return { zona: 'fiesta', x: 45 + azar(semilla, 33) * 10, y: 68.5 + azar(semilla, 35) * 3, pose: 'platica',
           mira: MIRA.atras, actividad: 'platica' }
}

// Un asiento libre de una zona (por ejemplo, después de pasar por el refri).
function asientoEn(zona, semilla, ocupados) {
  const puntos = DESTINOS[zona] ?? []
  const inicio = Math.floor(azar(semilla, 39) * puntos.length)
  for (let i = 0; i < puntos.length; i++) {
    const indice = (inicio + i) % puntos.length
    const clave = `${zona}:${indice}`
    if (puntos[indice].asiento != null && !ocupados.has(clave)) return { zona, clave, ...puntos[indice] }
  }
  return null
}

// Elige una zona favorita y un lugar libre en ella. Las personas ocupan el asiento (nadie se encima); las mascotas
// solo se acercan, sin sentarse, y pueden echarse una siesta donde sea.
function destino(actor, semilla, ocupados, anterior) {
  if (actor.diaLibre && actor.tipo === 'persona') return destinoFiesta(semilla, ocupados, anterior)
  const zona = actor.favoritas?.[Math.floor(azar(semilla, 3) * actor.favoritas.length)] ?? 'recreativa'
  const puntos = DESTINOS[zona] ?? DESTINOS.recreativa
  const inicio = Math.floor(azar(semilla, 5) * puntos.length)
  if (actor.tipo === 'mascota') {
    const punto = puntos[inicio]
    return { zona, x: punto.x + (azar(semilla, 7) - 0.5) * 3, y: punto.y + 1.5 + azar(semilla, 9) * 1.5, pose: 'pie',
             siesta: true }
  }
  // En la cafetería, la mitad de las veces primero pasan por el refri o la cafetera y después se sientan
  if (zona === 'cafeteria' && azar(semilla, 17) < 0.5) {
    const lugar = azar(semilla, 19) < 0.5 ? REFRI : CAFETERA
    const clave = `uso:${lugar.uso}`
    if (!ocupados.has(clave)) return { zona, clave, ...lugar }
  }
  for (let i = 0; i < puntos.length; i++) {
    const indice = (inicio + i) % puntos.length
    const clave = `${zona}:${indice}`
    if (puntos[indice].uso || ocupados.has(clave)) continue
    return { zona, clave, ...puntos[indice] }
  }
  // Todo ocupado: se queda de pie cerca del primer lugar.
  const punto = puntos[inicio]
  return { zona, x: punto.x + (azar(semilla, 7) - 0.5) * 3, y: punto.y + 2 + azar(semilla, 9), pose: 'platica' }
}

function enEscritorio(actor) {
  if (actor.tipo === 'mascota') return { pose: 'pie', estado: 'Descansando' }
  return estaActivo(actor)
    ? { pose: 'teclea', mira: MIRA.atras, asiento: ALTO_SILLA, estado: 'Trabajando' }
    : { pose: 'sentado', mira: MIRA.atras, asiento: ALTO_SILLA, estado: 'En su escritorio' }
}

const faseBase = (actor) => (actor.tipo === 'persona' ? 'trabajo' : 'descanso')
const casaDe = (actor) => ({ x: actor.x, y: actor.y })
const enCasa = (actor) => ({ x: actor.x, y: actor.y, zona: null, ...enEscritorio(actor) })
// Con qué estado del actor se hizo la agenda: si cambia (día libre, en línea), el motor reacciona.
const sello = (actor) => ({ fiesta: Boolean(actor.diaLibre) && actor.tipo === 'persona', activo: estaActivo(actor) })

function inicial(actor, ahora) {
  const base = faseBase(actor)
  return { ...sello(actor), fase: base, inicio: ahora,
           hasta: ahora + duracion(actor, 'trabajo', `${actor.id}:${Math.round(ahora / 1000)}`) }
}

function liberar(ocupados, agenda) {
  if (agenda?.destino?.clave && ocupados.get(agenda.destino.clave)) ocupados.delete(agenda.destino.clave)
}

// Sale caminando por los pasillos hacia «meta»; la duración depende del largo real de la ruta.
function caminar(rejilla, actor, desde, meta, ahora) {
  const ruta = buscarRuta(rejilla, { x: desde.x, y: desde.y }, { x: meta.x, y: meta.y })
  const largo = largoRuta(ruta)
  const tiempo = Math.max(600, (largo / (VELOCIDAD[actor.tipo] ?? VELOCIDAD.persona)) * 1000)
  return { inicio: ahora, hasta: ahora + tiempo, ruta, largo, destino: meta }
}

// Posición quieta en su destino: dormido después de un rato si toca siesta; en el refri, la puerta se abre al llegar
// y se cierra antes de irse.
function enDestino(agenda, ahora, deber) {
  const d = agenda.destino
  const dormido = agenda.dormir != null && ahora >= agenda.dormir
  const transcurrido = ahora - agenda.inicio
  return {
    x: d.x, y: d.y, zona: d.zona, pose: dormido ? 'duerme' : d.pose ?? 'pie', mira: d.mira, asiento: d.asiento,
    dormido, uso: d.uso,
    abre: d.uso === 'refri' && transcurrido > 400 && transcurrido < (agenda.hasta - agenda.inicio) * 0.7,
    estado: agenda.deber ? deber?.estado : dormido ? 'Dormido'
      : d.estado ?? ESTADO_POSE[d.pose] ?? ESTADOS[d.zona] ?? 'Descansando',
    globo: agenda.deber ? deber?.globo : undefined,
  }
}

// El lugar libre más cercano a un punto entre los que cumplen «filtro».
function masCercano(x, y, filtro, ocupados, propio) {
  let mejor = null
  for (const [zona, puntos] of Object.entries(DESTINOS)) {
    puntos.forEach((punto, indice) => {
      if (!filtro(punto)) return
      const clave = `${zona}:${indice}`
      const quien = ocupados.get(clave)
      if (quien && quien !== propio) return
      const distancia = Math.hypot(punto.x - x, punto.y - y)
      if (!mejor || distancia < mejor.distancia) mejor = { distancia, destino: { zona, clave, ...punto } }
    })
  }
  return mejor
}

// Un solo reloj para todos los agentes; no hay intervalos por persona y no se consulta el backend.
// Los datos de cada actor (en línea, día libre, reuniones, peticiones) pueden cambiar en cada consulta sin reiniciar
// las rutas: cada agente reacciona desde donde está (camina a la fiesta o de regreso, sin saltos). Solo se reinicia
// todo si cambia quiénes están en la oficina.
// Cada posición trae la postura (pose), hacia dónde mira, la altura del asiento y, si hay, el globo que muestra.
// Las posiciones viven en un objeto mutable que la escena lee en cada cuadro (sin redibujar React 20 veces por
// segundo); el resumen (estado, globo y si duerme) sí es estado de React, y solo cambia cuando cambia algo visible.
export function useMovimiento(actores, desfaseReloj = 0) {
  const posiciones = useRef({})
  const [resumen, setResumen] = useState({})
  const agendas = useRef({})
  const ocupados = useRef(new Map())
  const rejillas = useRef(null)
  const vigentes = useRef(actores)
  const reloj = useRef(desfaseReloj)
  const clave = actores.map((actor) => actor.id).join('|')

  useEffect(() => {
    vigentes.current = actores
    reloj.current = desfaseReloj
  }, [actores, desfaseReloj])

  useEffect(() => {
    const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const arranque = performance.now()
    const personas = vigentes.current.filter((a) => a.tipo === 'persona')
    rejillas.current = { normal: crearRejilla(personas), fiesta: crearRejilla(personas, OBSTACULOS_FIESTA) }
    ocupados.current = new Map()
    agendas.current = {}
    posiciones.current = {}
    // Si la oficina abre con el día libre ya puesto, cada quien empieza en la fiesta (sin caminar desde su lugar).
    for (const actor of vigentes.current) {
      if (actor.diaLibre && actor.tipo === 'persona') {
        const ir = destino(actor, `${actor.id}:inicio`, ocupados.current)
        if (ir.clave) ocupados.current.set(ir.clave, actor.id)
        const agenda = { ...sello(actor), fase: 'estancia', inicio: arranque, destino: ir,
                         hasta: arranque + entre(FIESTA_MS, azar(actor.id, 3)) }
        agendas.current[actor.id] = agenda
        posiciones.current[actor.id] = enDestino(agenda, arranque)
      } else {
        agendas.current[actor.id] = inicial(actor, arranque)
        posiciones.current[actor.id] = enCasa(actor)
      }
    }
    const resumir = () => {
      let cambio = false
      const nuevo = {}
      for (const actor of vigentes.current) {
        const p = posiciones.current[actor.id]
        nuevo[actor.id] = { estado: p?.estado, globo: p?.globo, dormido: Boolean(p?.dormido) }
      }
      setResumen((previo) => {
        for (const id of Object.keys(nuevo)) {
          const a = previo[id]
          const b = nuevo[id]
          if (a?.estado !== b.estado || a?.globo !== b.globo || a?.dormido !== b.dormido) cambio = true
        }
        return cambio || Object.keys(previo).length !== Object.keys(nuevo).length ? nuevo : previo
      })
    }
    resumir()
    if (reducir) return undefined

    let cuadro = 0
    let ultimo = 0
    const mover = (ahora) => {
      cuadro = requestAnimationFrame(mover)
      if (document.hidden || ahora - ultimo < PAUSA_MS) return
      ultimo = ahora
      const horaServidor = Date.now() + reloj.current
      const lugares = ocupados.current
      for (const actor of vigentes.current) {
        const persona = actor.tipo === 'persona'
        let agenda = agendas.current[actor.id] ?? inicial(actor, ahora)
        let posicion = posiciones.current[actor.id] ?? enCasa(actor)
        const rejilla = persona && actor.diaLibre ? rejillas.current.fiesta : rejillas.current.normal
        const semilla = `${actor.id}:${Math.round(ahora / 1000)}`
        const ir = (meta, extra) => ({ ...sello(actor), fase: 'ida', ...caminar(rejilla, actor, posicion, meta, ahora), ...extra })
        const regresar = () => ({ ...sello(actor), fase: 'vuelta', ...caminar(rejilla, actor, posicion, casaDe(actor), ahora) })
        const elegir = () => {
          const meta = destino(actor, semilla, lugares, agenda.destino?.actividad)
          if (meta.clave) lugares.set(meta.clave, actor.id)
          return ir(meta)
        }

        // Una reunión o petición interrumpe lo que esté haciendo; al terminar, regresa a su escritorio (o a la fiesta).
        const deber = persona ? obligacion(actor, horaServidor) : null
        const fiesta = persona && Boolean(actor.diaLibre)
        if ((deber?.clave ?? null) !== (agenda.deber ?? null)) {
          liberar(lugares, agenda)
          if (deber) agenda = ir(deber.destino, { deber: deber.clave })
          else agenda = fiesta ? elegir() : regresar()
        } else if (persona && !agenda.deber && agenda.fiesta !== fiesta) {
          // Empieza o termina el día libre: caminan a la fiesta o de regreso a su escritorio desde donde estén.
          liberar(lugares, agenda)
          agenda = fiesta ? elegir() : regresar()
        } else if (persona && !agenda.deber && !fiesta && agenda.activo !== estaActivo(actor)) {
          // Se conectó o se desconectó: termina pronto lo que hacía (despierta y vuelve, o se levanta a pasear).
          const activo = estaActivo(actor)
          const pronto = !agenda.orden
            && ((activo && agenda.fase === 'estancia') || (!activo && agenda.fase === 'trabajo'))
          agenda = { ...agenda, activo }
          if (pronto) agenda.hasta = Math.min(agenda.hasta, ahora + 2000 + azar(semilla, 37) * 4000)
        }

        if (ahora >= agenda.hasta) {
          if (agenda.fase === 'trabajo' || agenda.fase === 'descanso') {
            agenda = elegir()
          } else if (agenda.fase === 'ida') {
            const d = agenda.destino
            if (d.escritorio) {
              agenda = { ...inicial(actor, ahora), orden: true }
              agenda.hasta = Math.max(agenda.hasta, ahora + 60000)
            } else {
              let espera
              let dormir
              if (agenda.deber) espera = Infinity
              else if (d.uso) espera = entre(USO_MS, azar(semilla, 11))
              else if (agenda.orden) espera = ORDEN_MS
              else if (fiesta) espera = entre(FIESTA_MS, azar(semilla, 13))
              else if (d.siesta && perfil(actor) !== 'activo' && perfil(actor) !== 'ocupado'
                       && azar(semilla, 41) < SIESTA.probabilidad) {
                espera = entre(SIESTA.estancia, azar(semilla, 43))
                dormir = ahora + entre(SIESTA.espera, azar(semilla, 47))
              } else espera = duracion(actor, 'estancia', semilla)
              agenda = { ...agenda, fase: 'estancia', inicio: ahora, hasta: ahora + espera, dormir }
            }
          } else if (agenda.fase === 'estancia') {
            liberar(lugares, agenda)
            const d = agenda.destino
            const luego = !agenda.deber && persona && !fiesta && d.luego && asientoEn(d.luego, semilla, lugares)
            if (luego) {
              // Del refri a comer algo y de la cafetera a tomarse el café, sentados
              lugares.set(luego.clave, actor.id)
              agenda = ir({ ...luego, pose: d.uso === 'refri' ? 'come' : 'cafe' })
            } else if (persona && fiesta) {
              agenda = elegir()
            } else if (persona && perfil(actor) === 'ausente' && azar(semilla, 45) < SIGUE_PASEANDO) {
              agenda = elegir()
            } else {
              agenda = regresar()
            }
          } else {
            agenda = inicial(actor, ahora)
          }
        }
        agendas.current[actor.id] = agenda

        if (agenda.fase === 'ida' || agenda.fase === 'vuelta') {
          const avance = Math.min(1, Math.max(0, (ahora - agenda.inicio) / Math.max(1, agenda.hasta - agenda.inicio)))
          const punto = puntoEn(agenda.ruta, avance * agenda.largo)
          posicion = { x: punto.x, y: punto.y, estado: 'Caminando', pose: 'camina', zona: agenda.destino.zona ?? null,
                       globo: agenda.deber ? deber?.globo : undefined }
        } else if (agenda.fase === 'estancia') {
          posicion = enDestino(agenda, ahora, deber)
        } else {
          posicion = enCasa(actor) // «en línea» puede cambiar con cada consulta
        }
        posiciones.current[actor.id] = posicion
      }
      resumir()
    }
    cuadro = requestAnimationFrame(mover)
    return () => cancelAnimationFrame(cuadro)
  }, [clave])

  // Manda a un agente a un mueble (clic en la escena). Devuelve un mensaje si no puede ir.
  const ordenar = useCallback((actorId, orden) => {
    const actor = vigentes.current.find((a) => a.id === actorId)
    const agenda = agendas.current[actorId]
    const posicion = posiciones.current[actorId]
    if (!actor || !agenda || !posicion || !rejillas.current) return { mensaje: 'Tu agente todavía no está listo' }
    if (agenda.deber) return { mensaje: 'Tu agente está ocupado en este momento' }
    const ahora = performance.now()
    const lugares = ocupados.current
    const rejilla = actor.diaLibre ? rejillas.current.fiesta : rejillas.current.normal
    let meta = null
    switch (orden.tipo) {
      case 'refri':
      case 'cafetera': {
        const lugar = orden.tipo === 'refri' ? REFRI : CAFETERA
        const clave = `uso:${lugar.uso}`
        const quien = lugares.get(clave)
        if (quien && quien !== actorId) {
          return { mensaje: orden.tipo === 'refri' ? 'Alguien más está usando el refri' : 'Alguien más está usando la cafetera' }
        }
        meta = { zona: 'cafeteria', clave, ...lugar }
        break
      }
      case 'librero': {
        let elegido = null
        LUGARES_LIBRERO.forEach((lugar, i) => {
          const clave = `libro:${i}`
          const quien = lugares.get(clave)
          if (quien && quien !== actorId) return
          const distancia = Math.abs(lugar.x - orden.x)
          if (!elegido || distancia < elegido.distancia) elegido = { distancia, meta: { zona: 'lectura', clave, ...lugar, estado: 'Buscando un libro' } }
        })
        if (!elegido) return { mensaje: 'Los libreros están ocupados' }
        meta = elegido.meta
        break
      }
      case 'sillon': {
        const elegido = masCercano(orden.x, orden.y, (p) => p.sillon, lugares, actorId)
        if (!elegido || elegido.distancia > 8) return { mensaje: 'Ese lugar está ocupado' }
        meta = { ...elegido.destino, pose: 'sentado', estado: 'Descansando' }
        break
      }
      case 'mascota': {
        const mascota = vigentes.current.find((a) => a.id === orden.mascota)
        const lugarMascota = mascota && posiciones.current[mascota.id]
        if (!lugarMascota) return { mensaje: 'No encuentro a la mascota' }
        const dx = posicion.x - lugarMascota.x
        const dy = posicion.y - lugarMascota.y
        const d = Math.hypot(dx, dy) || 1
        const junto = { x: lugarMascota.x + (dx / d) * 1.6, y: lugarMascota.y + (dy / d) * 1.6 }
        meta = { ...junto, zona: null, pose: 'acaricia', mira: hacia(junto, lugarMascota),
                 estado: `Acariciando a ${mascota.nombre}` }
        // La mascota se queda quieta, viendo a quien viene a acariciarla
        const viaje = caminar(rejilla, actor, posicion, meta, ahora)
        const deMascota = agendas.current[mascota.id]
        liberar(lugares, deMascota)
        agendas.current[mascota.id] = {
          ...sello(mascota), fase: 'estancia', inicio: ahora, hasta: viaje.hasta + ORDEN_MS * 0.6, orden: true,
          destino: { x: lugarMascota.x, y: lugarMascota.y, zona: null, pose: 'feliz', mira: hacia(lugarMascota, junto),
                     estado: 'Recibiendo cariño' },
        }
        break
      }
      case 'escritorio': {
        if (!orden.propio) return { mensaje: orden.dueno ? `Ese es el escritorio de ${orden.dueno}` : 'Ese escritorio no es tuyo' }
        if (agenda.fase === 'trabajo') {
          agendas.current[actorId] = { ...agenda, hasta: Math.max(agenda.hasta, ahora + 60000), orden: true }
          return { ok: true }
        }
        meta = { ...casaDe(actor), zona: null, escritorio: true }
        break
      }
      default:
        return { mensaje: null }
    }
    liberar(lugares, agenda)
    if (meta.clave) lugares.set(meta.clave, actorId)
    agendas.current[actorId] = { ...sello(actor), fase: 'ida', ...caminar(rejilla, actor, posicion, meta, ahora), orden: true }
    return { ok: true }
  }, [])

  return { posiciones, resumen, ordenar }
}
