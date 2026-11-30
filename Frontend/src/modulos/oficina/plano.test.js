// Pruebas del contrato dimensional de la escena. La prueba 120 se salta sola mientras el plano
// siga en 100; cuando se migre, se activa sin cambiar el archivo.
//   cd Frontend && node --test src/modulos/oficina/plano.test.js
import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as plano from './plano.js'

const cerca = (a, b, tolerancia = 1e-6) => Math.abs(a - b) <= tolerancia

function ladoLogico() {
  if (Number.isFinite(plano.LADO_LOGICO)) return plano.LADO_LOGICO
  if (Number.isFinite(plano.LADO) && plano.LADO >= 100) return plano.LADO
  if (Number.isFinite(plano.LADO_FISICO) && plano.ESCALA > 0) return plano.LADO_FISICO / plano.ESCALA
  if (Number.isFinite(plano.LADO) && plano.ESCALA > 0) return plano.LADO / plano.ESCALA
  return 100
}

function ladoFisico(lado) {
  if (Number.isFinite(plano.LADO_FISICO)) return plano.LADO_FISICO
  if (Number.isFinite(plano.LADO) && plano.LADO < 100) return plano.LADO
  return lado * plano.ESCALA
}

const LADO = ladoLogico()
const FISICO = ladoFisico(LADO)

test('aMundo usa el centro del lado lógico y la escala física', () => {
  assert.ok(Number.isFinite(LADO))
  assert.ok(cerca(plano.CENTRO, LADO / 2), `CENTRO ${plano.CENTRO} no es la mitad de ${LADO}`)
  assert.ok(cerca(plano.ESCALA, FISICO / LADO), `ESCALA ${plano.ESCALA} no corresponde a ${FISICO} m / ${LADO} u`)

  const [cx, cy] = plano.aMundo(plano.CENTRO, plano.CENTRO)
  assert.ok(cerca(cx, 0) && cerca(cy, 0), `aMundo(centro) = (${cx}, ${cy})`)

  const [x0, y0] = plano.aMundo(0, 0)
  assert.ok(cerca(x0, -FISICO / 2) && cerca(y0, -FISICO / 2), `aMundo(0, 0) = (${x0}, ${y0})`)

  const [x1, y1] = plano.aMundo(LADO, LADO)
  assert.ok(cerca(x1, FISICO / 2) && cerca(y1, FISICO / 2), `aMundo(${LADO}, ${LADO}) = (${x1}, ${y1})`)
})

test('contrato 120 con centro 60 y escala 0.30', { skip: LADO !== 120 }, () => {
  assert.ok(cerca(plano.CENTRO, 60), `CENTRO ${plano.CENTRO} debería ser 60`)
  assert.ok(cerca(plano.ESCALA, 0.30), `ESCALA ${plano.ESCALA} debería ser 0.30`)
  assert.ok(cerca(FISICO, 36), `lado físico ${FISICO} debería ser 36 m`)
  const [x, y] = plano.aMundo(120, 120)
  assert.ok(cerca(x, 18) && cerca(y, 18), `aMundo(120, 120) = (${x}, ${y})`)
})

test('deMundo invierte aMundo en 0, centro y lado', { skip: typeof plano.deMundo !== 'function' }, () => {
  for (const [x, y] of [[0, 0], [plano.CENTRO, plano.CENTRO], [LADO, LADO]]) {
    const [mx, my] = plano.aMundo(x, y)
    const [vx, vy] = plano.deMundo(mx, my)
    assert.ok(cerca(vx, x) && cerca(vy, y), `deMundo(aMundo(${x}, ${y})) = (${vx}, ${vy})`)
  }
})
