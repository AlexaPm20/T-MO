import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  ALTO_JUNTAS, ALTO_SILLA, BANCOS_BARRA, CAFETERA, DESTINOS, DORMIDEROS_MASCOTA, elegirBaile, enPatio, GLOBOS, JUEGOS,
  BOCINAS, DINOSAURIO, LUGARES_LIBRERO, LUGARES_MAQUINA, MIRA, OBSTACULO_PATIO, OBSTACULOS_FIESTA, PAYASO,
  PUNTOS_FIESTA, REFRI, SILLAS_CAFE, SILLAS_JUNTAS, SONIDOS_SOLO, TIBURON, camasParaSlots,
} from './datos'
import {
  compatibleParaCharla, crearCharla, elegirGrupo, POSES_SOCIALES, puedeCharlar, turnoActual,
} from './charlas'
import {
  Circulacion, debeReplanificar, elegirApartado, ordenarCaminantes, SEPARACION_CUERPO,
} from './circulacion'
import {
  crearRejilla, estaLibre, largoRuta, LADO_REJILLA, puntoEn, rejillaConBloqueos, rutaHastaDestino,
} from './ruta'
import { acercarLimitado, elegirFuente, filasFrescas, RETENCION_FUENTE_MS, snapshotMasNuevo } from './sincronia'
import { avanzarRelojVisible } from './tiempo'
import { crearTransicionPose } from './transiciones'

const PAUSA_MS = 16
// No todos caminan a la vez: como máximo cinco monitos comparten pasillo. Las salidas espontáneas esperan
// su turno y las Obligaciones (reuniones, peticiones u órdenes) tienen prioridad.
const MAX_CAMINANTES = 5
const EN_CAMINO = new Set(['ida', 'vuelta'])
// Paso al caminar, en unidades del plano por segundo (1 unidad = 0.30 m).
const VELOCIDAD = { persona: 3.8, mascota: 3.0 }
// Mientras se corrige una posición remota (cambio de fila, de instantánea o de director), el monito puede avanzar
// hasta 1.8 veces su velocidad normal por cuadro. Nunca entra directo a la nueva posición.
const CORRECCION = 1.8
// Apartarse de un pasillo compartido puede requerir más de un paso; el tope evita desvíos grandes.
const MAX_DESVIO = 2.4
// Con la web abierta o el Stick encendido pasan casi todo el tiempo en su escritorio, con pausas cortas. Fuera de
// línea pasean por la oficina y apenas se sientan un rato en su lugar.
// Las estancias normales casi se duplican: los monitos permanecen más tiempo sentados, jugando o descansando.
const DURACION = {
  ocupado: { trabajo: [456000, 798000], estancia: [19000, 38000] },
  activo: { trabajo: [342000, 627000], estancia: [22800, 47500] },
  ausente: { trabajo: [15200, 38000], estancia: [57000, 133000] },
  mascota: { trabajo: [15200, 34200], estancia: [19000, 47500] },
}
// Si descansan en un sillón o una banca, a veces se quedan dormidos un buen rato.
const SIESTA = { estancia: [140000, 285000], espera: [30000, 55000], probabilidad: 0.55 }
// Fuera de línea, al terminar algo casi siempre siguen paseando en vez de volver al escritorio.
const SIGUE_PASEANDO = 0.7
// En la fiesta se quedan más tiempo en cada actividad; bailar dura especialmente para que no se muevan sin parar.
const FIESTA_MS = [35000, 65000]
const BAILE_MS = [60000, 110000]
const USO_MS = [10000, 16000]
const ORDEN_MS = 40000
// Después de comprar en una máquina caminan un rato con la lata o la bolsa de papitas en la mano.
const LLEVA_MS = [30000, 60000]
// Separación entre monitos: si dos quedan más cerca que SEPARACION, se hacen a un lado para no atravesarse. Solo se
// mueve quien camina (quien está sentado o en su lugar no se mueve) y nunca hacia un mueble o un muro.
const SEPARACION = 2
const EMPUJE_MAX = 0.8
export function separar(actores, posiciones, rejillaDe, desvios = {}, anteriores = {}) {
  const lista = actores.map((actor) => ({ actor, p: posiciones[actor.id] })).filter(({ p }) => p)
  // Si un camino está bloqueado y no hay hueco para apartarse, el monito que camina se queda en su último punto
  // seguro en vez de atravesar al otro. Se reintenta en el siguiente cuadro, cuando el pasillo se despeje.
  const detener = (quien) => {
    const previo = anteriores[quien.actor.id]
    if (!previo) return false
    quien.p = { ...quien.p, x: previo.x, y: previo.y }
    posiciones[quien.actor.id] = quien.p
    delete desvios[quien.actor.id]
    return true
  }
  for (let i = 0; i < lista.length; i++) {
    for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i]
      const b = lista[j]
      const caminaA = a.p.pose === 'camina'
      const caminaB = b.p.pose === 'camina'
      if (!caminaA && !caminaB) continue
      let dx = b.p.x - a.p.x
      let dy = b.p.y - a.p.y
      let distancia = Math.hypot(dx, dy)
      if (distancia >= SEPARACION) continue
      if (distancia < 0.001) { dx = 1; dy = 0; distancia = 1 } // encimados exactos: se separan a los lados
      const empuje = Math.min(EMPUJE_MAX, SEPARACION - Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y))
      const ux = dx / distancia
      const uy = dy / distancia
      // Si los dos caminan se reparten el empuje; si no, se mueve solo el que camina
      const partes = caminaA && caminaB ? [[a, -0.5], [b, 0.5]] : caminaA ? [[a, -1]] : [[b, 1]]
      let movido = false
      for (const [quien, signo] of partes) {
        const x = quien.p.x + ux * empuje * signo
        const y = quien.p.y + uy * empuje * signo
        if (estaLibre(rejillaDe(quien.actor), x, y)) {
          const id = quien.actor.id
          const anterior = desvios[id] ?? { x: 0, y: 0 }
          const nx = anterior.x + ux * empuje * signo
          const ny = anterior.y + uy * empuje * signo
          const tamano = Math.hypot(nx, ny)
          const escala = tamano > MAX_DESVIO ? MAX_DESVIO / tamano : 1
          desvios[id] = { x: nx * escala, y: ny * escala }
          quien.p = { ...quien.p, x, y }
          posiciones[id] = quien.p
          movido = true
        }
      }
      if (!movido) detener(caminaA ? a : b)
    }
  }
}

// Un partido de futbolito o ping-pong entre dos; si no hay rival, se juega solo un rato.
const PARTIDA_MS = [50000, 100000]
const SOLO_MS = [30000, 50000]
// Qué tan seguido van solos a las máquinas al pasar por la biblioteca.
const PROBABILIDAD_MAQUINA = 0.3
// Cuánto tiempo se ve una petición: las ya resueltas, un momento; las que esperan al líder, hasta 15 minutos.
const MUESTRA_PETICION = 45 * 1000
const MUESTRA_PENDIENTE = 15 * 60 * 1000
// Las charlas se intentan armar por ranuras estables (no cada cuadro) y dejan un enfriamiento por persona. Los
// murmullos de quien está solo también viven en una ranura y duran apenas unos segundos.
const RANURA_CHARLA = 4000
const RANURA_SONIDO = 21000
const DURACION_SONIDO = 3600
const DURACION_REVISION = [8000, 15000]
const MAX_CHARLAS_NUEVAS = 2

const ESTADOS = {
  cafeteria: 'Tomando café', lectura: 'Leyendo', recreativa: 'Descansando', fiesta: 'De fiesta',
  juegos: 'Viendo el partido', ventana: 'Descansando', sillones: 'Descansando', recepcion: 'Platicando',
  antojo: 'Comiendo algo',
}
const ESTADO_POSE = {
  come: 'Comiendo', soda: 'Tomando un refresco', snack: 'Comiendo papitas', baila: 'Bailando', platica: 'Platicando',
  refri: 'Abriendo el refri', sirve: 'Sirviendo café', sentado_mesa: 'En la cafetería',
}
// Postura de pie según lo que lleva en la mano (de las máquinas).
const POSE_LLEVA = { papitas: 'snack', lata: 'soda' }
const DE_PIE = new Set(['pie', 'platica', 'snack', 'soda'])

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
  // El desfase por agente/actividad evita que todos terminen exactamente al mismo tiempo.
  return entre(DURACION[perfil(actor)][clase], azar(semilla, clase.length))
    + azar(`${actor.id}:${clase}`, 93) * 3500
}

// Pequeño desfase determinista para la estancia en un lugar: dos personas que llegan juntas no se levantan igual.
const desfaseActividad = (actor, actividad) => azar(`${actor.id}:${actividad}`, 95) * 2500

// Si otro agente termina su actividad casi al mismo tiempo, este espera 2–8 s antes de elegir otro destino. Se
// aplica una sola vez por estancia para no estirar el paseo sin fin.
function salidaEnColision(id, agendas, ahora) {
  for (const [otroId, otra] of Object.entries(agendas)) {
    if (otroId === id || !otra || otra.escalonada) continue
    if (!['estancia', 'trabajo', 'descanso'].includes(otra.fase)) continue
    if (otra.hasta >= ahora - 1000 && otra.hasta <= ahora + 1200) return true
  }
  return false
}

// Cuántos monitos están en la calle ahora mismo, sin contar a quien está pidiendo turno.
function caminantesDe(agendas, excepto) {
  let total = 0
  for (const [id, agenda] of Object.entries(agendas)) {
    if (id !== excepto && agenda && EN_CAMINO.has(agenda.fase)) total++
  }
  return total
}

// Frase breve de pendientes al llegar, con los contadores que ya publica la oficina. Si el actor no trae contadores
// (por ejemplo, una mascota o datos incompletos), no se inventa nada: solo se ve el gesto de revisar el teléfono.
function pendientesDe(actor) {
  const datos = actor.datos
  if (!datos) return null
  // Actividades abiertas (pendientes o en proceso) + incidentes abiertos, como se acordó.
  const abiertas = datos.actividades_abiertas ?? datos.actividades_en_curso ?? datos.actividades_vencidas
  const incidentes = datos.incidentes_abiertos
  if (!Number.isFinite(abiertas) && !Number.isFinite(incidentes)) return null
  const total = Math.max(0, (Number(abiertas) || 0) + (Number(incidentes) || 0))
  return total > 0 ? `Hay ${total} pendiente${total === 1 ? '' : 's'}` : 'No hay pendientes nuevos'
}

