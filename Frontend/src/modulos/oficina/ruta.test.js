// Pruebas puras de las rutas de la oficina (sin navegador ni backend):
//   cd Frontend && node --test src/modulos/oficina/ruta.test.js
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { CAPACIDAD_SLOTS, CAMAS, DESTINOS, ESCRITORIOS, PUNTOS_FIESTA, ZONAS, camasPara } from './datos.js'
import { CENTRO, ESCALA, LADO_FISICO, LADO_LOGICO, aMundo, deMundo } from './plano.js'
import {
  RADIO_PERSONAJE, buscarRuta, crearRejilla, estaLibre, largoRuta, puntoEn, puntoLlegada, rutaLibre,
} from './ruta.js'

const LADO = LADO_LOGICO
const rejillaVacia = () => new Uint8Array(LADO * LADO)

function dentroDeZona(zona, x, y) {
  return x >= zona.x && x <= zona.x + zona.w && y >= zona.y && y <= zona.y + zona.h
}

function bloquear(rejilla, x1, y1, x2, y2) {
  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) rejilla[y * LADO + x] = 1
  }
}

function muestrear(ruta, paso = 0.1) {
  const puntos = []
  for (let i = 1; i < ruta.length; i++) {
    const a = ruta[i - 1]
    const b = ruta[i]
    const tramos = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / paso))
    for (let k = 0; k <= tramos; k++) {
      const t = k / tramos
      puntos.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    }
  }
  return puntos
}

test('la rejilla infla los obstáculos con el radio pedido y respeta el borde exacto', () => {
  const extras = [[10, 50, 20, 51]]
  const conRadio = crearRejilla([], extras, { radio: 2, camas: false })
  assert.equal(estaLibre(conRadio, 15, 49), false) // a 1 unidad del mueble
  assert.equal(estaLibre(conRadio, 15, 48), true) // justo a 2 unidades
  assert.equal(estaLibre(conRadio, 9, 50), false)
  assert.equal(estaLibre(conRadio, 8, 50), true)

  const sinRadio = crearRejilla([], extras, { radio: 0, camas: false })
  assert.equal(estaLibre(sinRadio, 15, 49), true)
  assert.equal(estaLibre(sinRadio, 15, 50), false)
})

test('estaLibre también puede exigir despeje alrededor de un punto', () => {
  const rejilla = rejillaVacia()
  bloquear(rejilla, 50, 50, 50, 50)
  assert.equal(estaLibre(rejilla, 50, 49), true)
  assert.equal(estaLibre(rejilla, 50, 49, 1), false)
  assert.equal(estaLibre(rejilla, 50, 48, 1), true)
  assert.equal(estaLibre(rejilla, 50, 48, 2), false)
  assert.equal(estaLibre(rejilla, 50, 47, 2), true)
  assert.equal(estaLibre(rejilla, -1, 50), false)
  assert.equal(estaLibre(rejilla, LADO, 50), false)
})

test('las camas se bloquean y la ruta termina en un punto libre junto a ellas', () => {
  const puestos = [{ x: 6, y: 44 }]
  const rejilla = crearRejilla(puestos)
  const cama = camasPara(puestos.length)[0]
  assert.equal(estaLibre(rejilla, cama.x, cama.y), false)

  const ruta = buscarRuta(rejilla, { x: 50, y: 96 }, { x: cama.x, y: cama.y })
  const fin = ruta[ruta.length - 1]
  assert.ok(rutaLibre(rejilla, ruta))
  assert.ok(estaLibre(rejilla, fin.x, fin.y))
  assert.ok(Math.hypot(fin.x - cama.x, fin.y - cama.y) <= 5)
  // Ningún punto del trayecto cae sobre la cama.
  for (const punto of muestrear(ruta)) assert.ok(estaLibre(rejilla, punto.x, punto.y))
})

test('una ruta larga rodea un muro completo sin cruzar sus celdas', () => {
  const rejilla = rejillaVacia()
  bloquear(rejilla, 48, 10, 52, 90)
  const ruta = buscarRuta(rejilla, { x: 20, y: 50 }, { x: 80, y: 50 })
  assert.ok(rutaLibre(rejilla, ruta))
  assert.ok(largoRuta(ruta) > 100) // la línea recta mide 60, pero hay que rodear el muro
  for (const punto of muestrear(ruta)) {
    assert.ok(!(punto.x >= 48 && punto.x <= 52 && punto.y >= 10 && punto.y <= 90))
  }
})

test('no se cuela por la esquina entre dos obstáculos en diagonal', () => {
  const rejilla = rejillaVacia()
  bloquear(rejilla, 50, 50, 50, 50)
  bloquear(rejilla, 51, 51, 51, 51)
  const ruta = buscarRuta(rejilla, { x: 50, y: 51 }, { x: 51, y: 50 })
  assert.ok(rutaLibre(rejilla, ruta))
  assert.ok(largoRuta(ruta) > Math.SQRT2) // no puede tomar la diagonal entre las dos esquinas
  for (const punto of muestrear(ruta)) {
    assert.ok(!(Math.round(punto.x) === 50 && Math.round(punto.y) === 50))
    assert.ok(!(Math.round(punto.x) === 51 && Math.round(punto.y) === 51))
  }
})

