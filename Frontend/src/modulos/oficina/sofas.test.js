import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ACCESO_ASIENTO, ASIENTOS_JUEGOS, ASIENTOS_RECEPCION, BANCAS_PATIO, DESTINOS, FRENTE_SOFA_RECEPCION,
  LARGO_SOFA, SEPARACION_ASIENTO_SOFA, SOFA_ASIENTOS, SOFA_JUEGOS, SOFAS_RECEPCION,
} from './datos.js'

const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

test('cada sofá de dos plazas de recepción tiene dos asientos distintos', () => {
  const sofas = SOFAS_RECEPCION.filter((sofa) => sofa.modelo === 'sofa')
  assert.equal(sofas.length, 2)
  for (const sofa of sofas) {
    const asientos = ASIENTOS_RECEPCION.filter((asiento) => asiento.clave.startsWith(
      `recepcion:sillon:${SOFAS_RECEPCION.indexOf(sofa) + 1}:`))
    assert.equal(asientos.length, 2, `sofá ${sofa.x}: se esperaban 2 plazas`)
    assert.equal(distancia(asientos[0], asientos[1]) > LARGO_SOFA * 0.5, true,
      'las plazas deben quedar hacia los extremos del sofá')
    assert.ok(Math.abs(asientos[0].x - sofa.x - Math.sin(sofa.mira) * FRENTE_SOFA_RECEPCION) < 1e-9)
    assert.ok(Math.abs(asientos[1].x - sofa.x - Math.sin(sofa.mira) * FRENTE_SOFA_RECEPCION) < 1e-9)
    assert.ok(Math.abs(Math.abs(asientos[0].y - asientos[1].y) - SEPARACION_ASIENTO_SOFA * 2) < 1e-9)
    for (const asiento of asientos) {
      assert.equal(asiento.sillon, true)
      assert.equal(asiento.asiento > 0, true)
      const dx = asiento.acceso.x - asiento.x
      const dy = asiento.acceso.y - asiento.y
      assert.ok(Math.abs(Math.hypot(dx, dy) - ACCESO_ASIENTO) < 1e-9)
      assert.ok(dx * Math.sin(sofa.mira) + dy * Math.cos(sofa.mira) > 0, 'el acceso debe quedar al frente')
    }
  }
  assert.equal(new Set(ASIENTOS_RECEPCION.map((asiento) => asiento.clave)).size, ASIENTOS_RECEPCION.length)
})

test('los sofás y sillones de recepción quedan simétricos al centro', () => {
  const sofas = SOFAS_RECEPCION.filter((sofa) => sofa.modelo === 'sofa')
  const sillones = SOFAS_RECEPCION.filter((sofa) => sofa.modelo === 'sillon')
  const centro = (lista) => lista.reduce((suma, sofa) => suma + sofa.x, 0) / lista.length
  assert.equal(centro(sofas), 50)
  assert.equal(centro(sillones), 50)
  assert.equal(new Set(sofas.map((sofa) => sofa.y)).size, 1)
  assert.equal(new Set(sillones.map((sofa) => sofa.y)).size, 1)
  // Los sillones pequeños comparten el eje vertical de los sofás grandes y no se enciman con su caja de clic.
  assert.deepEqual(sillones.map((sillon) => sillon.x), sofas.map((sofa) => sofa.x))
  for (const [i, sofa] of sofas.entries()) {
    assert.ok(Math.abs(sofa.y - sillones[i].y) >= (LARGO_SOFA + 4.2) / 2)
  }
})

test('el paseo normal usa las dos plazas de cada sofá del patio', () => {
  const asientos = DESTINOS.recreativa.filter((punto) => punto.sillon)
  assert.equal(asientos.length, 8)
  assert.equal(DESTINOS.recreativa.filter((punto) => punto.clave?.startsWith('fiesta:sillon:')).length, 8)
})

test('el sofá de juegos tiene dos plazas y no comparte asiento', () => {
  assert.equal(ASIENTOS_JUEGOS.length, 2)
  assert.ok(Math.abs(distancia(ASIENTOS_JUEGOS[0], ASIENTOS_JUEGOS[1]) - SEPARACION_ASIENTO_SOFA * 2) < 1e-9)
  assert.equal(new Set(ASIENTOS_JUEGOS.map((asiento) => asiento.clave)).size, 2)
  assert.equal(SOFA_JUEGOS.x, 113.5)
})

test('los cuatro sofás del patio conservan sus ocho asientos', () => {
  assert.equal(BANCAS_PATIO.length, 4)
  assert.equal(SOFA_ASIENTOS.length, 8)
  assert.equal(new Set(SOFA_ASIENTOS.map((asiento) => asiento.clave)).size, 8)
  for (let i = 0; i < 4; i++) {
    const pareja = SOFA_ASIENTOS.filter((asiento) => asiento.sofá === i + 1)
    const sofa = BANCAS_PATIO[i]
    assert.equal(pareja.length, 2)
    assert.ok(Math.abs(distancia(pareja[0], pareja[1]) - SEPARACION_ASIENTO_SOFA * 2) < 1e-9)
    const horizontal = Math.abs(Math.cos(sofa.mira)) > 0.5
    const dx = Math.abs(pareja[0].x - pareja[1].x)
    const dy = Math.abs(pareja[0].y - pareja[1].y)
    assert.equal(horizontal ? dx > dy : dy > dx, true, `sofá ${i + 1}: las plazas deben seguir el eje largo`)
  }
})