// Lee las posiciones y agendas del cuadro y decide qué charlas siguen, cuáles se cierran y cuáles empiezan. Solo
// escribe globos y estados: nunca mueve a nadie ni reserva asientos. Las charlas se cierran completas en cuanto uno
// de sus miembros se va, duerme o cambia de actividad; el que queda vuelve a su actividad individual.
function coordinarCharlas({ vigentes, agendas, posiciones, charlas, ultimaCharla }, ahora) {
  const porId = new Map(vigentes.map((actor) => [actor.id, actor]))
  const candidato = (id) => {
    const actor = porId.get(id)
    const agenda = agendas[id]
    const posicion = posiciones[id]
    if (!actor || !agenda || !posicion) return null
    return {
      id, tipo: actor.tipo, fase: agenda.fase, deber: agenda.deber, dormido: posicion.dormido,
      uso: Boolean(agenda.destino?.uso), juego: Boolean(agenda.destino?.juego),
      pose: posicion.pose, zona: posicion.zona ?? agenda.destino?.zona ?? null,
      x: posicion.x, y: posicion.y, mira: posicion.mira, asiento: posicion.asiento ?? agenda.destino?.asiento ?? null,
      clave: agenda.destino?.clave ?? null, actor, agenda, posicion,
    }
  }
  const cerrar = (id, charla) => {
    charlas.delete(id)
    for (const miembro of charla.miembros) {
      ultimaCharla.set(miembro, ahora)
      const agenda = agendas[miembro]
      // Al terminar la charla, cada quien se queda un rato distinto antes de levantarse.
      if (agenda?.fase === 'estancia' && !agenda.deber && Number.isFinite(agenda.hasta)) {
        const receso = 1500 + azar(`${miembro}:${charla.id}`, 101) * 5000
        agendas[miembro] = { ...agenda, hasta: Math.max(agenda.hasta, ahora + receso) }
      }
    }
  }

  // 1. Validar las charlas en curso: todos sus miembros siguen sentados/parados cerca y sin una obligación nueva.
  for (const [id, charla] of charlas) {
    const grupo = charla.miembros.map(candidato)
    let valida = ahora < charla.fin && grupo.length >= 2
      && grupo.every((quien) => quien && puedeCharlar(quien) && quien.zona === charla.zona)
    if (valida) {
      for (let i = 0; i < grupo.length && valida; i++) {
        for (let j = i + 1; j < grupo.length; j++) {
          if (!compatibleParaCharla(grupo[i], grupo[j])) {
            valida = false
            break
          }
        }
      }
    }
    if (!valida) cerrar(id, charla)
  }

  // 2. Armar charlas nuevas en ranuras estables. Solo inicia quien pasa su probabilidad y ya cumplió su descanso.
  const ranura = Math.floor(ahora / RANURA_CHARLA)
  const ids = [...porId.entries()]
    .filter(([id, actor]) => actor.tipo === 'persona' && !charlas.has(id))
    .map(([id]) => id)
  const orden = ids.slice().sort((a, b) => azar(`${ranura}:${a}`, 105) - azar(`${ranura}:${b}`, 105))
  // Como máximo dos charlas nuevas por ranura, aunque el reloj pase por el mismo tramo varias veces.
  let nuevas = [...charlas.values()].filter((charla) => Math.floor(charla.inicio / RANURA_CHARLA) === ranura).length
  for (const id of orden) {
    if (nuevas >= MAX_CHARLAS_NUEVAS) break
    if (charlas.has(id)) continue
    const yo = candidato(id)
    if (!puedeCharlar(yo)) continue
    const enfriamiento = 18000 + azar(`${id}:charla`, 103) * 22000
    if (ahora - (ultimaCharla.get(id) ?? -Infinity) < enfriamiento) continue
    if (Number.isFinite(yo.agenda.hasta) && yo.agenda.hasta - ahora < 9000) continue
    if (azar(`${id}:${ranura}`, 107) >= 0.32) continue
    const candidatos = ids
      .filter((otroId) => otroId !== id && !charlas.has(otroId))
      .map(candidato)
      .filter((otro) => otro && puedeCharlar(otro)
        && (!Number.isFinite(otro.agenda.hasta) || otro.agenda.hasta - ahora >= 6000))
    const grupo = elegirGrupo(yo, candidatos, { maximo: 3, semilla: `${ranura}:${id}` })
    if (!grupo) continue
    const charla = crearCharla({
      miembros: grupo.map((miembro) => miembro.id), zona: yo.zona,
      semilla: `${ranura}:${id}:${grupo.map((miembro) => miembro.id).join('|')}`, ahora,
    })
    if (!charla) continue
    charlas.set(charla.id, charla)
    nuevas += 1
  }

  // 3. Escribir en las posiciones: un solo globo por charla (el del turno actual) y estado «Platicando» para todos.
  const enCharla = new Map()
  for (const charla of charlas.values()) {
    const turno = turnoActual(charla, ahora)
    if (!turno) continue
    const centro = {
      x: charla.miembros.reduce((suma, id) => suma + (posiciones[id]?.x ?? 0), 0) / charla.miembros.length,
      y: charla.miembros.reduce((suma, id) => suma + (posiciones[id]?.y ?? 0), 0) / charla.miembros.length,
    }
    for (const miembro of charla.miembros) {
      const posicion = posiciones[miembro]
      // Al charlar se miran entre sí; el centro del grupo queda al frente.
      if (posicion) posicion.mira = hacia(posicion, centro)
      enCharla.set(miembro, { charla, turno })
    }
  }
  for (const [id, posicion] of Object.entries(posiciones)) {
    const actual = enCharla.get(id)
    const agenda = agendas[id]
    if (actual) {
      posicion.estado = 'Platicando'
      posicion.charla = actual.charla.id
      if (actual.turno.actorId === id) posicion.globo = actual.turno.texto
      else delete posicion.globo
      continue
    }
    delete posicion.charla
    if (porId.get(id)?.tipo !== 'persona') continue
    if (!agenda || agenda.deber || posicion.globo || posicion.dormido || posicion.pose === 'camina') continue
    if (!POSES_SOCIALES.has(posicion.pose)) continue
    // Sin compañía no se inventa una conversación: se queda en una postura neutral y, como mucho, tararea.
    if (posicion.pose === 'platica') {
      posicion.estado = porId.get(id)?.diaLibre ? 'De fiesta' : 'Descansando'
      posicion.pose = posicion.asiento != null ? 'sentado' : 'pie'
    }
    const ranuraSonido = Math.floor(ahora / RANURA_SONIDO)
    if (azar(`${id}:${ranuraSonido}`, 109) >= 0.16) continue
    if (ahora - ranuraSonido * RANURA_SONIDO >= DURACION_SONIDO) continue
    // Si hay alguien cerca (aunque no estén charlando), mejor silencio que hablar solo.
    const compania = Object.entries(posiciones).some(([otroId, otra]) => otroId !== id
      && porId.get(otroId)?.tipo === 'persona' && Math.hypot(otra.x - posicion.x, otra.y - posicion.y) < 3.4)
    if (compania) continue
    const sonido = SONIDOS_SOLO[Math.floor(azar(`${id}:${ranuraSonido}`, 111) * SONIDOS_SOLO.length)]
    posicion.globo = sonido
    posicion.estado = 'Tarareando'
  }
}

// Cuánto se muestra cada estado en vivo: lo que dura la acción o un instante para el resultado.
const DURACION_EVENTO = {
  escuchando: 60000, pensando: 120000, preparando: 15 * 60 * 1000, consultando: 120000, buscando: 180000,
  sin_internet: 8000, problema_tecnico: 8000, ejecutado: 6000, cancelado: 4000, error: 4000,
}
const ETIQUETA_EVENTO = {
  escuchando: 'Escuchando', pensando: 'Pensando', preparando: 'Consultando información',
  consultando: 'Consultando información', buscando: 'Buscando información', sin_internet: 'Sin internet',
  problema_tecnico: 'Problema técnico', ejecutado: 'Trabajando', cancelado: 'Trabajando', error: 'Problema técnico',
}

// El globo de la oficina debe decir la acción real, no «Preparando…»: se usa el nombre de la tool que publica el
// servidor. El resultado puede ser más específico (reunión agendada, incidente registrado…).
const ACCION_EVENTO = {
  preparar_reunion: { trabajando: 'Agendando reunión…', hecho: 'Reunión agendada' },
  preparar_incidente: { trabajando: 'Registrando incidente…', hecho: 'Incidente registrado' },
  preparar_asignar_actividad: { trabajando: 'Asignando actividad…', hecho: 'Actividad asignada' },
  preparar_estado_actividad: { trabajando: 'Actualizando actividad…', hecho: 'Actividad actualizada' },
  preparar_aviso: { trabajando: 'Enviando aviso…', hecho: 'Aviso enviado' },
  preparar_estado_incidente: { trabajando: 'Actualizando incidente…', hecho: 'Incidente actualizado' },
  consultar_minutas_pendientes: { trabajando: 'Revisando minutas pendientes…', hecho: 'Minutas revisadas' },
  consultar_reportes_recientes: { trabajando: 'Consultando reportes recientes…', hecho: 'Reportes revisados' },
  consultar_banco_memoria: { trabajando: 'Consultando la biblioteca…', hecho: 'Consulta terminada' },
}

const FOCO_AGENTE_MS = 20 * 1000

function enFocoAgente(actor, ahora) {
  if (actor.tipo !== 'persona' || actor.diaLibre) return false
  const fecha = Date.parse(actor.evento?.momento)
  return Number.isFinite(fecha) && ahora - fecha < FOCO_AGENTE_MS
}

// Lo que el agente tiene que hacer sí o sí, por encima del paseo: un evento en vivo, una reunión o una petición.
function obligacion(actor, ahora, ocupados, posicion, camas) {
  const evento = actor.evento
  if (evento && evento.estado !== 'listo') {
    const fecha = Date.parse(evento.momento)
    const duracion = DURACION_EVENTO[evento.estado]
    if (duracion && !Number.isNaN(fecha) && ahora - fecha < duracion) {
      // Una consulta del chat o del Stick interrumpe el paseo. La regla visual es siempre la misma: el monito
      // contesta con el teléfono en la mano **mientras camina de regreso a su escritorio**; al llegar guarda el
      // teléfono y se pone a teclear. Solo una reunión en curso lo mantiene en su silla, hablando por teléfono.
      // Antes, si estaba lejos (>20 unidades), se quedaba plantado en el pasillo con el teléfono y no volvía.
      const enReunion = (actor.reuniones ?? []).some((r) => ahora >= r.inicio && ahora < r.fin)
      const destino = enReunion
        ? { x: posicion?.x ?? actor.x, y: posicion?.y ?? actor.y, pose: 'telefono',
            mira: posicion?.mira ?? MIRA.frente, asiento: posicion?.asiento, zona: posicion?.zona ?? null }
        : { x: actor.x, y: actor.y, pose: 'teclea', mira: MIRA.atras, asiento: ALTO_SILLA, zona: null,
            celularForzado: true }
      const accion = ACCION_EVENTO[evento.tipo]
      const esFallo = ['error', 'sin_internet', 'problema_tecnico'].includes(evento.estado)
      const etiqueta = esFallo ? ETIQUETA_EVENTO[evento.estado] : (accion
        ? (evento.estado === 'ejecutado' ? accion.hecho : accion.trabajando)
        : (ETIQUETA_EVENTO[evento.estado] ?? 'Trabajando'))
      return {
        clave: `evento:${evento.estado}:${evento.momento}`,
        destino,
        estado: enReunion ? `${etiqueta} desde la reunión` : etiqueta,
        globo: esFallo ? (evento.texto || etiqueta) : (accion ? etiqueta : (evento.texto || etiqueta || 'Trabajando…')),
      }
    }
  }
  for (const r of actor.reuniones ?? []) {
    if (ahora >= r.inicio && ahora < r.fin) {
      const inicio = Number.isInteger(r.asiento) ? r.asiento : 0
      let silla = null
      let claveSilla = null
      for (let i = 0; i < SILLAS_JUNTAS.length; i++) {
        const indice = (inicio + i) % SILLAS_JUNTAS.length
        const clave = `juntas:${indice}`
        if (!ocupados?.has(clave) || ocupados.get(clave) === actor.id) {
          silla = SILLAS_JUNTAS[indice]
          claveSilla = clave
          break
        }
      }
      // Si ya no hay silla, se queda de pie junto a la mesa en lugar de encimarse.
      const destino = silla
        ? { x: silla.x, y: silla.y, pose: 'sentado', mira: silla.mira, asiento: ALTO_JUNTAS, zona: 'juntas', clave: claveSilla }
        : { x: 80, y: 24, pose: 'pie', mira: MIRA.frente, zona: 'juntas' }
      // Solo el primer participante muestra el globo; los demás conservan su nombre y su estado en la lista.
      const muestraGlobo = r.participantes?.[0] === actor.usuario
      return {
        clave: `reunion:${r.id}`,
        destino,
        estado: r.virtual ? 'En reunión virtual' : 'En reunión',
        globo: muestraGlobo ? `En reunión: ${r.titulo}` : undefined,
      }
    }
  }
  const p = actor.peticion
  if (p) {
    const pendiente = p.estado === 'pendiente'
    if (ahora - p.fecha < (pendiente ? MUESTRA_PENDIENTE : MUESTRA_PETICION)) {
      return {
        clave: `peticion:${p.id}`,
        // También cubre el director de servidor, que no recibe los eventos SSE: una consulta reciente deja
        // petición en la base y el monito vuelve a su escritorio mirando el teléfono.
        destino: { x: actor.x, y: actor.y, pose: 'teclea', mira: MIRA.atras, asiento: ALTO_SILLA, zona: null,
          celularForzado: true },
        estado: pendiente ? 'Esperando aprobación' : 'Atendiendo una petición',
        globo: pendiente ? 'Esperando aprobación del líder' : GLOBOS[p.tipo] ?? 'Trabajando en una petición…',
      }
    }
  }
  // El chat o el Stick acaban de hablar: se queda en su escritorio un rato más para no levantarse y volver a
  // sentarse entre mensajes. Después de 20 segundos retoma su rutina.
  if (enFocoAgente(actor, ahora)) {
    return {
      clave: 'foco:agente',
      destino: { x: actor.x, y: actor.y, pose: 'teclea', mira: MIRA.atras, asiento: ALTO_SILLA, zona: null },
      estado: 'Trabajando',
    }
  }
  // Sin nada urgente que atender, quien no está activo va a su cama. El evento, la reunión y la petición tienen
  // prioridad: si tiene algo pendiente, se despierta; al terminar vuelve al dormitorio.
  if (!estaActivo(actor)) {
    const cama = camas?.get(actor.id)
    if (cama) {
      return {
        clave: `dormir:${cama.clave}`,
        destino: { ...cama, x: cama.actorX ?? cama.x, y: cama.actorY ?? cama.y, pose: 'acostado', estado: 'Dormido', mira: MIRA.frente },
        estado: 'Dormido',
        dormir: true,
      }
    }
  }
  return null
}

