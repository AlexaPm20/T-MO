// Pruebas puras de movimiento, reservas, cambios de fuente y reloj visible. No usan navegador:
//   cd Frontend && node --test src/modulos/oficina/movimiento.test.js
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  Circulacion, compararPrioridades, debeReplanificar, elegirApartado, ordenarCaminantes, segmentosCercanos,
} from './circulacion.js'
import {
  ALTO_CAMA, ALTO_SILLA, camasParaSlots, escritorioEnPosicion,
} from './datos.js'
import { crearRejilla, LADO_REJILLA, largoRuta, rejillaConBloqueos, rutaHastaDestino } from './ruta.js'
import { acercarLimitado, elegirFuente, filasFrescas, snapshotMasNuevo } from './sincronia.js'
import { avanzarRelojVisible, corregirSaltoPaseo, DELTA_MAXIMO_S } from './tiempo.js'
import { crearTransicionPose, DURACION_TRANSICION_POSE_MS } from './transiciones.js'

const cerca = (a, b, tolerancia = 1e-6) => Math.hypot(a.x - b.x, a.y - b.y) <= tolerancia

function puestosDePrueba(cantidad) {
  return Array.from({ length: cantidad }, (_, i) => ({
    ...escritorioEnPosicion(i, cantidad), camaSlot: i,
  }))
}

test('la ruta empieza en la silla/cama real y termina en el asiento/cama real', () => {
  const puestos = puestosDePrueba(4)
  const rejilla = crearRejilla(puestos)
  const camas = camasParaSlots(puestos.map((puesto) => puesto.camaSlot))
  for (let i = 0; i < puestos.length; i++) {
    const silla = { x: puestos[i].x, y: puestos[i].y, asiento: ALTO_SILLA, pose: 'teclea' }
    const cama = { x: camas[i].actorX, y: camas[i].actorY, asiento: ALTO_CAMA, pose: 'acostado' }

    const ida = rutaHastaDestino(rejilla, silla, cama)
    assert.ok(ida.completa, `ida ${i}: la cama debe ser alcanzable`)
    assert.ok(cerca(ida.ruta[0], silla), `ida ${i}: debe empezar en la silla`)
    assert.ok(cerca(ida.ruta[ida.ruta.length - 1], cama), `ida ${i}: debe terminar en la cama`)

    const vuelta = rutaHastaDestino(rejilla, cama, silla)
    assert.ok(vuelta.completa, `vuelta ${i}: el escritorio debe ser alcanzable`)
    assert.ok(cerca(vuelta.ruta[0], cama), `vuelta ${i}: debe empezar en la cama`)
    assert.ok(cerca(vuelta.ruta[vuelta.ruta.length - 1], silla), `vuelta ${i}: debe terminar en la silla`)
  }
})

test('un destino inalcanzable no se recorta en silencio ni se sienta al actor', () => {
  // Un muro completo parte el plano de 120 en dos.
  const rejilla = crearRejilla([], [[50, 0, 51, LADO_REJILLA - 1]], { radio: 0, camas: false })
  const meta = { x: 80, y: 50, asiento: ALTO_SILLA, pose: 'teclea' }
  const { ruta, completa } = rutaHastaDestino(rejilla, { x: 20, y: 50 }, meta)
  assert.equal(completa, false)
  const ultimo = ruta[ruta.length - 1]
  assert.ok(ultimo.x < 50, 'la ruta se queda del lado seguro del muro')
  assert.ok(!cerca(ultimo, meta), 'no debe terminar en un asiento inalcanzable')
})

