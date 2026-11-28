// Pruebas puras de la lógica de charlas (sin navegador ni backend):
//   cd Frontend && node --test src/modulos/oficina/charlas.test.js
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { compatibleParaCharla, crearCharla, elegirDialogo, elegirGrupo, turnoActual } from './charlas.js'

const persona = (extra) => ({
  tipo: 'persona', fase: 'estancia', pose: 'platica', zona: 'recreativa', asiento: null, clave: null, ...extra,
})

test('solo se charla con otra persona cerca y de la misma zona', () => {
  const a = persona({ id: 'a', x: 50, y: 50, mira: Math.PI / 2 })
  assert.equal(compatibleParaCharla(a, persona({ id: 'lejos', x: 70, y: 50, mira: -Math.PI / 2 })), false)
  assert.equal(compatibleParaCharla(a, persona({ id: 'zona', x: 53, y: 50, mira: -Math.PI / 2, zona: 'cafeteria' })), false)
  // Los dos miran al frente (+y), no a la otra persona.
  assert.equal(compatibleParaCharla(a, persona({ id: 'espaldas', x: 53, y: 50, mira: 0 })), false)
})

test('un agente solo no arma ninguna charla', () => {
  const a = persona({ id: 'a', x: 50, y: 50, mira: 0 })
  assert.equal(elegirGrupo(a, [], { semilla: 'solo' }), null)
  assert.equal(elegirGrupo(a, [persona({ id: 'lejos', x: 70, y: 50 })], { semilla: 'solo' }), null)
})

test('de frente y sentados en la misma mesa o mueble sí pueden charlar', () => {
  const izquierda = persona({ id: 'i', x: 41, y: 91, mira: Math.PI / 2 })
  const derecha = persona({ id: 'd', x: 45, y: 91, mira: -Math.PI / 2 })
  assert.equal(compatibleParaCharla(izquierda, derecha), true)

  const sillaA = persona({ id: 'sa', x: 4.6, y: 24, mira: Math.PI / 2, asiento: 0.55, clave: 'cafeteria:3', pose: 'cafe' })
  const sillaB = persona({ id: 'sb', x: 13.4, y: 24, mira: -Math.PI / 2, asiento: 0.55, clave: 'cafeteria:4', pose: 'cafe' })
  assert.equal(compatibleParaCharla(sillaA, sillaB), true)
})

test('el grupo se forma con gente compatible y es determinista', () => {
  // Círculo de plática de la fiesta: los tres miran al centro.
  const a = persona({ id: 'a', x: 38.5, y: 47, mira: Math.atan2(1.5, 1.2) })
  const b = persona({ id: 'b', x: 41.5, y: 47, mira: Math.atan2(-1.5, 1.2) })
  const c = persona({ id: 'c', x: 40, y: 50, mira: Math.PI })
  const uno = elegirGrupo(a, [b, c, persona({ id: 'lejos', x: 70, y: 50 })], { semilla: 'fiesta' })
  const dos = elegirGrupo(a, [b, c, persona({ id: 'lejos', x: 70, y: 50 })], { semilla: 'fiesta' })
  assert.ok(uno && uno.length >= 2 && uno.length <= 3)
  assert.deepEqual(uno.map((quien) => quien.id), dos.map((quien) => quien.id))
  assert.equal(uno[0].id, 'a')
  for (let i = 0; i < uno.length; i++) {
    for (let j = i + 1; j < uno.length; j++) {
      assert.equal(compatibleParaCharla(uno[i], uno[j]), true)
    }
  }
})

test('el diálogo tiene 3–5 líneas locales y por zona', () => {
  for (const zona of ['general', 'cafeteria', 'lectura', 'recreativa', 'juegos', 'recepcion', 'fiesta']) {
    const lineas = elegirDialogo(zona, 'semilla')
    assert.ok(lineas.length >= 3 && lineas.length <= 5)
    assert.ok(lineas.every((linea) => typeof linea === 'string' && linea.length > 0))
  }
})

test('los turnos hablan de uno en uno y la pareja alterna', () => {
  const charla = crearCharla({ miembros: ['a', 'b'], zona: 'cafeteria', semilla: 'turnos', ahora: 1000 })
  assert.equal(charla.turnos.length >= 3 && charla.turnos.length <= 5, true)
  for (let i = 1; i < charla.turnos.length; i++) {
    assert.notEqual(charla.turnos[i].actorId, charla.turnos[i - 1].actorId)
  }
  for (const turno of charla.turnos) {
    const actual = turnoActual(charla, (turno.desde + turno.hasta) / 2)
    assert.equal(actual.texto, turno.texto)
    assert.equal(actual.actorId, turno.actorId)
  }
  assert.equal(turnoActual(charla, charla.fin + 1), null)
  // En cualquier instante hay como mucho un globo (un turno) activo.
  for (let t = charla.inicio; t < charla.fin; t += 250) {
    const activos = charla.turnos.filter((turno) => t >= turno.desde && t < turno.hasta)
    assert.ok(activos.length <= 1)
  }
})