// Punto de acceso delante de un sillón: el monito llega de frente, nunca por la espalda.
function conAcceso(punto) {
  if (!punto.sillon || !Number.isFinite(punto.mira) || punto.acceso) return punto
  // Cerca del borde del asiento, no dos unidades al frente: en los sofás junto a la fuente un acceso lejano
  // quedaba dentro de su obstáculo y el motor recortaba la llegada por atrás.
  const distancia = 1.2
  return { ...punto, acceso: { x: punto.x + Math.sin(punto.mira) * distancia,
    y: punto.y + Math.cos(punto.mira) * distancia } }
}

// Fiesta del día libre: 22 puntos exclusivos, con reserva y rotación libre. No usa posiciones aleatorias que
// puedan encimarse; si no hay lugar, se queda esperando junto a la pista.
function destinoFiesta(semilla, ocupados, anterior, posiciones = null) {
  const dentroDeBocina = (punto) => BOCINAS.some(([x, y]) => Math.abs(punto.x - x) < 2.7 && Math.abs(punto.y - y) < 2.5)
  const otros = [
    ...Object.values(posiciones ?? {}).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)),
    { x: PAYASO.x, y: PAYASO.y }, { x: TIBURON.x, y: TIBURON.y }, { x: DINOSAURIO.x, y: DINOSAURIO.y },
  ]
  const distancia = (p) => otros.length
    ? Math.min(...otros.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))
    : 0
  const libres = PUNTOS_FIESTA.filter((p) => !dentroDeBocina(p) && !ocupados.has(p.clave)
    && !(anterior === p.clave && PUNTOS_FIESTA.length > 1))
  if (!libres.length) {
    return { zona: 'fiesta', x: 50, y: 50.5, pose: 'platica', mira: MIRA.atras,
             actividad: 'platica', clave: 'fiesta:espera' }
  }
  // La fiesta debe sentirse como fiesta: la mayoría de los cambios terminan en la pista. Entre los puntos
  // disponibles se prefiere el que queda más lejos de otros monitos y de los NPC, para no amontonarse.
  const baila = libres.filter((p) => p.actividad === 'baila')
  const grupo = baila.length && azar(semilla, 23) < 0.72 ? baila : libres
  const ordenados = [...grupo].sort((a, b) => {
    const puntaje = (p) => distancia(p) + (p.actividad === 'baila' ? 2.5 : 0)
      + azar(`${semilla}:${p.clave}`, 29) * 0.8
    return puntaje(b) - puntaje(a)
  })
  return { zona: 'fiesta', ...conAcceso(ordenados[0]) }
}

// Un lugar libre de una zona (por ejemplo, un asiento después de pasar por el refri o un rincón para comerse las
// papitas); en la cafetería solo cuentan los asientos.
function lugarEn(zona, semilla, ocupados) {
  const puntos = DESTINOS[zona] ?? []
  const inicio = Math.floor(azar(semilla, 39) * puntos.length)
  for (let i = 0; i < puntos.length; i++) {
    const indice = (inicio + i) % puntos.length
    const clave = puntos[indice].clave ?? `${zona}:${indice}`
    const punto = puntos[indice]
    if (punto.uso || (zona === 'cafeteria' && punto.asiento == null) || ocupados.has(clave)) continue
    return { zona, clave, ...punto }
  }
  return null
}

// Elige una zona favorita y un lugar libre en ella. Las personas ocupan el asiento (nadie se encima); las mascotas
// solo se acercan, sin sentarse, y pueden echarse una siesta donde sea.
function destino(actor, semilla, ocupados, anterior, posiciones = null) {
  if (actor.diaLibre && actor.tipo === 'persona') return destinoFiesta(semilla, ocupados, anterior, posiciones)
  const zona = actor.favoritas?.[Math.floor(azar(semilla, 3) * actor.favoritas.length)] ?? 'recreativa'
  const puntos = DESTINOS[zona] ?? DESTINOS.recreativa
  const inicio = Math.floor(azar(semilla, 5) * puntos.length)
  if (actor.tipo === 'mascota') {
    // Las mascotas duermen sobre un sillón, banca o ventana libre; si no hay, se echan en el piso.
    const inicioDormidero = Math.floor(azar(semilla, 61) * DORMIDEROS_MASCOTA.length)
    for (let i = 0; i < DORMIDEROS_MASCOTA.length; i++) {
      const indice = (inicioDormidero + i) % DORMIDEROS_MASCOTA.length
      const punto = DORMIDEROS_MASCOTA[indice]
      const clave = punto.clave ?? `mascota:${indice}`
      if (ocupados.has(clave)) continue
      return { zona: punto.zona, clave, x: punto.x, y: punto.y, asiento: punto.asiento,
               pose: 'pie', mira: MIRA.frente, siesta: true }
    }
    const punto = puntos[inicio]
    return { zona, x: punto.x + (azar(semilla, 7) - 0.5) * 3, y: punto.y + 1.5 + azar(semilla, 9) * 1.5, pose: 'pie',
             siesta: true }
  }
  // En la cafetería, la mitad de las veces primero pasan por el refri o la cafetera y después se sientan
  if (zona === 'cafeteria' && azar(semilla, 17) < 0.5) {
    const lugar = azar(semilla, 19) < 0.5 ? REFRI : CAFETERA
    const clave = `uso:${lugar.uso}`
    if (!ocupados.has(clave)) return { zona, clave, ...conAcceso(lugar) }
  }
  // En la biblioteca, a veces compran un refresco o unas papitas en las máquinas
  if (zona === 'lectura' && azar(semilla, 51) < PROBABILIDAD_MAQUINA) {
    const lugar = LUGARES_MAQUINA[azar(semilla, 53) < 0.5 ? 'soda' : 'papitas']
    const clave = `uso:${lugar.uso}`
    if (!ocupados.has(clave)) return { zona, clave, ...conAcceso(lugar) }
  }
  // En la sala de juegos buscan con quién jugar (lo resuelve el motor); si no, se quedan viendo
  const jugar = zona === 'juegos'
  for (let i = 0; i < puntos.length; i++) {
    const indice = (inicio + i) % puntos.length
    const clave = puntos[indice].clave ?? `${zona}:${indice}`
    if (puntos[indice].uso || ocupados.has(clave)) continue
    return { zona, clave, jugar, ...conAcceso(puntos[indice]) }
  }
  // Todo ocupado: se queda de pie cerca del primer lugar.
  const punto = puntos[inicio]
  return { zona, jugar, x: punto.x + (azar(semilla, 7) - 0.5) * 3, y: punto.y + 2 + azar(semilla, 9), pose: 'platica' }
}

function enEscritorio(actor) {
  if (actor.tipo === 'mascota') return { pose: 'pie', estado: 'Descansando' }
  return estaActivo(actor)
    ? { pose: 'teclea', mira: MIRA.atras, asiento: ALTO_SILLA, estado: 'Trabajando' }
    : { pose: 'sentado', mira: MIRA.atras, asiento: ALTO_SILLA, estado: 'En su escritorio' }
}

const faseBase = (actor) => (actor.tipo === 'persona' ? 'trabajo' : 'descanso')
// Al volver al escritorio también se conocen la postura y el asiento: así la ruta termina en la silla y no en la
// celda libre más cercana, que después obligaba a un salto al sentarse.
const casaDe = (actor) => ({ x: actor.x, y: actor.y, ...enEscritorio(actor) })
const enCasa = (actor) => ({ x: actor.x, y: actor.y, zona: null, ...enEscritorio(actor) })
// Con qué estado del actor se hizo la agenda: si cambia (día libre, en línea), el motor reacciona.
const sello = (actor) => ({ fiesta: Boolean(actor.diaLibre) && actor.tipo === 'persona', activo: estaActivo(actor) })

function inicial(actor, ahora) {
  const base = faseBase(actor)
  return { ...sello(actor), fase: base, inicio: ahora,
           hasta: ahora + duracion(actor, 'trabajo', `${actor.id}:${Math.round(ahora / 1000)}`) }
}

const claveCama = (cama) => cama?.clave ?? `cama:${cama?.slot ?? `${cama?.x}:${cama?.y}`}`

// Una cama libre: primero la asignada a la persona; si está ocupada, la primera disponible.
function camaLibre(actor, camas, ocupados) {
  const propia = camas?.get?.(actor.id)
  if (propia && !ocupados.has(claveCama(propia))) return propia
  for (const cama of camas?.values?.() ?? []) {
    if (!ocupados.has(claveCama(cama))) return cama
  }
  return propia
}

// Si no hay escena guardada y la persona está desconectada, empieza dormida en su cama. Solo se llama al sembrar
// por primera vez; una escena guardada siempre tiene prioridad.
function enCama(actor, camas, ocupados, ahora) {
  const cama = camaLibre(actor, camas, ocupados)
  if (!cama) return enCasa(actor)
  const clave = claveCama(cama)
  if (clave) ocupados.set(clave, actor.id)
  const destino = {
    ...cama, x: cama.actorX ?? cama.x, y: cama.actorY ?? cama.y, pose: 'acostado',
    estado: 'Dormido', mira: MIRA.frente, zona: 'dormitorio', clave,
  }
  const agenda = {
    ...sello(actor), fase: 'estancia', inicio: ahora, destino,
    hasta: ahora + 1600 + azar(actor.id, 61) * 1400,
  }
  return { posicion: enDestino(agenda, ahora), agenda }
}

// Estado con el que entra un actor nuevo a una simulación ya en marcha. Si la escena inicial trae su posición se
// respeta; si no, empieza en su escritorio, en su cama (desconectado) o en la fiesta sin mover a nadie más.
function sembrarActor(actor, guardada, ahora, ocupados, camas) {
  if (guardada) {
    const posicion = posicionSembrada(actor, guardada)
    const destinoInicial = {
      x: posicion.x, y: posicion.y, zona: posicion.zona, pose: posicion.pose, mira: posicion.mira,
      asiento: posicion.asiento, estado: posicion.estado, clave: null,
    }
    return {
      posicion,
      agenda: { ...sello(actor), fase: 'estancia', inicio: ahora, destino: destinoInicial,
        hasta: ahora + 1600 + azar(actor.id, 61) * 1400 },
    }
  }
  if (actor.diaLibre && actor.tipo === 'persona') {
    // Si la oficina abre con el día libre ya puesto, cada quien empieza en la fiesta (sin caminar desde su lugar).
    const ir = destino(actor, `${actor.id}:inicio`, ocupados)
    if (ir.clave) ocupados.set(ir.clave, actor.id)
    const agenda = { ...sello(actor), fase: 'estancia', inicio: ahora, destino: ir,
      hasta: ahora + entre(ir.actividad === 'baila' ? BAILE_MS : FIESTA_MS, azar(actor.id, 3)) }
    return { posicion: enDestino(agenda, ahora), agenda }
  }
  if (actor.tipo === 'persona' && !estaActivo(actor)) return enCama(actor, camas, ocupados, ahora)
  return { posicion: enCasa(actor), agenda: inicial(actor, ahora) }
}

// Suelta el lugar que tenía apartado (solo si sigue siendo suyo) y, si jugaba, su lado de la mesa.
function liberar(ocupados, agenda, id, partidas) {
  const d = agenda?.destino
  if (!d?.clave) return
  const dueno = ocupados.get(d.clave)
  if (!dueno || (id && dueno !== id)) return
  ocupados.delete(d.clave)
  const partida = d.juego && partidas?.get(d.juego)
  if (partida?.jugadores[d.lado] === dueno) partida.jugadores[d.lado] = null
}

// Una reserva solo vale si su dueño sigue existiendo y sigue teniendo ese destino en su agenda. Si no,
// se borra antes de decidir si una mesa, silla, cama o lado de juego está libre. Así no quedan reservas fantasma.
function limpiarOcupados(ocupados, agendas, vigentes) {
  const vivos = new Set(vigentes.map((actor) => actor.id))
  for (const [clave, dueno] of ocupados) {
    const agenda = agendas[dueno]
    if (!vivos.has(dueno) || !agenda || agenda.destino?.clave !== clave) ocupados.delete(clave)
  }
}

function reservaLibre(ocupados, agendas, clave, actorId) {
  const dueno = ocupados.get(clave)
  if (!dueno || dueno === actorId) return true
  const agenda = agendas[dueno]
  if (!agenda || agenda.destino?.clave !== clave) {
    ocupados.delete(clave)
    return true
  }
  return false
}

// Dirección del tramo actual de la ruta. Se mira un poco adelante para no girar con el último punto de la
// interpolación; si el tramo es casi nulo, se conserva la orientación anterior.
export function rumboDeRuta(ruta, distancia, largo, respaldo = 0) {
  if (!Array.isArray(ruta) || !ruta.length) return respaldo
  const actual = puntoEn(ruta, distancia)
  const siguiente = puntoEn(ruta, Math.min(largo, distancia + 0.8))
  const dx = siguiente.x - actual.x
  const dy = siguiente.y - actual.y
  if (Math.hypot(dx, dy) < 0.015) return respaldo
  return Math.atan2(dx, dy)
}