test('buscarRuta puede exigir un radio de despeje sobre la rejilla', () => {
  const rejilla = rejillaVacia()
  bloquear(rejilla, 48, 40, 52, 60)
  const ruta = buscarRuta(rejilla, { x: 20, y: 50 }, { x: 80, y: 50 }, { radio: RADIO_PERSONAJE })
  assert.ok(rutaLibre(rejilla, ruta, { radio: RADIO_PERSONAJE }))
  assert.ok(largoRuta(ruta) > 60)
  for (const punto of muestrear(ruta)) {
    assert.ok(estaLibre(rejilla, punto.x, punto.y, RADIO_PERSONAJE))
  }
})

test('un destino dentro de un mueble termina en la celda libre más cercana', () => {
  const rejilla = rejillaVacia()
  bloquear(rejilla, 48, 48, 52, 52)
  const destino = { x: 50, y: 50 }
  const llegada = puntoLlegada(rejilla, destino.x, destino.y)
  assert.ok(estaLibre(rejilla, llegada.x, llegada.y))
  assert.ok(Math.hypot(llegada.x - destino.x, llegada.y - destino.y) <= 3)

  const ruta = buscarRuta(rejilla, { x: 20, y: 50 }, destino)
  const fin = ruta[ruta.length - 1]
  assert.ok(rutaLibre(rejilla, ruta))
  assert.ok(estaLibre(rejilla, fin.x, fin.y))
  assert.ok(Math.hypot(fin.x - destino.x, fin.y - destino.y) <= 3)
})

test('los destinos reales junto a muebles tienen llegada libre', () => {
  const puestos = Array.from({ length: 6 }, (_, i) => ({ x: 6 + (i % 3) * 8.5, y: 44 + Math.floor(i / 3) * 9 }))
  const rejilla = crearRejilla(puestos)
  const entrada = { x: 50, y: 96 }
  for (const destinos of Object.values(DESTINOS)) {
    for (const destino of destinos) {
      const ruta = buscarRuta(rejilla, entrada, { x: destino.x, y: destino.y })
      const fin = ruta[ruta.length - 1]
      assert.ok(rutaLibre(rejilla, ruta), `ruta con cruce hacia ${destino.x},${destino.y}`)
      assert.ok(estaLibre(rejilla, fin.x, fin.y), `llegada bloqueada en ${destino.x},${destino.y}`)
      assert.ok(Math.hypot(fin.x - destino.x, fin.y - destino.y) <= 6, `llegada lejana en ${destino.x},${destino.y}`)
    }
  }
})

test('largoRuta y puntoEn miden y limitan el recorrido', () => {
  const ruta = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]
  assert.equal(largoRuta(ruta), 20)
  assert.equal(largoRuta([]), 0)
  assert.deepEqual(puntoEn(ruta, 0), { x: 0, y: 0 })
  assert.deepEqual(puntoEn(ruta, 5), { x: 5, y: 0 })
  assert.deepEqual(puntoEn(ruta, 15), { x: 10, y: 5 })
  assert.deepEqual(puntoEn(ruta, 999), { x: 10, y: 10 })
  assert.deepEqual(puntoEn(ruta, -5), { x: 0, y: 0 })
  assert.deepEqual(puntoEn([], 5), { x: 0, y: 0 })
})

test('el contrato dimensional usa 120 unidades lógicas y 36 m', () => {
  assert.equal(LADO_LOGICO, 120)
  assert.equal(ESCALA, 0.30)
  assert.equal(CENTRO, 60)
  assert.equal(LADO_FISICO, 36)
  assert.deepEqual(aMundo(60, 60), [0, 0])
  assert.deepEqual(aMundo(0, 0), [-18, -18])
  assert.deepEqual(aMundo(120, 120), [18, 18])
  assert.deepEqual(deMundo(...aMundo(37, 81)), [37, 81])
})

test('los 18 escritorios y las 18 camas caben en sus zonas', () => {
  assert.equal(ESCRITORIOS.length, CAPACIDAD_SLOTS)
  assert.equal(CAMAS.length, CAPACIDAD_SLOTS)
  const trabajo = ZONAS.find((z) => z.id === 'trabajo')
  const dormitorio = ZONAS.find((z) => z.id === 'dormitorio')
  for (const { x, y } of ESCRITORIOS) assert.ok(dentroDeZona(trabajo, x, y), `escritorio ${x},${y}`)
  for (const { x, y } of CAMAS) assert.ok(dentroDeZona(dormitorio, x, y), `cama ${x},${y}`)
})

test('la fiesta conserva exactamente 22 puntos exclusivos', () => {
  assert.equal(PUNTOS_FIESTA.length, 22)
  assert.equal(new Set(PUNTOS_FIESTA.map((p) => p.clave)).size, 22)
  for (const p of PUNTOS_FIESTA) assert.ok(p.x >= 0 && p.x <= LADO && p.y >= 0 && p.y <= LADO)
})

test('todos los destinos caben en el plano 0..120 y no hay slots repetidos', () => {
  for (const [zona, destinos] of Object.entries(DESTINOS)) {
    for (const [i, d] of destinos.entries()) {
      assert.ok(d.x >= 0 && d.x <= LADO && d.y >= 0 && d.y <= LADO, `${zona}[${i}] fuera del plano`)
    }
  }
  assert.equal(new Set(ESCRITORIOS.map((p) => `${p.x},${p.y}`)).size, 18)
  assert.equal(new Set(CAMAS.map((p) => `${p.x},${p.y}`)).size, 18)
})