test('las reservas deterministas impiden que dos caminantes ocupen la misma celda', () => {
  const actores = [{ id: 'persona-a' }, { id: 'persona-b' }]
  const anteriores = {
    'persona-a': { x: 20, y: 20, pose: 'camina' },
    'persona-b': { x: 22, y: 20, pose: 'camina' },
  }
  const a = {
    id: 'persona-a', desde: anteriores['persona-a'], hasta: { x: 20, y: 20.5 },
    prioridad: { id: 'persona-a', deber: true, espera: 0, fase: 'ida' },
  }
  const b = {
    id: 'persona-b', desde: anteriores['persona-b'], hasta: { x: 21, y: 20 },
    prioridad: { id: 'persona-b', deber: false, espera: 5000, fase: 'ida' },
  }
  // Aunque la lista llegue al revés, la obligación de A gana y B no se mete a su cuerpo.
  const orden = ordenarCaminantes([b, a])
  assert.deepEqual(orden.map((c) => c.id), ['persona-a', 'persona-b'])
  const circulacion = new Circulacion()
  circulacion.reiniciar(actores, anteriores)
  assert.equal(circulacion.intentar(orden[0]).ok, true)
  circulacion.confirmar(orden[0])
  const resultado = circulacion.intentar(orden[1])
  assert.equal(resultado.ok, false)
  assert.equal(resultado.bloqueadoPor, 'persona-a')
})

test('la prioridad determinista usa deber, espera y finalmente el id', () => {
  const base = { fase: 'ida' }
  assert.ok(compararPrioridades({ ...base, id: 'z', deber: true, espera: 0 },
    { ...base, id: 'a', deber: false, espera: 9000 }) < 0)
  assert.ok(compararPrioridades({ ...base, id: 'z', deber: false, espera: 2000 },
    { ...base, id: 'a', deber: false, espera: 0 }) < 0)
  assert.ok(compararPrioridades({ ...base, id: 'a', deber: false, espera: 0 },
    { ...base, id: 'z', deber: false, espera: 0 }) < 0)
})

test('dos segmentos que se cruzan se detectan y dos carriles paralelos no', () => {
  assert.equal(segmentosCercanos({ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 2, y: 0 }, { x: 0, y: 2 }), true)
  assert.equal(segmentosCercanos({ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 }, { x: 2, y: 2 }), false)
})

test('el bloqueado encuentra un costado libre y la replanificación espera su umbral', () => {
  const rejilla = crearRejilla([], [], { camas: false })
  const punto = elegirApartado({
    x: 20, y: 20, direccion: { x: 1, y: 0 }, rejilla,
    cuerpos: [{ id: 'otro', x: 22, y: 20 }],
  })
  assert.ok(punto)
  assert.ok(Math.hypot(punto.x - 22, punto.y - 20) >= 1.8)
  assert.equal(debeReplanificar({ espera: 100, ahora: 5000 }), false)
  assert.equal(debeReplanificar({ espera: 900, ahora: 5000 }), true)
  assert.equal(debeReplanificar({ espera: 900, ahora: 5000, ultimoReplan: 4500 }), false)
  assert.equal(debeReplanificar({ espera: 900, ahora: 6500, ultimoReplan: 4500 }), true)
})

test('las filas fuera de orden no reemplazan una posición más nueva', () => {
  const base = Date.parse('2026-11-29T10:00:00.000Z')
  const fila = (segundos, x) => ({
    usuario: 7, x, y: 20, actualizado: new Date(base + segundos * 1000).toISOString(),
  })
  const ultimos = new Map()
  const primera = filasFrescas([fila(5, 50), fila(4, 40)], base + 6000, { ultimos })
  assert.equal(primera.get(7).x, 50)
  const vieja = filasFrescas([fila(3, 30)], base + 7000, { ultimos })
  assert.equal(vieja.size, 0, 'una publicación vieja se descarta')
  const nueva = filasFrescas([fila(6, 60)], base + 8000, { ultimos })
  assert.equal(nueva.get(7).x, 60)
})

test('la instantánea del director se descarta si su latido es viejo', () => {
  const reciente = { latido: '2026-11-29T10:00:05.000Z', actores: [] }
  const vieja = { latido: '2026-11-29T10:00:01.000Z', actores: [] }
  assert.equal(snapshotMasNuevo(reciente, Date.parse(vieja.latido)), true)
  assert.equal(snapshotMasNuevo(vieja, Date.parse(reciente.latido)), false)
  assert.equal(elegirFuente({ esMia: true, fila: { x: 1 }, central: { x: 2 }, soyDirector: true }), 'local')
  assert.equal(elegirFuente({ fila: { x: 1 }, central: { x: 2 } }), 'fila')
  assert.equal(elegirFuente({ central: { x: 2 } }), 'central')
  assert.equal(elegirFuente({ central: { x: 2 }, soyDirector: true }), 'local')
})