// Sale caminando por los pasillos hacia «meta»; la duración depende del largo real de la ruta. De vez en cuando
// hace una parte del trayecto mirando el celular; el tramo se guarda para que la escena cambie la postura sin
// tocar la ruta y el teléfono se guarde al llegar.
function caminar(rejilla, actor, desde, meta, ahora) {
  // La corrección vive en rutaHastaDestino: inicio exacto en la posición real, fin exacto en el asiento/cama si
  // se llegó, y «completa: false» cuando el destino es inalcanzable (no se recorta el final en silencio).
  const { ruta, completa } = rutaHastaDestino(rejilla, { x: desde.x, y: desde.y }, meta)
  const ultimo = ruta[ruta.length - 1] ?? { x: desde.x, y: desde.y }
  const asiento = meta.asiento != null || meta.pose === 'acostado'
  // Los destinos de pie que caen dentro del área inflada de un mueble (fuente, mesas, respaldos) también deben
  // terminar donde el cuerpo puede estar. Sin asiento/cama, el destino efectivo es el último punto de la ruta.
  const destino = completa && asiento
    ? meta
    : {
        ...meta, x: ultimo.x, y: ultimo.y,
        asiento: asiento && completa ? meta.asiento : undefined,
        pose: completa ? meta.pose : 'pie',
      }
  const largo = largoRuta(ruta)
  const tiempo = Math.max(600, (largo / (VELOCIDAD[actor.tipo] ?? VELOCIDAD.persona)) * 1000)
  const semilla = `${actor.id}:${Math.round(ahora / 1000)}:${meta.clave ?? `${Math.round(meta.x)},${Math.round(meta.y)}`}`
  // Una consulta o petición lleva el teléfono desde el primer paso hasta el escritorio; el paseo normal solo lo
  // saca en un tramo intermedio.
  const celular = meta.celularForzado
    ? [0, 1]
    : actor.tipo === 'persona' && azar(semilla, 63) < 0.38
      ? [0.12 + azar(semilla, 65) * 0.2, 0.55 + azar(semilla, 67) * 0.25]
      : null
  return { inicio: ahora, hasta: ahora + tiempo, ruta, largo, completa, destino, celular, espera: 0 }
}

// Replanifica desde la última posición segura hasta el destino original, rodeando a los demás actores. No toca
// el destino ni recorta el inicio: la nueva ruta vuelve a empezar en el punto visible.
function replanificar(actor, agenda, desde, ahora, m) {
  if (!agenda?.destino || !m.rejillas) return false
  const fiesta = actor.tipo === 'persona' && Boolean(actor.diaLibre)
  const base = rejillaPara(m.rejillas, desde, agenda.destino, fiesta)
  const bloqueos = []
  for (const otro of m.vigentes) {
    if (otro.id === actor.id) continue
    const p = m.posiciones[otro.id]
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    // No se bloquea el arranque: si otro está pegado, primero se le deja salir del roce.
    if (Math.hypot(p.x - desde.x, p.y - desde.y) <= SEPARACION_CUERPO + 1) continue
    bloqueos.push({ x: p.x, y: p.y })
  }
  const rejilla = rejillaConBloqueos(base, bloqueos, 1)
  const { ruta, completa } = rutaHastaDestino(rejilla, desde, agenda.destino)
  const largo = largoRuta(ruta)
  if (!ruta.length) return false
  const tiempo = Math.max(600, (largo / (VELOCIDAD[actor.tipo] ?? VELOCIDAD.persona)) * 1000)
  agenda.ruta = ruta
  agenda.largo = largo
  agenda.completa = completa
  agenda.inicio = ahora
  agenda.hasta = ahora + tiempo
  agenda.espera = 0
  agenda.ultimoReplan = ahora
  agenda.replans = (agenda.replans ?? 0) + 1
  return true
}

// Marca el cambio de postura para que el Actor interpole sentarse/levantarse o acostarse/despertar con más calma.
// Las coordenadas no se tocan: la ruta ya terminó en el asiento/cama real.
function conTransicionPose(anterior, posicion) {
  if (!anterior || !posicion) return posicion
  // La transición dura varios cuadros: se conserva mientras siga vigente y la postura final no haya cambiado.
  const previa = anterior.transicion
  if (previa && performance.now() < previa.hasta && posicion.pose === previa.hacia) {
    return { ...posicion, transicion: previa }
  }
  if (anterior.pose === posicion.pose) return posicion
  const transicion = crearTransicionPose(anterior.pose, posicion.pose, performance.now())
  return transicion ? { ...posicion, transicion } : posicion
}

// Posición quieta en su destino: dormido después de un rato si toca siesta; en el refri, la puerta se abre al llegar
// y se cierra antes de irse.
function enDestino(agenda, ahora, deber) {
  const d = agenda.destino
  const acostado = d.pose === 'acostado'
  const dormido = acostado || d.pose === 'duerme' || (agenda.dormir != null && ahora >= agenda.dormir)
  const transcurrido = ahora - agenda.inicio
  return {
    x: d.x, y: d.y, zona: d.zona, pose: acostado ? 'acostado' : dormido ? 'duerme' : d.pose ?? 'pie', mira: d.mira, asiento: d.asiento,
    acceso: d.acceso,
    dormido, uso: d.uso, usoDesde: d.uso ? agenda.inicio : undefined, juego: d.juego, lado: d.lado,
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
      const clave = puntos[indice].clave ?? `${zona}:${indice}`
      const quien = ocupados.get(clave)
      if (quien && quien !== propio) return
      const distancia = Math.hypot(punto.x - x, punto.y - y)
      if (!mejor || distancia < mejor.distancia) mejor = { distancia, destino: { zona, clave, ...punto } }
    })
  }
  return mejor
}

const rejillaDe = (rejillas, actor) => (actor.tipo === 'persona' && actor.diaLibre ? rejillas.fiesta : rejillas.normal)
// Fuera del patio se usa la rejilla que lo bloquea; si el origen o el destino están dentro, se permite entrar.
const rejillaPara = (rejillas, desde, meta, fiesta) =>
  (enPatio(desde) || enPatio(meta) ? (fiesta ? rejillas.fiesta : rejillas.normal) : rejillas.sinPatio)

// ¿Puede dejar lo que hace para ir a jugar? Personas sin reunión, petición ni orden mía, fuera de la fiesta, que no
// estén usando algo ni trabajando en línea.
function libreParaJugar(actor, agenda) {
  if (actor.tipo !== 'persona' || actor.diaLibre || !agenda || agenda.deber || agenda.orden) return false
  const d = agenda.destino
  if (d?.juego || d?.uso) return false
  if (agenda.fase === 'trabajo') return perfil(actor) === 'ausente'
  return agenda.fase === 'estancia' || agenda.fase === 'ida' || agenda.fase === 'vuelta'
}

function rivalCercano(m, actor, punto) {
  let mejor = null
  for (const otro of m.vigentes) {
    if (otro.id === actor.id || !libreParaJugar(otro, m.agendas[otro.id])) continue
    const p = m.posiciones[otro.id] ?? otro
    const distancia = Math.hypot(p.x - punto.x, p.y - punto.y)
    if (!mejor || distancia < mejor.distancia) mejor = { distancia, otro }
  }
  return mejor?.otro ?? null
}

// Arma un partido en «juego» (futbolito o ping-pong): el actor va a un lado libre y al otro llega el rival libre más
// cercano, o se une al que ya jugaba solo. Sin rival juega solo un rato, salvo que «exigeRival» (cuando lo deciden
// por su cuenta). Devuelve la nueva agenda del actor, o null si no se puede.
function armarPartida(m, actor, juego, ahora, { exigeRival = false, orden = false } = {}) {
  limpiarOcupados(m.ocupados, m.agendas, m.vigentes)
  const { lados, pose, estado } = JUEGOS[juego]
  const clave = (i) => `juego:${juego}:${i}`
  const dueno = (i) => {
    const quien = m.ocupados.get(clave(i))
    return quien && quien !== actor.id ? quien : null
  }
  if (dueno(0) && dueno(1)) return null
  const yo = dueno(0) ? 1 : 0
  const otro = 1 - yo
  const yaEsta = dueno(otro)
  const rival = yaEsta ? null : rivalCercano(m, actor, lados[otro])
  if (exigeRival && !yaEsta && !rival) return null
  let partida = yaEsta ? m.partidas.get(juego) : null
  if (!partida) {
    partida = { jugadores: [null, null], empieza: Infinity, fin: Infinity }
    if (yaEsta) partida.jugadores[otro] = yaEsta
    m.partidas.set(juego, partida)
  }
  const enviar = (quien, i) => {
    liberar(m.ocupados, m.agendas[quien.id], quien.id, m.partidas)
    m.ocupados.set(clave(i), quien.id)
    partida.jugadores[i] = quien.id
    const meta = { zona: 'juegos', clave: clave(i), ...lados[i], pose, estado, juego, lado: i }
    const viaje = caminar(rejillaDe(m.rejillas, quien), quien, m.posiciones[quien.id] ?? quien, meta, ahora)
    m.agendas[quien.id] = { ...sello(quien), fase: 'ida', ...viaje, ...(quien.id === actor.id && orden ? { orden } : {}) }
    return viaje.hasta
  }
  const semilla = `${actor.id}:${juego}:${Math.round(ahora / 1000)}`
  const llegoYo = enviar(actor, yo)
  let llegaRival = null
  if (yaEsta) {
    const suya = m.agendas[yaEsta]
    llegaRival = suya?.fase === 'ida' ? suya.hasta : ahora
  } else if (rival) {
    llegaRival = enviar(rival, otro)
  }
  if (llegaRival != null) {
    partida.empieza = Math.max(llegoYo, llegaRival)
    partida.fin = partida.empieza + entre(PARTIDA_MS, azar(semilla, 3))
    const suya = yaEsta && m.agendas[yaEsta]
    if (suya?.fase === 'estancia') suya.hasta = partida.fin
  } else {
    partida.empieza = llegoYo
    partida.fin = llegoYo + entre(SOLO_MS, azar(semilla, 5))
  }
  return m.agendas[actor.id]
}

// Lo que necesitan armarPartida y compañía, leído de las referencias del motor en ese momento.
const contextoDe = (r) => ({
  vigentes: r.vigentes.current, agendas: r.agendas.current, posiciones: r.posiciones.current,
  ocupados: r.ocupados.current, rejillas: r.rejillas.current, partidas: r.partidas.current,
})

// Junto a la mascota para acariciarla: frente a ella, del lado de donde viene el monito (o el más cercano que esté
// libre), a una distancia en la que no se encima.
const SEPARA_MASCOTA = 2.6
function junto(rejilla, mascota, desde) {
  const base = Math.atan2(desde.x - mascota.x, desde.y - mascota.y)
  for (const giro of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, Math.PI]) {
    const a = base + giro
    const punto = { x: mascota.x + Math.sin(a) * SEPARA_MASCOTA, y: mascota.y + Math.cos(a) * SEPARA_MASCOTA }
    if (!rejilla || estaLibre(rejilla, punto.x, punto.y)) return punto
  }
  return { x: mascota.x + Math.sin(base) * SEPARA_MASCOTA, y: mascota.y + Math.cos(base) * SEPARA_MASCOTA }
}

// Un solo reloj para todos los agentes; no hay intervalos por persona y no se consulta el backend.
// Los datos de cada actor (en línea, día libre, reuniones, peticiones) pueden cambiar en cada consulta sin reiniciar
// las rutas: cada agente reacciona desde donde está (camina a la fiesta o de regreso, sin saltos). Solo se reinicia
// todo si cambia quiénes están en la oficina.
// Cada posición trae la postura (pose), hacia dónde mira, la altura del asiento y, si hay, el globo que muestra.
// Las posiciones viven en un objeto mutable que la escena lee en cada cuadro (sin redibujar React 20 veces por
// segundo); el resumen (estado, globo y si duerme) sí es estado de React, y solo cambia cuando cambia algo visible.
//
// La escena compartida tiene un director: uno de los navegadores abiertos simula a todos los monitos y publica
// una instantánea completa; los demás dibujan esa instantánea. Mi propio monito nunca se pisa con la instantánea
// del servidor y su posición publicada viaja al director, que la mezcla con la de los agentes sin conexión.
const ESCENA_FRESCA_MS = 20 * 1000  // instantánea completa para los agentes sin conexión
const FILA_FRESCA_MS = 6 * 1000  // posición de un dueño en línea; se publica cada 0.4 s
const ESCENA_INICIAL_MAX_MS = 24 * 60 * 60 * 1000  // al recargar, conservar la última escena durante un día

