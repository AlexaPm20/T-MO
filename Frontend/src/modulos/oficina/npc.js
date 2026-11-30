// Paseo de los NPC (recepcionista, payaso y tiburón): van de un lugar a otro de su lista, caminan por la ruta que
// rodea los muebles y se quedan un rato en cada lugar. No usan el motor de los integrantes: cada NPC lleva su
// propio horario, calculado en cada cuadro a partir del reloj de la escena.
import { useCallback, useRef } from 'react'

import { largoRuta, puntoEn, puntoLlegada, rutaHastaDestino } from './ruta'
import { corregirSaltoPaseo } from './tiempo'

const VELOCIDAD_NPC = 3.5 // unidades del plano por segundo (un poco más lento que los integrantes)

// Número pseudoaleatorio estable entre 0 y 1 a partir de un texto (el mismo texto da el mismo número).
function azar(texto) {
  let h = 2166136261
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619)
  return ((h >>> 0) % 10000) / 10000
}

// «lugares»: [{ x, y, pose, mira, estancia: [minMs, maxMs] }]. El primero es su lugar de siempre.
// «rejilla»: la de crearRejilla(), para rodear muebles. «nombre» hace que cada NPC elija distinto.
// Con «regresa» vuelve siempre a su primer lugar entre un paseo y otro (la recepcionista regresa a su escritorio).
// Devuelve una función leer(ahoraSegundos) → { x, y, pose, mira, asiento, indice, caminando }.
export function usePaseoNpc(nombre, lugares, rejilla, { regresa = false } = {}) {
  const estado = useRef(null)
  return useCallback((ahora) => {
    let e = estado.current
    // Si la pestaña estuvo oculta o el equipo se suspendió, el reloj de three.js da un salto. Se conserva el
    // progreso visible y la duración restante de la fase para no aparecer al final de la ruta.
    if (e) corregirSaltoPaseo(e, ahora)
    // Los NPC también respetan la rejilla: si su punto cae dentro de una bocina o un mueble, se acercan a la
    // celda libre más próxima y nunca se dibujan encima del obstáculo.
    const libre = (punto) => puntoLlegada(rejilla, punto.x, punto.y)
    if (!e) {
      const primero = libre(lugares[0])
      e = { indice: 0, fase: 'estancia', inicio: ahora, hasta: ahora + duracion(nombre, 0, lugares[0]),
        x: primero.x, y: primero.y, destino: primero, vuelta: 0, ultimoAhora: ahora }
      estado.current = e
    }
    if (ahora >= e.hasta) {
      if (e.fase === 'estancia') {
        // Elige otro lugar (nunca el mismo dos veces seguidas) y calcula la ruta
        e.vuelta += 1
        let siguiente = Math.floor(azar(`${nombre}:${e.vuelta}`) * lugares.length)
        if (siguiente === e.indice) siguiente = (siguiente + 1) % lugares.length
        if (regresa) siguiente = e.indice === 0 ? 1 + Math.floor(azar(`${nombre}:${e.vuelta}`) * (lugares.length - 1)) : 0
        const meta = libre(lugares[siguiente])
        // La ruta empieza en la posición real del NPC y solo termina en el lugar si llegó. Si no hay camino, se
        // queda en el último punto seguro en vez de saltar al otro lado del obstáculo.
        const { ruta, completa } = rutaHastaDestino(rejilla, { x: e.x, y: e.y }, meta)
        const ultimo = ruta[ruta.length - 1] ?? { x: e.x, y: e.y }
        const destino = completa
          ? meta
          : { ...meta, x: ultimo.x, y: ultimo.y, asiento: undefined, pose: meta.asiento != null ? 'pie' : meta.pose }
        const largo = largoRuta(ruta)
        Object.assign(e, { fase: 'camina', indice: siguiente, ruta, largo, destino, completa,
          inicio: ahora, hasta: ahora + Math.max(1, largo / VELOCIDAD_NPC) })
      } else {
        const lugar = lugares[e.indice]
        const destino = e.destino ?? libre(lugar)
        Object.assign(e, { fase: 'estancia', inicio: ahora, x: destino.x, y: destino.y, destino,
          hasta: ahora + duracion(nombre, e.vuelta, lugar) })
      }
    }
    if (e.fase === 'camina') {
      const avance = Math.min(1, (ahora - e.inicio) / Math.max(0.001, e.hasta - e.inicio))
      const punto = puntoEn(e.ruta, avance * e.largo)
      const adelante = puntoEn(e.ruta, Math.min(e.largo, avance * e.largo + 0.5))
      const mira = Math.atan2(adelante.x - punto.x, adelante.y - punto.y)
      e.x = punto.x
      e.y = punto.y
      return { x: punto.x, y: punto.y, pose: 'camina', mira, indice: e.indice, caminando: true }
    }
    const lugar = lugares[e.indice]
    const destino = e.destino ?? libre(lugar)
    return { ...lugar, x: destino.x, y: destino.y, indice: e.indice, caminando: false }
  }, [nombre, lugares, rejilla, regresa])
}

// Gira poco a poco hacia el ángulo pedido por el camino más corto (para que el NPC no dé vueltas bruscas).
export function girarHacia(actual, meta, factor) {
  let diferencia = (meta - actual) % (Math.PI * 2)
  if (diferencia > Math.PI) diferencia -= Math.PI * 2
  if (diferencia < -Math.PI) diferencia += Math.PI * 2
  return actual + diferencia * factor
}

function duracion(nombre, vuelta, lugar) {
  const [min, max] = lugar.estancia ?? [20000, 40000]
  return (min + azar(`${nombre}:dura:${vuelta}`) * (max - min)) / 1000
}
