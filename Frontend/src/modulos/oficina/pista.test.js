import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ACCESO_ASIENTO, ALTO_SOFA, ASIENTOS_LECTURA, DESTINOS, elegirBaile, FRENTE_SOFA_LECTURA,
  FRENTE_SOFA_PATIO, LARGO_SOFA, MESA_BOCADILLOS, PISTA, PISTA_CELDAS, PUNTOS_BAILE, PUNTOS_FIESTA,
  SEPARACION_ASIENTO_SOFA, SILLONES_LECTURA, SOFA_LECTURA,
} from './datos.js'
import { grupoAsiento } from './charlas.js'

const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

test('la pista usa 11 de las 12 celdas y deja libre la inferior derecha', () => {
  assert.equal(PISTA_CELDAS.length, 11)
  assert.equal(PUNTOS_BAILE.length, 11)
  assert.equal(new Set(PISTA_CELDAS.map(({ fila, columna }) => `${fila}:${columna}`)).size, 11)
  assert.equal(PISTA_CELDAS.some(({ fila, columna }) => fila === 2 && columna === 3), false)
  for (const [i, celda] of PISTA_CELDAS.entries()) {
    const punto = PUNTOS_BAILE[i]
    assert.ok(Math.abs(punto.x - (PISTA.x + (celda.columna + 0.5) * (PISTA.w / 4))) < 1e-9)
    assert.ok(Math.abs(punto.y - (PISTA.y + (celda.fila + 0.5) * (PISTA.h / 3))) < 1e-9)
    assert.equal(punto.actividad, 'baila')
  }
})

test('la pista conserva los 22 puntos y la mesa de postres queda fuera', () => {
  assert.equal(PUNTOS_FIESTA.length, 22)
  assert.equal(PUNTOS_FIESTA.filter((punto) => punto.sillon).length, 8)
  assert.equal(PUNTOS_FIESTA.filter((punto) => punto.actividad === 'baila').length, 11)
  assert.equal(PUNTOS_FIESTA.filter((punto) => !punto.sillon && punto.actividad !== 'baila').length, 3)
  assert.equal(new Set(PUNTOS_FIESTA.map((punto) => punto.clave)).size, 22)
  assert.equal(MESA_BOCADILLOS[0] > PISTA.x + PISTA.w, true)
})

test('elegirBaile toma la celda libre más cercana y solo falla si las once están ocupadas', () => {
  const primera = PUNTOS_BAILE[0]
  assert.equal(elegirBaile(primera.x - 1.5, primera.y, new Map(), 'yo'), primera)

  // Aunque el clic esté en una esquina, si queda una celda libre se usa: no se confunde con «pista llena».
  const ultima = PUNTOS_BAILE[PUNTOS_BAILE.length - 1]
  const ocupadas = new Map(PUNTOS_BAILE.slice(0, -1).map((punto, i) => [punto.clave, `actor-${i}`]))
  assert.equal(elegirBaile(primera.x, primera.y, ocupadas, 'yo'), ultima)

  // El propio lugar cuenta como libre para volver a elegirlo.
  const propia = new Map(PUNTOS_BAILE.map((punto) => [punto.clave, punto === primera ? 'yo' : 'otro']))
  assert.equal(elegirBaile(primera.x, primera.y, propia, 'yo'), primera)

  const todas = new Map(PUNTOS_BAILE.map((punto, i) => [punto.clave, `actor-${i}`]))
  assert.equal(elegirBaile(primera.x, primera.y, todas, 'yo'), null)
})

test('cada sofá de la biblioteca tiene dos plazas al borde y con acceso frontal', () => {
  assert.equal(ASIENTOS_LECTURA.length, 6)
  assert.equal(FRENTE_SOFA_LECTURA, FRENTE_SOFA_PATIO)
  const sofas = [
    { ...SOFA_LECTURA, id: 'sofa', clave: 'lectura:sofa:' },
    ...SILLONES_LECTURA.map((sofa, i) => ({ ...sofa, id: `sillon${i + 1}`, clave: `lectura:sillon${i + 1}:` })),
  ]
  for (const sofa of sofas) {
    const pareja = ASIENTOS_LECTURA.filter((asiento) => asiento.clave.startsWith(sofa.clave))
    assert.equal(pareja.length, 2, `${sofa.id}: se esperaban dos plazas`)
    assert.equal(new Set(pareja.map((asiento) => asiento.clave)).size, 2)
    assert.ok(Math.abs(distancia(pareja[0], pareja[1]) - SEPARACION_ASIENTO_SOFA * 2) < 1e-9)
    assert.equal(distancia(pareja[0], pareja[1]) > LARGO_SOFA * 0.5, true)
    for (const asiento of pareja) {
      assert.equal(asiento.sillon, true)
      assert.equal(asiento.asiento, ALTO_SOFA)
      const dx = asiento.x - sofa.x
      const dy = asiento.y - sofa.y
      const frente = dx * Math.sin(sofa.mira) + dy * Math.cos(sofa.mira)
      assert.ok(Math.abs(frente - FRENTE_SOFA_LECTURA) < 1e-9)
      const ax = asiento.acceso.x - asiento.x
      const ay = asiento.acceso.y - asiento.y
      assert.ok(Math.abs(Math.hypot(ax, ay) - ACCESO_ASIENTO) < 1e-9)
      assert.ok(ax * Math.sin(sofa.mira) + ay * Math.cos(sofa.mira) > 0)
    }
    const enDestinos = DESTINOS.lectura.filter((punto) => punto.clave?.startsWith(sofa.clave))
    assert.equal(enDestinos.length, 2)
    assert.equal(grupoAsiento(`${sofa.clave}1`), grupoAsiento(`${sofa.clave}2`))
  }
})