// La última escena sirve para sembrar la simulación al abrir o recargar. Primero se toma la instantánea completa
// (incluye desconectados y mascotas); las filas de quienes están en línea la corrigen con su posición más reciente.
function semillaDeEscena(escena, miUsuario = null) {
  const semilla = new Map()
  if (!escena) return semilla
  const referencia = Date.parse(escena.ahora)
  const ahora = Number.isFinite(referencia) ? referencia : Date.now()
  const central = escena.compartida
  const latido = Date.parse(central?.latido)
  if (Array.isArray(central?.actores) && Number.isFinite(latido) && ahora - latido <= ESCENA_INICIAL_MAX_MS) {
    for (const actor of central.actores) {
      if (actor?.actor) semilla.set(actor.actor, actor)
    }
  }
  for (const fila of escena.actores ?? []) {
    if (!fila?.usuario) continue
    const id = `persona-${fila.usuario}`
    const actualizado = Date.parse(fila.actualizado)
    if (!Number.isFinite(actualizado) || ahora - actualizado > ESCENA_INICIAL_MAX_MS) continue
    const esMia = miUsuario != null && Number(fila.usuario) === Number(miUsuario)
    const reciente = ahora - actualizado <= FILA_FRESCA_MS
    if (esMia || reciente || !semilla.has(id)) semilla.set(id, { ...fila, actor: id })
  }
  return semilla
}

function posicionSembrada(actor, guardada) {
  const enPlano = (valor, anterior) => {
    if (!Number.isFinite(valor)) return anterior
    return Math.max(0, Math.min(LADO_REJILLA, valor))
  }
  return {
    x: enPlano(guardada.x, actor.x),
    y: enPlano(guardada.y, actor.y),
    zona: guardada.zona || null,
    pose: guardada.pose === 'camina' ? 'pie' : guardada.pose || (actor.tipo === 'mascota' ? 'pie' : 'sentado'),
    mira: guardada.mira ?? null,
    asiento: guardada.asiento ?? null,
    estado: guardada.estado || (actor.tipo === 'mascota' ? 'Descansando' : 'En su escritorio'),
    globo: guardada.globo || undefined,
    modo: guardada.modo || 'automatico',
    lleva: guardada.lleva ?? null,
    celular: Boolean(guardada.celular),
    dormido: Boolean(guardada.dormido),
  }
}
const SUAVIZADO_ESCENA = 0.16  // segundos: qué tan rápido un monito remoto alcanza su última posición

function fusionarEscena(local, remota) {
  const numero = (valor, anterior) => (Number.isFinite(valor) ? valor : anterior)
  return {
    ...local,
    x: numero(remota.x, local.x),
    y: numero(remota.y, local.y),
    pose: remota.pose || local.pose,
    estado: remota.estado || local.estado,
    globo: remota.globo || undefined,
    modo: remota.modo || local.modo,
    // Al caminar, una mirada remota nula no debe heredar la del objeto anterior; el Actor calculará el rumbo
    // con el movimiento. Parado, sí se conserva la última mirada.
    mira: remota.pose === 'camina' && remota.mira == null ? null : (remota.mira ?? local.mira),
    asiento: remota.asiento ?? local.asiento,
    zona: remota.zona || local.zona,
    lleva: remota.lleva ?? null,
    celular: Boolean(remota.celular),
    dormido: Boolean(remota.dormido),
  }
}

function interpolarAngulo(desde, hasta, avance) {
  if (!Number.isFinite(desde) || !Number.isFinite(hasta)) return hasta ?? desde
  const vuelta = Math.PI * 2
  const diferencia = ((hasta - desde + Math.PI) % vuelta + vuelta) % vuelta - Math.PI
  return desde + diferencia * avance
}

// Las posiciones centrales llegan varias veces por segundo; en vez de saltar en cada llegada, el monito
// remoto se acerca a la última posición con una constante corta. Así camina fluido y sigue siendo el mismo
// dato para todos. El paso por cuadro tiene tope: ni un cambio de fuente ni un salto >18 entran directo.
function posicionRemotaSuave(suaves, actorId, local, remota, avance, maxPaso) {
  const destino = fusionarEscena(local, remota)
  const previo = suaves.get(actorId)
  // Si ya hay una posición previa, nunca se salta directo: un cambio de fuente (fila, snapshot, director)
  // se suaviza igual que un paso de red, con un tope de paso por cuadro. Solo la primera aparición entra directa.
  const base = !previo
    ? { x: destino.x, y: destino.y, mira: destino.mira, asiento: destino.asiento }
    : {
        ...acercarLimitado(previo, destino, { factor: avance, maxPaso }),
        // Si el remoto está caminando sin mirada, no se arrastra la última mirada del objeto/ asiento.
        mira: destino.mira == null ? null : interpolarAngulo(previo.mira, destino.mira, avance),
        asiento: Number.isFinite(destino.asiento) && Number.isFinite(previo.asiento)
          ? previo.asiento + (destino.asiento - previo.asiento) * avance
          : destino.asiento,
      }
  suaves.set(actorId, base)
  return { ...destino, ...base, remoto: true }
}

// Lo que viaja al servidor; los topes coinciden con los campos de EscenaAgente.
function posicionPublica(posicion) {
  const enPlano = (valor) => (Number.isFinite(valor) ? Math.min(120, Math.max(0, valor)) : 0)
  return {
    x: enPlano(posicion.x), y: enPlano(posicion.y), pose: (posicion.pose || 'pie').slice(0, 20),
    estado: (posicion.estado || '').slice(0, 80),
    globo: posicion.globo ? String(posicion.globo).slice(0, 180) : null,
    modo: (posicion.modo || 'automatico').slice(0, 15),
    mira: posicion.mira ?? null, asiento: posicion.asiento ?? null, zona: (posicion.zona || '').slice(0, 20),
    lleva: posicion.lleva ? String(posicion.lleva).slice(0, 20) : null,
    celular: Boolean(posicion.celular), dormido: Boolean(posicion.dormido),
  }
}