test('el acercamiento remoto tiene tope por cuadro y converge', () => {
  let posicion = { x: 0, y: 0 }
  const destino = { x: 20, y: 0 }
  for (let i = 0; i < 60; i++) {
    posicion = acercarLimitado(posicion, destino, { factor: 0.16, maxPaso: 0.5 })
    assert.ok(posicion.x <= 20)
    assert.ok(posicion.x <= (i + 1) * 0.5 + 1e-9)
  }
  assert.ok(posicion.x > 19, 'después de varios cuadros alcanza el destino')
})

test('el reloj visible no salta al volver de una pestaña oculta', () => {
  const reloj = { sim: 1000, ultimoCrudo: 1000 }
  const delta = avanzarRelojVisible(reloj, 1000 + 5 * 60 * 1000)
  assert.ok(delta <= DELTA_MAXIMO_S)
  assert.ok(reloj.sim <= 1000 + DELTA_MAXIMO_S * 1000)
  const oculto = avanzarRelojVisible(reloj, 1000 + 6 * 60 * 1000, { oculto: true })
  assert.equal(oculto, 0)
  const normal = avanzarRelojVisible(reloj, 1000 + 6 * 60 * 1000 + 16)
  assert.ok(normal > 0 && normal < DELTA_MAXIMO_S)
})

test('el paseo de un NPC conserva el progreso al volver de una suspensión', () => {
  const paseo = { inicio: 0, hasta: 10, ultimoAhora: 2 }
  const salto = corregirSaltoPaseo(paseo, 100)
  assert.ok(salto <= 0.35)
  assert.ok((100 - paseo.inicio) / (paseo.hasta - paseo.inicio) > 0.19)
  assert.ok((100 - paseo.inicio) / (paseo.hasta - paseo.inicio) < 0.21)
  assert.equal(paseo.hasta - paseo.inicio, 10)
})

test('las transiciones de sentarse/acostarse duran entre 0.2 y 0.4 s', () => {
  assert.ok(DURACION_TRANSICION_POSE_MS >= 200 && DURACION_TRANSICION_POSE_MS <= 400)
  const sentarse = crearTransicionPose('sentado', 'camina', 1000)
  assert.ok(sentarse)
  assert.equal(sentarse.hasta - sentarse.inicio, DURACION_TRANSICION_POSE_MS)
  assert.ok(crearTransicionPose('acostado', 'camina', 1000))
  assert.ok(crearTransicionPose('camina', 'acostado', 1000))
  assert.equal(crearTransicionPose('sentado', 'sentado_mesa', 1000), null)
  assert.equal(crearTransicionPose('camina', 'pie', 1000), null)
})

test('la rejilla temporal no modifica la rejilla permanente de muebles', () => {
  const rejilla = crearRejilla([], [], { camas: false })
  const copia = rejillaConBloqueos(rejilla, [{ x: 50, y: 50 }], 1)
  const celda = (x, y) => y * LADO_REJILLA + x
  assert.equal(rejilla[celda(50, 50)], 0)
  assert.equal(copia[celda(50, 50)], 1)
  assert.equal(copia[celda(49, 50)], 1)
  assert.equal(copia[celda(50, 53)], 0)
})

test('una ruta real conserva el largo del recorrido', () => {
  const puestos = puestosDePrueba(4)
  const rejilla = crearRejilla(puestos)
  const silla = { x: puestos[0].x, y: puestos[0].y, asiento: ALTO_SILLA, pose: 'teclea' }
  const cama = camasParaSlots([0])[0]
  const { ruta } = rutaHastaDestino(rejilla, silla, {
    x: cama.actorX, y: cama.actorY, asiento: ALTO_CAMA, pose: 'acostado',
  })
  assert.ok(largoRuta(ruta) > 1)
})