export function useMovimiento(actores, desfaseReloj = 0, escenaRemota = null, publicar = null, miUsuario = null,
  compartida = null, publicarCompartida = null, esDirector = false, esEspectador = false, escenaInicial = null,
  soloLectura = false) {
  const posiciones = useRef({})
  const desvios = useRef({})
  const [resumen, setResumen] = useState({})
  const agendas = useRef({})
  const ocupados = useRef(new Map())
  const rejillas = useRef(null)
  const escena = useRef(escenaRemota)
  const publicarRef = useRef(publicar)
  const miUsuarioRef = useRef(miUsuario)
  const compartidaRef = useRef(compartida)
  const publicarCompartidaRef = useRef(publicarCompartida)
  const esDirectorRef = useRef(esDirector)
  const esEspectadorRef = useRef(esEspectador)
  const ultimaPublicacion = useRef(0)
  const ultimaCompartida = useRef(0)
  const suavesRemotos = useRef(new Map())
  // Lo que cada quien lleva en la mano (id → { que, hasta }) y los partidos en curso (juego → partida).
  const llevan = useRef(new Map())
  const partidas = useRef(new Map())
  const camas = useRef(new Map())
  // Charlas activas (id → { miembros, turnos… }) y la última vez que cada quien terminó una, para su enfriamiento.
  const charlas = useRef(new Map())
  const ultimaCharla = useRef(new Map())
  const vigentes = useRef(actores)
  const reloj = useRef(desfaseReloj)
  const inicialRef = useRef(escenaInicial)
  // Reloj de simulación (solo avanza con la pestaña visible) y control de las tres fuentes de posición.
  const simReloj = useRef({ sim: 0, ultimoCrudo: null })
  const iniciado = useRef(false)
  const fuentes = useRef(new Map())
  const ultimasFilas = useRef(new Map())
  const ultimaFilaSello = useRef(new Map())
  const ultimoCentralLatido = useRef(NaN)
  const ultimoCentralVisto = useRef(-Infinity)
  const ultimoCentral = useRef(null)
  // Publicaciones serializadas: una petición en vuelo por vez y la última posición pendiente, para que una
  // respuesta vieja no reemplace una nueva.
  const publicando = useRef({ propia: false, compartida: false })
  const pendientePublicacion = useRef({ propia: null, compartida: null })
  const firmaActores = useRef('')
  const semillaTardia = useRef(false)
  const clave = actores.map((actor) => `${actor.id}:${actor.tipo}:${actor.x}:${actor.y}:${actor.camaSlot ?? ''}`).join('|')
  const refs = useMemo(() => ({ vigentes, agendas, posiciones, ocupados, rejillas, partidas }), [])

  // Al perder una fuente remota (fila o instantánea), la simulación local puede haber avanzado por su cuenta.
  // En vez de dejar al cuerpo cruzar la oficina, se congela la agenda en el último punto visible y se espera un
  // instante antes de elegir un destino nuevo. No reinicia la simulación ni mueve a nadie más.
  const reanclar = (actor, visible, ahora) => {
    const agenda = agendas.current[actor.id]
    if (!agenda || !visible) return
    liberar(ocupados.current, agenda, actor.id, partidas.current)
    const pose = visible.pose === 'camina' ? 'pie' : visible.pose || 'pie'
    const destino = {
      x: visible.x, y: visible.y, zona: visible.zona ?? null, pose, mira: visible.mira ?? null,
      asiento: visible.asiento ?? null, estado: visible.estado || 'Descansando', clave: null,
    }
    agendas.current[actor.id] = {
      ...sello(actor), fase: 'estancia', inicio: ahora,
      hasta: ahora + 900 + azar(`${actor.id}:reancla:${Math.round(ahora / 1000)}`, 131) * 1200,
      destino,
    }
    const sinRemoto = { ...visible }
    delete sinRemoto.remoto
    posiciones.current[actor.id] = { ...sinRemoto, pose }
    delete desvios.current[actor.id]
  }

  useEffect(() => {
    vigentes.current = actores
    reloj.current = desfaseReloj
  }, [actores, desfaseReloj])

  useEffect(() => {
    escena.current = escenaRemota
    // La semilla es la primera escena que llegó; no se pisa con respuestas posteriores.
    if (escenaInicial) inicialRef.current = escenaInicial
    publicarRef.current = publicar
    miUsuarioRef.current = miUsuario
    compartidaRef.current = compartida
    publicarCompartidaRef.current = publicarCompartida
    esDirectorRef.current = esDirector
    esEspectadorRef.current = esEspectador
  }, [escenaRemota, escenaInicial, publicar, miUsuario, compartida, publicarCompartida, esDirector, esEspectador])

  useEffect(() => {
    // Modo servidor: el cliente no simula; solo refleja la instantánea autoritativa y manda órdenes por API.
    if (soloLectura) {
      const reflejar = () => {
        const remota = compartidaRef.current
        if (!remota?.actores?.length) return
        const nuevo = {}
        for (const fila of remota.actores) {
          if (!fila?.actor) continue
          const anterior = posiciones.current[fila.actor]
          const pose = fila.pose || 'pie'
          const posicion = {
            x: fila.x, y: fila.y, pose, estado: fila.estado || '',
            globo: fila.globo || undefined, modo: fila.modo || 'automatico', mira: fila.mira ?? null,
            asiento: fila.asiento ?? null, zona: fila.zona || null, lleva: fila.lleva ?? null,
            celular: Boolean(fila.celular), dormido: Boolean(fila.dormido), remoto: true,
          }
          if (anterior?.pose !== pose) {
            const transicion = crearTransicionPose(anterior?.pose ?? pose, pose, performance.now())
            if (transicion) posicion.transicion = transicion
          } else if (anterior?.transicion) {
            posicion.transicion = anterior.transicion
          }
          posiciones.current[fila.actor] = posicion
          nuevo[fila.actor] = {
            estado: posicion.estado, globo: posicion.globo, dormido: posicion.dormido,
            lleva: posicion.lleva, modo: posicion.modo,
          }
        }
        setResumen((previo) => {
          for (const id of Object.keys(nuevo)) {
            const a = previo[id]
            const b = nuevo[id]
            if (!a || a.estado !== b.estado || a.globo !== b.globo || a.dormido !== b.dormido
              || a.lleva !== b.lleva || a.modo !== b.modo) return nuevo
          }
          return Object.keys(previo).length === Object.keys(nuevo).length ? previo : nuevo
        })
      }
      reflejar()
      const intervalo = setInterval(reflejar, 80)
      return () => clearInterval(intervalo)
    }

    const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    const arranque = performance.now()
    simReloj.current = { sim: arranque, ultimoCrudo: null }
    // Si la oficina abrió sin escena (el respaldo de 2 s), la semilla que llegue después se aplica caminando,
    // nunca colocando al actor de golpe en otro lado.
    semillaTardia.current = Boolean(inicialRef.current)
    const personas = vigentes.current.filter((a) => a.tipo === 'persona')
    rejillas.current = {
      normal: crearRejilla(personas),
      fiesta: crearRejilla(personas, OBSTACULOS_FIESTA),
      // Bloquea el interior del patio: los trayectos entre zonas externas lo rodean por el pasillo.
      sinPatio: crearRejilla(personas, OBSTACULO_PATIO),
    }
    ocupados.current = new Map()
    llevan.current = new Map()
    partidas.current = new Map()
    const listaCamas = camasParaSlots(personas.map((actor) => actor.camaSlot))
    const camaPorSlot = new Map(listaCamas.map((cama) => [cama.slot, cama]))
    camas.current = new Map(personas.map((actor) => [actor.id, {
      ...(camaPorSlot.get(actor.camaSlot) ?? listaCamas[0]), zona: 'dormitorio',
    }]))
    charlas.current = new Map()
    ultimaCharla.current = new Map()
    agendas.current = {}
    posiciones.current = {}
    desvios.current = {}
    ultimaPublicacion.current = 0
    ultimaCompartida.current = 0
    suavesRemotos.current = new Map()
    fuentes.current = new Map()
    ultimasFilas.current = new Map()
    ultimaFilaSello.current = new Map()
    ultimoCentralLatido.current = NaN
    ultimoCentralVisto.current = -Infinity
    ultimoCentral.current = null
    publicando.current = { propia: false, compartida: false }
    pendientePublicacion.current = { propia: null, compartida: null }
    // Al recargar, la simulación no empieza en el escritorio: retoma la última posición guardada. El breve
    // descanso inicial evita que el primer cuadro vuelva a elegir un destino antes de que la escena esté sembrada.
    const semilla = semillaDeEscena(inicialRef.current, miUsuarioRef.current)
    for (const actor of vigentes.current) {
      const { agenda, posicion } = sembrarActor(actor, semilla.get(actor.id), arranque, ocupados.current, camas.current)
      agendas.current[actor.id] = agenda
      posiciones.current[actor.id] = posicion
      // La primera fila o instantánea remota también parte del punto visible: nunca entra directa si la escena
      // llegó después que la simulación local.
      suavesRemotos.current.set(actor.id, {
        x: posicion.x, y: posicion.y, mira: posicion.mira, asiento: posicion.asiento,
      })
    }
    firmaActores.current = vigentes.current
      .map((actor) => `${actor.id}:${actor.tipo}:${actor.x}:${actor.y}:${actor.camaSlot ?? ''}`).join('|')
    iniciado.current = true
    const resumir = () => {
      let cambio = false
      const nuevo = {}
      for (const actor of vigentes.current) {
        const p = posiciones.current[actor.id]
        nuevo[actor.id] = { estado: p?.estado, globo: p?.globo, dormido: Boolean(p?.dormido), lleva: p?.lleva ?? null, modo: p?.modo ?? 'automatico' }
      }
      setResumen((previo) => {
        for (const id of Object.keys(nuevo)) {
          const a = previo[id]
          const b = nuevo[id]
          if (a?.estado !== b.estado || a?.globo !== b.globo || a?.dormido !== b.dormido || a?.lleva !== b.lleva || a?.modo !== b.modo) {
            cambio = true
          }
        }
        return cambio || Object.keys(previo).length !== Object.keys(nuevo).length ? nuevo : previo
      })
    }
    resumir()
    if (reducir) return undefined

    let cuadro = 0
    let ultimo = 0
    const mover = (crudo) => {
      cuadro = requestAnimationFrame(mover)
      if (document.hidden || crudo - ultimo < PAUSA_MS) return
      ultimo = crudo
      // El reloj de la simulación solo avanza con la pestaña visible y como máximo DELTA_MAXIMO_S por cuadro:
      // volver de una pestaña oculta no salta al final de la ruta ni al siguiente destino.
      const delta = avanzarRelojVisible(simReloj.current, crudo)
      const ahora = simReloj.current.sim
      const avanceRemoto = 1 - Math.exp(-delta / SUAVIZADO_ESCENA)
      const horaServidor = Date.now() + reloj.current
      const lugares = ocupados.current
      limpiarOcupados(lugares, agendas.current, vigentes.current)
      const m = contextoDe(refs)
      // Posiciones seguras del cuadro anterior: si dos caminos se cruzan y no hay hueco, uno se detiene aquí.
      // Se guarda también la postura para poder marcar las transiciones de sentarse/levantarse y acostarse/despertar.
      const anteriores = {}
      for (const actor of vigentes.current) {
        const p = posiciones.current[actor.id]
        if (p) anteriores[actor.id] = { x: p.x, y: p.y, pose: p.pose, asiento: p.asiento, transicion: p.transicion }
      }

      // Fuentes de posición del cuadro. Se resuelven antes de mover para que los actores que se dibujan desde
      // una fila o desde la instantánea del director no participen en las reservas de los caminantes locales.
      const soyDirector = Boolean(esDirectorRef.current)
      const ahoraEscena = Date.parse(escena.current?.ahora)
      const referencia = Number.isFinite(ahoraEscena) ? ahoraEscena : Date.now()
      const mapaEscena = filasFrescas(escena.current?.actores, referencia, { ultimos: ultimaFilaSello.current })
      for (const [usuario, fila] of mapaEscena) ultimasFilas.current.set(usuario, { fila, visto: ahora })
      const central = compartidaRef.current
      const latido = Date.parse(central?.latido)
      if (Number.isFinite(latido) && referencia - latido < ESCENA_FRESCA_MS) {
        if (snapshotMasNuevo(central, ultimoCentralLatido.current)) {
          ultimoCentralLatido.current = latido
          ultimoCentral.current = { latido, actores: central?.actores ?? [] }
        }
        ultimaCentralVisto.current = ahora
      }
      const centralVigente = !soyDirector && ultimoCentral.current
        && ahora - ultimaCentralVisto.current <= RETENCION_FUENTE_MS
      const mapaCentral = new Map()
      if (centralVigente) {
        for (const fila of ultimoCentral.current.actores ?? []) {
          if (fila?.actor) mapaCentral.set(fila.actor, fila)
        }
      }
      // La fila de un integrante en línea manda; si una respuesta se pierde un instante se conserva la última
      // fila válida durante RETENCION_FUENTE_MS en vez de devolverlo de golpe a la simulación local.
      const filaDe = (actor) => {
        if (actor.tipo !== 'persona' || !actor.usuario || !actor.enLinea) return null
        const fila = mapaEscena.get(actor.usuario)
        if (fila) return fila
        const guardada = ultimasFilas.current.get(actor.usuario)
        return guardada && ahora - guardada.visto <= RETENCION_FUENTE_MS ? guardada.fila : null
      }
      const esMiActor = (actor) => !esEspectadorRef.current && actor.tipo === 'persona' && actor.usuario && miUsuarioRef.current
        && actor.usuario === miUsuarioRef.current
      const fuentesCuadro = new Map()
      for (const actor of vigentes.current) {
        const esMia = esMiActor(actor)
        const fila = esMia ? null : filaDe(actor)
        const centralFila = !esMia && centralVigente ? (mapaCentral.get(actor.id) ?? null) : null
        fuentesCuadro.set(actor.id, elegirFuente({ esMia, fila, central: centralFila, soyDirector }))
      }
      const hayTurno = (actor) => caminantesDe(agendas.current, actor.id) < MAX_CAMINANTES
      // Espera corta y distinta por persona antes de volver a intentar salir; así no se forma una fila sincronizada.
      const esperarTurno = (actor, agenda) => ({
        ...agenda,
        hasta: ahora + 1200 + azar(`${actor.id}:turno:${Math.round(ahora / 1500)}`, 71) * 2600,
      })
      // El desvío lateral se va cerrando cuando ya no hace falta, para volver a la ruta sin saltos.
      for (const id of Object.keys(desvios.current)) {
        const d = desvios.current[id]
        d.x *= 0.86
        d.y *= 0.86
        if (Math.hypot(d.x, d.y) < 0.02) delete desvios.current[id]
      }
      for (const actor of vigentes.current) {
        const persona = actor.tipo === 'persona'
        let agenda = agendas.current[actor.id] ?? inicial(actor, ahora)
        let posicion = posiciones.current[actor.id] ?? enCasa(actor)
        const semilla = `${actor.id}:${Math.round(ahora / 1000)}`
        const ir = (meta, extra) => ({ ...sello(actor), fase: 'ida',
          ...caminar(rejillaPara(rejillas.current, posicion, meta, fiesta), actor, posicion, meta, ahora), ...extra })
        const regresar = () => ({ ...sello(actor), fase: 'vuelta',
          ...caminar(rejillaPara(rejillas.current, posicion, casaDe(actor), fiesta), actor, posicion, casaDe(actor), ahora) })
        const elegir = () => {
          const meta = destino(actor, semilla, lugares, agenda.destino?.actividad, posiciones.current)
          if (meta.jugar && persona && !actor.diaLibre) {
            // En la sala de juegos, si hay mesa libre y alguien libre para jugar, arman un partido
            const ordenJuegos = ['futbolito', 'pingpong', 'hockey', 'billar']
            const juegos = azar(semilla, 57) < 0.5 ? ordenJuegos : [...ordenJuegos].reverse()
            for (const juego of juegos) {
              const partido = armarPartida(m, actor, juego, ahora, { exigeRival: true })
              if (partido) return partido
            }
          }
          if (meta.clave) lugares.set(meta.clave, actor.id)
          return ir(meta)
        }

        // Una reunión o petición interrumpe lo que esté haciendo; al terminar, regresa a su escritorio (o a la fiesta).
        // Si una obligación no tiene ruta, se deja de reintentar unos segundos para no quedar atrapado en un bucle:
        // el actor espera en el último punto seguro y después lo intenta otra vez.
        const deberReal = persona ? obligacion(actor, horaServidor, lugares, posicion, camas.current) : null
        const bloqueoDeber = Boolean(deberReal && agenda.bloqueoDeber === deberReal.clave
          && ahora < (agenda.bloqueoHasta ?? 0))
        const deber = bloqueoDeber ? null : deberReal
        const fiesta = persona && Boolean(actor.diaLibre)
        if ((deber?.clave ?? null) !== (agenda.deber ?? null)) {
          liberar(lugares, agenda, actor.id, partidas.current)
          if (deber) {
            agenda = ir(deber.destino, { deber: deber.clave })
            if (deber.destino.clave) lugares.set(deber.destino.clave, actor.id)
          } else {
            // Si se acaba de declarar inalcanzable una obligación, se conserva el bloqueo temporal aunque el
            // actor vuelva a pasear; así no reintenta la misma ruta en cada cuadro.
            const bloqueo = bloqueoDeber
              ? { bloqueoDeber: agenda.bloqueoDeber, bloqueoHasta: agenda.bloqueoHasta }
              : null
            agenda = fiesta ? elegir() : regresar()
            if (bloqueo) agenda = { ...agenda, ...bloqueo }
          }
        } else if (persona && !agenda.deber && agenda.fiesta !== fiesta) {
          // Empieza o termina el día libre: caminan a la fiesta o de regreso a su escritorio desde donde estén.
          // Si ya hay cinco en el pasillo, esperan su turno sin soltar el lugar que tenían.
          if (!hayTurno(actor)) {
            agenda = esperarTurno(actor, agenda)
          } else {
            liberar(lugares, agenda, actor.id, partidas.current)
            agenda = fiesta ? elegir() : regresar()
          }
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
            if (!agenda.escalonada && salidaEnColision(actor.id, agendas.current, ahora)) {
              agenda = { ...agenda, hasta: ahora + 2000 + azar(`${actor.id}:salida`, 123) * 6000, escalonada: true }
            } else if (!hayTurno(actor)) {
              agenda = esperarTurno(actor, agenda)
            } else agenda = elegir()
          } else if (agenda.fase === 'ida') {
            const d = agenda.destino
            if (agenda.completa === false) {
              // La ruta no llegó al destino. No se coloca al actor al otro lado del obstáculo ni se le sienta en
              // un asiento inalcanzable: se queda en el último punto seguro y reintenta más tarde.
              const ultimo = agenda.ruta?.[agenda.ruta.length - 1] ?? { x: posicion.x, y: posicion.y }
              const seguro = {
                x: ultimo.x, y: ultimo.y, zona: d.zona ?? null, pose: 'pie', mira: d.mira,
                estado: 'Sin ruta', clave: null,
              }
              agenda = {
                ...sello(actor), fase: 'estancia', inicio: ahora,
                hasta: ahora + 2500 + azar(`${actor.id}:sinruta`, 137) * 2500, destino: seguro,
                bloqueoDeber: agenda.deber ?? null, bloqueoHasta: ahora + 6000,
              }
            } else if (d.escritorio) {
              agenda = { ...inicial(actor, ahora), orden: true }
              agenda.hasta = Math.max(agenda.hasta, ahora + 60000)
            } else {
              let espera
              let dormir
              if (agenda.deber) espera = Infinity
              else if (d.uso) espera = entre(USO_MS, azar(semilla, 11))
              else if (d.juego) espera = Math.max(3000, (partidas.current.get(d.juego)?.fin ?? ahora + SOLO_MS[0]) - ahora)
              else if (agenda.orden) espera = ORDEN_MS
              else if (fiesta) espera = entre(d.actividad === 'baila' ? BAILE_MS : FIESTA_MS, azar(semilla, 13))
              else if (d.siesta && perfil(actor) !== 'activo' && perfil(actor) !== 'ocupado'
                       && azar(semilla, 41) < SIESTA.probabilidad) {
                espera = entre(SIESTA.estancia, azar(semilla, 43))
                dormir = ahora + entre(SIESTA.espera, azar(semilla, 47))
              } else espera = duracion(actor, 'estancia', semilla)
              // Un desfase chico por persona/actividad hace que dos que llegaron juntos no se vayan juntos.
              if (Number.isFinite(espera) && !agenda.deber && !d.juego && !fiesta) {
                espera += desfaseActividad(actor, d.clave ?? d.zona ?? 'sitio')
              }
              // Si venía mirando el celular, al llegar revisa sus pendientes 2–5 s antes de su actividad.
              const revision = persona && agenda.celular && !agenda.deber && !fiesta && !d.uso && !d.juego
                ? ahora + entre(DURACION_REVISION, azar(semilla, 87))
                : null
              agenda = { ...agenda, fase: 'estancia', inicio: ahora, hasta: ahora + espera, dormir, revision }
            }
          } else if (agenda.fase === 'estancia') {
            if (!agenda.escalonada && salidaEnColision(actor.id, agendas.current, ahora)) {
              // Varios terminaron a la vez: este espera 2–8 s antes de cambiar de destino.
              agenda = { ...agenda, hasta: ahora + 2000 + azar(`${actor.id}:salida`, 123) * 6000, escalonada: true }
            } else if (!hayTurno(actor)) {
              agenda = esperarTurno(actor, agenda)
            } else {
              liberar(lugares, agenda, actor.id, partidas.current)
              const d = agenda.destino
              // De la máquina sale con la lata o las papitas en la mano
              if (d.lleva && !agenda.deber) {
                llevan.current.set(actor.id, { que: d.lleva, hasta: ahora + entre(LLEVA_MS, azar(semilla, 59)) })
              }
              const luego = !agenda.deber && persona && !fiesta && d.luego && lugarEn(d.luego, semilla, lugares)
              if (luego) {
                // Del refri a comer algo y de la cafetera a tomarse el café, sentados; de las máquinas, a comer de pie
                lugares.set(luego.clave, actor.id)
                agenda = ir({ ...luego, pose: POSE_LLEVA[d.lleva] ?? (d.uso === 'refri' ? 'come' : 'cafe') })
              } else if (persona && fiesta) {
                agenda = elegir()
              } else if (persona && perfil(actor) === 'ausente' && azar(semilla, 45) < SIGUE_PASEANDO) {
                agenda = elegir()
              } else {
                agenda = regresar()
              }
            }
          } else if (agenda.fase === 'vuelta') {
            if (agenda.completa === false) {
              const ultimo = agenda.ruta?.[agenda.ruta.length - 1] ?? { x: posicion.x, y: posicion.y }
              const seguro = { x: ultimo.x, y: ultimo.y, zona: null, pose: 'pie', mira: MIRA.frente,
                estado: 'Sin ruta', clave: null }
              agenda = { ...sello(actor), fase: 'estancia', inicio: ahora,
                hasta: ahora + 2000 + azar(`${actor.id}:sinruta:${Math.round(ahora / 1000)}`, 139) * 2000,
                destino: seguro }
            } else {
              // Al volver a su escritorio, si traía el teléfono en la mano, revisa pendientes antes de retomar.
              const volviaConCelular = Boolean(agenda.celular)
              agenda = inicial(actor, ahora)
              if (persona && volviaConCelular && !agenda.deber) {
                agenda = { ...agenda, revision: ahora + entre(DURACION_REVISION, azar(semilla, 87)) }
              }
            }
          } else {
            agenda = inicial(actor, ahora)
          }
        }
        agendas.current[actor.id] = agenda

        if (agenda.fase === 'ida' || agenda.fase === 'vuelta') {
          const avance = Math.min(1, Math.max(0, (ahora - agenda.inicio) / Math.max(1, agenda.hasta - agenda.inicio)))
          const punto = puntoEn(agenda.ruta, avance * agenda.largo)
          const celularForzado = Boolean(agenda.destino?.celularForzado)
          const rangoCelular = agenda.celular ?? (celularForzado ? [0, 1] : null)
          const conCelular = Boolean(rangoCelular)
            && (celularForzado || (!agenda.deber && !fiesta))
            && avance >= rangoCelular[0] && avance <= rangoCelular[1]
          // La orientación de caminata sale de la propia ruta. Si se usara la mirada del objeto o asiento
          // anterior, el monito podía avanzar de espaldas o de lado al empezar una interacción.
          const rumbo = rumboDeRuta(agenda.ruta, avance * agenda.largo, agenda.largo)
          posicion = { x: punto.x, y: punto.y, estado: 'Caminando', pose: 'camina', zona: agenda.destino.zona ?? null,
                       globo: agenda.deber ? deber?.globo : undefined, celular: conCelular, mira: rumbo }
        } else if (agenda.fase === 'estancia') {
          posicion = enDestino(agenda, ahora, deber)
          // En la mesa de juego, espera de pie a que llegue su rival
          const partida = agenda.destino.juego && partidas.current.get(agenda.destino.juego)
          if (partida && ahora < partida.empieza) posicion = { ...posicion, pose: 'pie', estado: 'Esperando a su rival' }
          if (agenda.revision != null && ahora < agenda.revision && !agenda.deber) {
            posicion = { ...posicion, pose: 'celular', estado: 'Revisando pendientes…', globo: pendientesDe(actor) ?? undefined }
          }
        } else {
          posicion = enCasa(actor) // «en línea» puede cambiar con cada consulta
          if (agenda.revision != null && ahora < agenda.revision && !agenda.deber) {
            posicion = { ...posicion, pose: 'celular', estado: 'Revisando pendientes…', globo: pendientesDe(actor) ?? undefined }
          }
        }
        // Lo que compró en la máquina: lo lleva en la mano un rato y, de pie, se lo va comiendo o tomando
        const lleva = llevan.current.get(actor.id)
        if (lleva && ahora >= lleva.hasta) llevan.current.delete(actor.id)
        const que = lleva && ahora < lleva.hasta ? lleva.que : null
        if (que) {
          posicion = { ...posicion, lleva: que }
          if (agenda.fase === 'estancia' && !agenda.deber && DE_PIE.has(posicion.pose)) {
            posicion.pose = POSE_LLEVA[que]
            posicion.estado = ESTADO_POSE[posicion.pose]
          }
        } else if (posicion.pose === 'snack' || (posicion.pose === 'soda' && !fiesta)) {
          // Ya se lo acabó: sigue de pie o descansando, sin fingir una charla que no existe.
          posicion = { ...posicion, pose: 'pie', estado: fiesta ? 'De fiesta' : 'Descansando' }
        }
        if (posicion.pose === 'camina') {
          const d = desvios.current[actor.id]
          if (d) posicion = { ...posicion, x: posicion.x + d.x, y: posicion.y + d.y }
        } else if (desvios.current[actor.id]) {
          delete desvios.current[actor.id]
        }
        posicion = conTransicionPose(anteriores[actor.id], posicion)
        let modo = 'automatico'
        const enReunionAhora = persona && (actor.reuniones ?? []).some((r) => ahora >= r.inicio && ahora < r.fin)
        if (persona && fiesta) modo = 'dia_libre'
        else if (enReunionAhora) modo = 'reunion'
        else if (persona && agenda.deber) {
          if (agenda.deber.startsWith('reunion')) modo = 'reunion'
          else if (agenda.deber.startsWith('evento:buscando')) modo = 'biblioteca'
          else modo = 'peticion'
          if (agenda.deber.startsWith('evento') && agenda.deber.includes('error')) modo = 'trabajo'
        }
        posicion = { ...posicion, modo }
        posiciones.current[actor.id] = posicion
      }
      separar(vigentes.current, posiciones.current,
        (actor) => (actor.tipo === 'persona' && actor.diaLibre ? rejillas.current.fiesta : rejillas.current.normal), desvios.current, anteriores)

      // Reservas de celdas y segmentos. Los caminantes se procesan en orden determinista (obligación, espera
      // acumulada, id). El que gana avanza; el que pierde se queda en su último punto seguro y acumula espera.
      // Si lo bloquea otro caminante de menor prioridad, este se aparta; si el bloqueo persiste, se replanifica
      // desde la posición visible hasta el destino original.
      const caminantes = []
      for (const actor of vigentes.current) {
        const agenda = agendas.current[actor.id]
        const desde = anteriores[actor.id]
        const hasta = posiciones.current[actor.id]
        if (!agenda || !desde || !hasta || !EN_CAMINO.has(agenda.fase)) continue
        if (fuentesCuadro.get(actor.id) !== 'local') continue
        caminantes.push({
          id: actor.id, actor, agenda, desde, hasta,
          prioridad: { id: actor.id, deber: Boolean(agenda.deber), espera: agenda.espera ?? 0, fase: agenda.fase },
        })
      }
      const circulacion = new Circulacion()
      circulacion.reiniciar(vigentes.current, anteriores)
      const congelar = (c) => {
        const previo = anteriores[c.id]
        if (!previo) return
        const actual = posiciones.current[c.id] ?? {}
        posiciones.current[c.id] = {
          ...actual, x: previo.x, y: previo.y,
          pose: previo.pose ?? actual.pose, asiento: previo.asiento ?? actual.asiento,
        }
        const deltaMs = delta * 1000
        c.agenda.inicio += deltaMs
        c.agenda.hasta += deltaMs
        c.agenda.espera = (c.agenda.espera ?? 0) + deltaMs
      }
      const apartar = new Map()
      const procesados = new Set()
      for (const c of ordenarCaminantes(caminantes)) {
        procesados.add(c.id)
        if (apartar.has(c.id)) {
          // Cedió el paso: se queda quieto y se corre un poco hacia un costado libre, sin abandonar la ruta.
          congelar(c)
          const orden = apartar.get(c.id)
          const rejilla = c.actor.tipo === 'persona' && c.actor.diaLibre
            ? rejillas.current.fiesta : rejillas.current.normal
          const cuerpos = caminantes
            .filter((otro) => otro.id !== c.id)
            .map((otro) => ({ id: otro.id, ...(posiciones.current[otro.id] ?? otro.desde) }))
          const punto = elegirApartado({
            x: c.desde.x, y: c.desde.y, direccion: orden.direccion, rejilla, cuerpos,
          })
          if (punto) {
            const d = desvios.current[c.id] ?? { x: 0, y: 0 }
            d.x += punto.x - c.desde.x
            d.y += punto.y - c.desde.y
            const tamano = Math.hypot(d.x, d.y)
            if (tamano > MAX_DESVIO) {
              d.x *= MAX_DESVIO / tamano
              d.y *= MAX_DESVIO / tamano
            }
            desvios.current[c.id] = d
            posiciones.current[c.id] = {
              ...posiciones.current[c.id], x: c.desde.x + d.x, y: c.desde.y + d.y, pose: 'camina',
            }
          }
          if (debeReplanificar({
            espera: c.agenda.espera, ahora, ultimoReplan: c.agenda.ultimoReplan,
          })) {
            replanificar(c.actor, c.agenda, c.desde, ahora, m)
          }
          continue
        }
        const resultado = circulacion.intentar({ id: c.id, desde: c.desde, hasta: c.hasta })
        if (resultado.ok) {
          circulacion.confirmar({ id: c.id, desde: c.desde, hasta: c.hasta })
          c.agenda.espera = 0
          continue
        }
        congelar(c)
        const bloqueador = resultado.bloqueadoPor
          && caminantes.find((otro) => otro.id === resultado.bloqueadoPor)
        if (bloqueador && !procesados.has(bloqueador.id) && !bloqueador.agenda.deber && !apartar.has(bloqueador.id)) {
          apartar.set(bloqueador.id, {
            por: c.id,
            direccion: { x: c.hasta.x - c.desde.x, y: c.hasta.y - c.desde.y },
          })
        }
        if (debeReplanificar({
          espera: c.agenda.espera, ahora, ultimoReplan: c.agenda.ultimoReplan,
        })) {
          replanificar(c.actor, c.agenda, c.desde, ahora, m)
        }
      }

      coordinarCharlas({
        vigentes: vigentes.current, agendas: agendas.current, posiciones: posiciones.current,
        charlas: charlas.current, ultimaCharla: ultimaCharla.current,
      }, ahora)

      // Escena compartida: el director dibuja a todos y publica una instantánea; los demás usan esa misma
      // instantánea. Mi monito siempre es local para que responda al instante; el director mezcla mi posición
      // publicada y la reparte. Las peticiones se serializan: una respuesta vieja no puede reemplazar una posición
      // nueva, y mientras hay una en vuelo solo se guarda la última pendiente.
      const enviarPropia = (datos) => {
        const enviar = publicarRef.current
        if (!enviar) return
        if (publicando.current.propia) {
          pendientePublicacion.current.propia = datos
          return
        }
        publicando.current.propia = true
        const terminar = () => {
          publicando.current.propia = false
          const pendiente = pendientePublicacion.current.propia
          pendientePublicacion.current.propia = null
          if (pendiente) enviarPropia(pendiente)
        }
        try {
          Promise.resolve(enviar(datos)).catch(() => {}).finally(terminar)
        } catch {
          terminar()
        }
      }
      const enviarCompartida = (datos) => {
        const enviar = publicarCompartidaRef.current
        if (!enviar) return
        if (publicando.current.compartida) {
          pendientePublicacion.current.compartida = datos
          return
        }
        publicando.current.compartida = true
        const terminar = () => {
          publicando.current.compartida = false
          const pendiente = pendientePublicacion.current.compartida
          pendientePublicacion.current.compartida = null
          if (pendiente) enviarCompartida(pendiente)
        }
        try {
          Promise.resolve(enviar(datos)).catch(() => {}).finally(terminar)
        } catch {
          terminar()
        }
      }
      for (const actor of vigentes.current) {
        const posicion = posiciones.current[actor.id]
        if (!posicion) continue
        const esMia = esMiActor(actor)
        const fuente = fuentesCuadro.get(actor.id) ?? 'local'
        const previa = fuentes.current.get(actor.id)
        if (previa && previa !== fuente) {
          if (fuente === 'local') {
            // Se perdió la fila o la instantánea: se conserva el último punto visible y se reancla la agenda ahí.
            reanclar(actor, posicion, ahora)
          } else {
            // Se ganó una fuente remota: el suavizado parte del punto que ya se veía, no de una posición vieja.
            suavesRemotos.current.set(actor.id, {
              x: posicion.x, y: posicion.y, mira: posicion.mira, asiento: posicion.asiento,
            })
          }
        }
        fuentes.current.set(actor.id, fuente)
        if (esMia) {
          suavesRemotos.current.delete(actor.id)
          if (publicarRef.current && ahora - ultimaPublicacion.current >= 400) {
            ultimaPublicacion.current = ahora
            enviarPropia(posicionPublica(posicion))
          }
          continue
        }
        // Quien está en línea manda con su propia fila: llega antes que la instantánea del director y baja
        // el retraso entre dispositivos. Los desconectados y las mascotas salen de la instantánea completa.
        let remota = null
        if (fuente === 'fila') remota = filaDe(actor)
        else if (fuente === 'central') remota = mapaCentral.get(actor.id) ?? null
        if (remota) {
          const maxPasoRemoto = (VELOCIDAD[actor.tipo] ?? VELOCIDAD.persona) * CORRECCION * delta
          const suave = posicionRemotaSuave(
            suavesRemotos.current, actor.id, posicion, remota, avanceRemoto, maxPasoRemoto)
          posiciones.current[actor.id] = conTransicionPose(anteriores[actor.id], suave)
          continue
        }
        suavesRemotos.current.delete(actor.id)
      }
      if (soyDirector && publicarCompartidaRef.current && ahora - ultimaCompartida.current >= 250) {
        ultimaCompartida.current = ahora
        const instantanea = []
        for (const actor of vigentes.current) {
          const posicion = posiciones.current[actor.id]
          if (posicion) instantanea.push({ actor: actor.id, ...posicionPublica(posicion) })
        }
        enviarCompartida(instantanea)
      }
      resumir()
    }
    cuadro = requestAnimationFrame(mover)
    return () => {
      cancelAnimationFrame(cuadro)
      iniciado.current = false
    }
  }, [refs, soloLectura])

  // Cambiar la lista de integrantes (4 ↔ 18) no reinicia la simulación: se reconstruyen las rejillas y las camas,
  // se conservan las agendas y posiciones de quienes siguen y solo se siembran los actores nuevos.
  useEffect(() => {
    if (!iniciado.current) return
    const firma = actores.map((actor) => `${actor.id}:${actor.tipo}:${actor.x}:${actor.y}:${actor.camaSlot ?? ''}`).join('|')
    if (firma === firmaActores.current) return
    const personas = actores.filter((actor) => actor.tipo === 'persona')
    rejillas.current = {
      normal: crearRejilla(personas),
      fiesta: crearRejilla(personas, OBSTACULOS_FIESTA),
      sinPatio: crearRejilla(personas, OBSTACULO_PATIO),
    }
    const listaCamas = camasParaSlots(personas.map((actor) => actor.camaSlot))
    const camaPorSlot = new Map(listaCamas.map((cama) => [cama.slot, cama]))
    camas.current = new Map(personas.map((actor) => [actor.id, {
      ...(camaPorSlot.get(actor.camaSlot) ?? listaCamas[0]), zona: 'dormitorio',
    }]))
    const vivos = new Set(actores.map((actor) => actor.id))
    for (const id of Object.keys(posiciones.current)) {
      if (vivos.has(id)) continue
      delete posiciones.current[id]
      delete agendas.current[id]
      delete desvios.current[id]
      fuentes.current.delete(id)
      suavesRemotos.current.delete(id)
      llevan.current.delete(id)
    }
    for (const partida of partidas.current.values()) {
      partida.jugadores = partida.jugadores.map((id) => (id && vivos.has(id) ? id : null))
    }
    limpiarOcupados(ocupados.current, agendas.current, actores)
    // Actores nuevos: se siembran una sola vez desde la escena fresca o desde su escritorio/cama.
    const semilla = semillaDeEscena(inicialRef.current, miUsuarioRef.current)
    const ahora = simReloj.current.sim || performance.now()
    for (const actor of actores) {
      if (posiciones.current[actor.id]) continue
      const { agenda, posicion } = sembrarActor(actor, semilla.get(actor.id), ahora, ocupados.current, camas.current)
      agendas.current[actor.id] = agenda
      posiciones.current[actor.id] = posicion
      suavesRemotos.current.set(actor.id, {
        x: posicion.x, y: posicion.y, mira: posicion.mira, asiento: posicion.asiento,
      })
    }
    firmaActores.current = firma
  }, [clave, actores])

  // La escena puede llegar después del respaldo de 2 s. En ese caso se aplica una sola vez, y los actores que
  // todavía están en su estado inicial caminan hacia la posición guardada en vez de aparecer en ella.
  useEffect(() => {
    if (!iniciado.current || !escenaInicial || semillaTardia.current) return
    semillaTardia.current = true
    const semilla = semillaDeEscena(escenaInicial, miUsuarioRef.current)
    const ahora = simReloj.current.sim || performance.now()
    for (const actor of vigentes.current) {
      const guardada = semilla.get(actor.id)
      const agenda = agendas.current[actor.id]
      const actual = posiciones.current[actor.id]
      if (!guardada || !agenda || !actual) continue
      if (agenda.deber || (agenda.fase !== 'trabajo' && agenda.fase !== 'descanso')) continue
      const destino = posicionSembrada(actor, guardada)
      const meta = {
        x: destino.x, y: destino.y, zona: destino.zona, pose: destino.pose, mira: destino.mira,
        asiento: destino.asiento, estado: destino.estado, clave: null,
      }
      if (Math.hypot(meta.x - actual.x, meta.y - actual.y) <= 1.2) {
        agendas.current[actor.id] = {
          ...sello(actor), fase: 'estancia', inicio: ahora, destino: meta,
          hasta: ahora + 1600 + azar(actor.id, 61) * 1400,
        }
        posiciones.current[actor.id] = destino
      } else {
        const viaje = caminar(
          rejillaPara(rejillas.current, actual, meta, actor.tipo === 'persona' && actor.diaLibre),
          actor, actual, meta, ahora)
        agendas.current[actor.id] = { ...sello(actor), fase: 'ida', ...viaje }
      }
    }
  }, [escenaInicial])

  // Manda a un agente a un mueble (clic en la escena). Devuelve un mensaje si no puede ir.
  const ordenar = useCallback((actorId, orden) => {
    const actor = vigentes.current.find((a) => a.id === actorId)
    const agenda = agendas.current[actorId]
    const posicion = posiciones.current[actorId]
    if (!actor || !agenda || !posicion || !rejillas.current) return { mensaje: 'Tu agente todavía no está listo' }
    if (agenda.deber) return { mensaje: 'Tu agente está ocupado en este momento' }
    const ahora = simReloj.current.sim || performance.now()
    const lugares = ocupados.current
    limpiarOcupados(lugares, agendas.current, vigentes.current)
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
          if (!reservaLibre(lugares, agendas.current, clave, actorId)) return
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
        // Igual que en el paseo, el clic entra por el frente del mueble. Sin esto, el A* podía resolver el
        // asiento desde atrás y el monito daba la vuelta o se sentaba de espaldas.
        meta = { ...conAcceso(elegido.destino), pose: 'sentado', estado: 'Descansando' }
        break
      }
      case 'mascota': {
        const mascota = vigentes.current.find((a) => a.id === orden.mascota)
        const lugarMascota = mascota && posiciones.current[mascota.id]
        if (!lugarMascota) return { mensaje: 'No encuentro a la mascota' }
        // Se para a un lado de la mascota (no encima), agachado y viéndola
        const lado = junto(rejilla, lugarMascota, posicion)
        meta = { ...lado, zona: null, pose: 'acaricia', mira: hacia(lado, lugarMascota),
                 estado: `Acariciando a ${mascota.nombre}` }
        // La mascota se queda quieta, viendo a quien viene a acariciarla, hasta que se va
        const viaje = caminar(rejillaPara(rejillas.current, posicion, meta, actor.diaLibre), actor, posicion, meta, ahora)
        const deMascota = agendas.current[mascota.id]
        liberar(lugares, deMascota, mascota.id)
        agendas.current[mascota.id] = {
          ...sello(mascota), fase: 'estancia', inicio: ahora, hasta: viaje.hasta + ORDEN_MS + 1000, orden: true,
          destino: { x: lugarMascota.x, y: lugarMascota.y, zona: null, pose: 'feliz', mira: hacia(lugarMascota, lado),
                     estado: 'Recibiendo cariño' },
        }
        break
      }
      case 'maquina': {
        const lugar = LUGARES_MAQUINA[orden.maquina]
        if (!lugar) return { mensaje: null }
        const clave = `uso:${lugar.uso}`
        const quien = lugares.get(clave)
        if (quien && quien !== actorId) return { mensaje: 'Alguien más está usando esa máquina' }
        meta = { zona: 'lectura', clave, ...lugar }
        break
      }
      case 'pista': {
        if (!actor.diaLibre) return { mensaje: 'La pista solo está disponible en día libre' }
        const punto = elegirBaile(orden.x, orden.y, lugares, actorId)
        if (!punto) return { mensaje: 'La pista está llena' }
        meta = { zona: 'fiesta', ...punto, pose: 'baila', estado: 'Bailando' }
        break
      }
      case 'juego': {
        if (actor.diaLibre) return { mensaje: 'Hoy es día libre: todos están en la fiesta del patio' }
        const nueva = JUEGOS[orden.juego] && armarPartida(contextoDe(refs), actor, orden.juego, ahora, { orden: true })
        if (!nueva) return { mensaje: 'Ya están jugando ahí; espera a que terminen' }
        return { ok: true }
      }
      case 'mesa': {
        // Una silla libre de esa mesa redonda (la más cercana); en DESTINOS.cafeteria van después de los bancos
        let elegido = null
        SILLAS_CAFE.forEach((silla, i) => {
          if (Math.floor(i / 4) !== orden.mesa) return
          const indice = BANCOS_BARRA.length + i
          const clave = `cafeteria:${indice}`
          const quien = lugares.get(clave)
          if (quien && quien !== actorId) return
          const distancia = Math.hypot(silla.x - posicion.x, silla.y - posicion.y)
          if (!elegido || distancia < elegido.distancia) {
            elegido = { distancia, meta: { ...DESTINOS.cafeteria[indice], zona: 'cafeteria', clave, pose: 'sentado_mesa',
                                           estado: 'En la cafetería' } }
          }
        })
        if (!elegido) return { mensaje: 'Esa mesa está llena' }
        meta = elegido.meta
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
    liberar(lugares, agenda, actor.id, partidas.current)
    if (meta.clave) lugares.set(meta.clave, actorId)
    agendas.current[actorId] = { ...sello(actor), fase: 'ida',
      ...caminar(rejillaPara(rejillas.current, posicion, meta, actor.diaLibre), actor, posicion, meta, ahora), orden: true }
    return { ok: true }
  }, [refs])

  return { posiciones, resumen, ordenar }
}
