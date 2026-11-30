#!/usr/bin/env node
// Auditoría automática de la oficina virtual. No cambia datos, motor ni escena: solo importa
// datos.js, ruta.js y plano.js y comprueba invariantes, rutas, accesos, distancias y bordes.
//
// Uso:
//   cd Frontend
//   npm run auditar:oficina
//   npm run auditar:oficina -- --detalle
//   npm run auditar:oficina -- --out scripts/auditoria-oficina-actual.md --permitir-fallos
//   npm run auditar:oficina -- --json
//
// Sale con código 1 si hay fallos (salvo --permitir-fallos).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import * as datos from '../src/modulos/oficina/datos.js'
import * as plano from '../src/modulos/oficina/plano.js'
import * as ruta from '../src/modulos/oficina/ruta.js'

const AQUI = dirname(fileURLToPath(import.meta.url))
const FRONTEND = resolve(AQUI, '..')
const REPO = resolve(FRONTEND, '..')

const TOL = 0.05
const SEPARACION_MINIMA = 2
const ACCESO_SILLON = 2.2
const MAX_EJEMPLOS = 12

const ZONA_DE_DESTINO = {
  cafeteria: 'cafeteria', lectura: 'lectura', antojo: 'lectura', recreativa: 'patio',
  juegos: 'juegos', ventana: 'juegos', sillones: 'recepcion', recepcion: 'recepcion',
}

const ORDEN_CATEGORIAS = [
  'Contrato dimensional', 'Slots y layout', 'DESTINOS', 'Fiesta', 'Juegos', 'Mobiliario', 'NPC',
  'Distancias de pie', 'Solapamientos', 'Rutas', 'Casos límite',
]

const ETIQUETA_MOTIVO = {
  sinRuta: 'sin ruta transitable (fallback de 1 punto)',
  rutaNoLibre: 'ruta no libre',
  inicioLejos: 'inicio lejos de la posición real',
  finNoAcceso: 'fin distinto del acceso esperado (posible recorte)',
  finLejos: 'fin lejos del asiento/cama',
  sinAccesoSalida: 'origen bloqueado sin punto de acceso',
  sinAccesoLlegada: 'asiento/cama bloqueado sin punto de acceso',
  accesoBloqueado: 'punto de acceso bloqueado',
  cruceExtremos: 'cruce de extremos al unir posición real',
}

class Registro {
  constructor() {
    this.items = []
  }

  add(nivel, categoria, titulo, detalle = '', extra = {}) {
    this.items.push({ nivel, categoria, titulo, detalle, ...extra })
  }

  ok(categoria, titulo, detalle = '', extra = {}) { this.add('ok', categoria, titulo, detalle, extra) }
  info(categoria, titulo, detalle = '', extra = {}) { this.add('info', categoria, titulo, detalle, extra) }
  warn(categoria, titulo, detalle = '', extra = {}) { this.add('warn', categoria, titulo, detalle, extra) }
  fail(categoria, titulo, detalle = '', extra = {}) { this.add('fail', categoria, titulo, detalle, extra) }
}

function leerOpciones() {
  const opciones = { out: null, json: false, detalle: false, permitirFallos: false }
  const args = process.argv.slice(2)
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--json') opciones.json = true
    else if (arg === '--detalle' || arg === '-v') opciones.detalle = true
    else if (arg === '--permitir-fallos') opciones.permitirFallos = true
    else if (arg === '--out') {
      opciones.out = args[++i]
      if (!opciones.out) throw new Error('--out necesita una ruta de archivo')
    } else if (arg.startsWith('--out=')) opciones.out = arg.slice('--out='.length)
    else if (arg === '--ayuda' || arg === '-h') {
      console.log('Uso: node scripts/auditar-oficina.mjs [--detalle] [--out informe.md] [--json] [--permitir-fallos]')
      process.exit(0)
    } else {
      throw new Error(`Opción desconocida: ${arg}`)
    }
  }
  return opciones
}

const numero = (valor) => (Number.isFinite(valor) ? valor : null)
const red = (valor) => Math.round(valor * 100) / 100
const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const dentro = (p, zona) => p.x >= zona.x && p.x <= zona.x + zona.w && p.y >= zona.y && p.y <= zona.y + zona.h
const dentroRect = (p, rect) => p.x >= rect[0] && p.x <= rect[2] && p.y >= rect[1] && p.y <= rect[3]
const rectDentro = (rect, zona) => rect[0] >= zona.x && rect[2] <= zona.x + zona.w
  && rect[1] >= zona.y && rect[3] <= zona.y + zona.h
const clavePunto = (p) => `${red(p.x)},${red(p.y)}`

function ladoPlanoLogico() {
  const logico = numero(plano.LADO_LOGICO)
  if (logico) return logico
  const lado = numero(plano.LADO)
  if (lado && lado >= 100) return lado
  const fisico = numero(plano.LADO_FISICO)
  const escala = numero(plano.ESCALA)
  if (fisico && escala > 0) return fisico / escala
  if (lado && escala > 0) return lado / escala
  return 100
}

function ladoPlanoFisico(ladoLogico) {
  const fisico = numero(plano.LADO_FISICO)
  if (fisico) return fisico
  const lado = numero(plano.LADO)
  const escala = numero(plano.ESCALA)
  if (lado && lado < 100) return lado
  if (escala > 0) return ladoLogico * escala
  return 36
}

// El lado real de la rejilla no está exportado por ruta.js; se descubre con una rejilla vacía.
// Así la auditoría detecta si plano.js y ruta.js se migraron a lados distintos.
function ladoRejilla() {
  const sonda = new Uint8Array(256 * 256)
  let maxX = -1
  let maxY = -1
  for (let x = 0; x < 256; x++) if (ruta.estaLibre(sonda, x, 10)) maxX = x
  for (let y = 0; y < 256; y++) if (ruta.estaLibre(sonda, 10, y)) maxY = y
  return { x: maxX + 1, y: maxY + 1 }
}

function ladoBackend() {
  const archivo = resolve(REPO, 'Backend/agente/serializers.py')
  if (!existsSync(archivo)) return null
  const texto = readFileSync(archivo, 'utf8')
  const valores = [...texto.matchAll(/0\s*<=\s*valor\s*<=\s*(\d+)/g)].map((coincidencia) => Number(coincidencia[1]))
  return valores.length ? Math.max(...valores) : null
}

function commitActual() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim()
  } catch {
    return null
  }
}

function crearContexto(lado) {
  const puestos = Array.from({ length: datos.CAPACIDAD_SLOTS }, (_, i) => ({
    ...datos.escritorioEnPosicion(i, datos.CAPACIDAD_SLOTS), escritorioSlot: i, camaSlot: i,
  }))
  return {
    lado,
    puestos,
    rejNormal: ruta.crearRejilla(puestos),
    rejFiesta: ruta.crearRejilla(puestos, datos.OBSTACULOS_FIESTA),
    rejSinPatio: ruta.crearRejilla(puestos, datos.OBSTACULO_PATIO),
  }
}

function auditarContrato(registro, contexto) {
  const lado = contexto.lado
  const fisico = ladoPlanoFisico(lado)
  const rejilla = ladoRejilla()
  const centroEsperado = lado / 2
  const escalaEsperada = fisico / lado

  if (rejilla.x === lado && rejilla.y === lado) {
    registro.ok('Contrato dimensional', `Rejilla ${rejilla.x} × ${rejilla.y}`, 'ruta.js usa el mismo lado lógico que plano.js')
  } else {
    registro.fail('Contrato dimensional', `Rejilla ${rejilla.x} × ${rejilla.y} contra plano ${lado}`,
      'ruta.js y plano.js no comparten el lado lógico', { fuente: 'ruta.js:6, plano.js:3-5' })
  }

  if (Math.abs(plano.CENTRO - centroEsperado) <= 1e-9) {
    registro.ok('Contrato dimensional', `Centro lógico ${plano.CENTRO}`, `mitad de ${lado}`)
  } else {
    registro.fail('Contrato dimensional', `Centro ${plano.CENTRO} contra ${centroEsperado}`,
      'aMundo, cámara y suelo deben usar el mismo centro', { fuente: 'plano.js:5 (CENTRO)' })
  }

  if (Math.abs(plano.ESCALA - escalaEsperada) <= 1e-6) {
    registro.ok('Contrato dimensional', `Escala ${plano.ESCALA}`, `${fisico} m / ${lado} u`)
  } else {
    registro.fail('Contrato dimensional', `Escala ${plano.ESCALA} contra ${escalaEsperada}`,
      'la escala no corresponde al lado físico', { fuente: 'plano.js:3-5 (ESCALA/LADO)' })
  }

  const [cx, cy] = plano.aMundo(plano.CENTRO, plano.CENTRO)
  if (Math.abs(cx) <= 1e-9 && Math.abs(cy) <= 1e-9) {
    registro.ok('Contrato dimensional', 'aMundo(centro) = (0, 0)')
  } else {
    registro.fail('Contrato dimensional', `aMundo(centro) = (${red(cx)}, ${red(cy)})`,
      'el centro lógico debe caer en el origen de la escena', { fuente: 'plano.js:7 (aMundo)' })
  }

  const esquinas = [[0, 0], [lado, lado]]
  for (const [x, y] of esquinas) {
    const [mx, my] = plano.aMundo(x, y)
    const esperado = x === 0 ? -fisico / 2 : fisico / 2
    if (Math.abs(mx - esperado) > 1e-6 || Math.abs(my - esperado) > 1e-6) {
      registro.fail('Contrato dimensional', `aMundo(${x}, ${y}) = (${red(mx)}, ${red(my)})`,
        `se esperaba (${esperado}, ${esperado})`, { fuente: 'plano.js:7 (aMundo)' })
    }
  }

  if (typeof plano.deMundo === 'function') {
    let idaVuelta = true
    for (const [x, y] of [[0, 0], [plano.CENTRO, plano.CENTRO], [lado, lado]]) {
      const [mx, my] = plano.aMundo(x, y)
      const [vx, vy] = plano.deMundo(mx, my)
      if (Math.abs(vx - x) > 1e-6 || Math.abs(vy - y) > 1e-6) idaVuelta = false
    }
    if (idaVuelta) registro.ok('Contrato dimensional', 'deMundo(aMundo(p)) conserva 0, centro y lado')
    else registro.fail('Contrato dimensional', 'deMundo no invierte aMundo', '', { fuente: 'plano.js (deMundo)' })
  } else {
    registro.info('Contrato dimensional', 'deMundo todavía no existe', 'la migración 120 debe exportarlo')
  }

  if (lado === 120) {
    registro.ok('Contrato dimensional', 'Contrato 120 detectado', 'se aplican bordes 0/120 y centro 60')
  } else {
    registro.info('Contrato dimensional', `Migración 120 pendiente (lado actual ${lado})`,
      'la auditoría usará 120 automáticamente cuando plano.js exporte LADO_LOGICO=120')
  }

  const backend = ladoBackend()
  if (backend != null && backend !== lado) {
    registro.warn('Contrato dimensional', `Backend acepta 0..${backend}; frontend usa 0..${lado}`,
      'mantener una sola fuente de verdad dimensional', { fuente: 'Backend/agente/serializers.py:48-54' })
  } else if (backend != null) {
    registro.ok('Contrato dimensional', `Backend y frontend coinciden en 0..${lado}`)
  }
}

function auditarSlots(registro, contexto) {
  const { lado } = contexto
  const zonaTrabajo = datos.ZONAS.find((zona) => zona.id === 'trabajo')
  const zonaDormitorio = datos.ZONAS.find((zona) => zona.id === 'dormitorio')

  if (datos.CAPACIDAD_SLOTS === 18) registro.ok('Slots y layout', 'Capacidad 18', 'CAPACIDAD_SLOTS = 18')
  else registro.fail('Slots y layout', `Capacidad ${datos.CAPACIDAD_SLOTS}`, 'se esperaban 18 slots')

  const escritorios = Array.from({ length: 18 }, (_, i) => ({
    slot: i, zona: 'trabajo', ...datos.escritorioEnPosicion(i, 18),
  }))
  const camas = Array.from({ length: 18 }, (_, i) => {
    const cama = datos.camaEnPosicion(i, 18)
    return { slot: i, zona: 'dormitorio', ...cama }
  })

  const revisarDuplicados = (lista, etiqueta, fuente) => {
    const vistos = new Map()
    for (const punto of lista) {
      const clave = clavePunto(punto)
      if (vistos.has(clave)) {
        registro.fail('Slots y layout', `${etiqueta} duplicado en slot ${punto.slot} y ${vistos.get(clave)}`,
          `misma posición (${clave})`, { fuente })
      } else {
        vistos.set(clave, punto.slot)
      }
    }
  }
  revisarDuplicados(escritorios, 'Escritorio', 'datos.js:167-181 (layoutCompacto/escritorioEnPosicion)')
  revisarDuplicados(camas, 'Cama', 'datos.js:183-199 (camaEnPosicion)')

  let escritoriosFuera = 0
  let avisosRectEscritorio = 0
  for (const escritorio of escritorios) {
    if (!dentro(escritorio, zonaTrabajo)) {
      escritoriosFuera += 1
      registro.fail('Slots y layout', `Escritorio ${escritorio.slot} fuera de trabajo`,
        `(${red(escritorio.x)}, ${red(escritorio.y)})`, { fuente: 'datos.js:179-181' })
    }
    if (!rectDentro(ruta.rectEscritorio(escritorio), zonaTrabajo)) {
      avisosRectEscritorio += 1
    }
    if (escritorio.x < 0 || escritorio.x > lado || escritorio.y < 0 || escritorio.y > lado) {
      registro.fail('Slots y layout', `Escritorio ${escritorio.slot} fuera de 0..${lado}`,
        `(${red(escritorio.x)}, ${red(escritorio.y)})`)
    }
  }
  if (!escritoriosFuera) registro.ok('Slots y layout', '18 escritorios en la zona de trabajo', 'sin duplicados')
  if (avisosRectEscritorio) {
    registro.warn('Slots y layout', `${avisosRectEscritorio} rectángulos de escritorio se salen de la zona`,
      'el rectángulo de colisión es más ancho que el mueble; revisar el margen del borde derecho',
      { fuente: 'ruta.js:62 (rectEscritorio), datos.js:12 (zona trabajo)' })
  }

  let camasFuera = 0
  let actoresFuera = 0
  for (const cama of camas) {
    if (!dentro(cama, zonaDormitorio)) {
      camasFuera += 1
      registro.fail('Slots y layout', `Cama ${cama.slot} fuera del dormitorio`,
        `base (${red(cama.x)}, ${red(cama.y)})`, { fuente: 'datos.js:183-199 (camaEnPosicion)' })
    }
    const actor = { x: cama.actorX ?? cama.x, y: cama.actorY ?? cama.y }
    if (!dentro(actor, zonaDormitorio)) {
      actoresFuera += 1
      registro.fail('Slots y layout', `Cama ${cama.slot}: posición del monito fuera del dormitorio`,
        `actor (${red(actor.x)}, ${red(actor.y)}); la cama 16–18 se sale del borde inferior`,
        { fuente: 'datos.js:183-199 (camaEnPosicion/actorY), datos.js:13 (zona dormitorio)' })
    }
    const rect = ruta.rectCama(cama)
    if (!rectDentro(rect, zonaDormitorio)) {
      registro.fail('Slots y layout', `Cama ${cama.slot}: mueble fuera del dormitorio`,
        `rect [${rect.map((n) => red(n)).join(', ')}]`, { fuente: 'ruta.js:72-84 (rectCama)' })
    }
  }
  if (!camasFuera && !actoresFuera) registro.ok('Slots y layout', '18 camas dentro del dormitorio', 'sin duplicados')

  const camas18 = datos.camasPara(18)
  if (camas18.length === 18) registro.ok('Slots y layout', 'camasPara(18) devuelve 18')
  else registro.fail('Slots y layout', `camasPara(18) devuelve ${camas18.length}`, '', { fuente: 'datos.js:207-210' })

  const porSlots = datos.camasParaSlots(Array.from({ length: 18 }, (_, i) => i))
  if (porSlots.length === 18 && porSlots.every((cama, i) => cama.slot === i)) {
    registro.ok('Slots y layout', 'camasParaSlots(0..17) conserva los 18 slots')
  } else {
    registro.fail('Slots y layout', 'camasParaSlots(0..17) no conserva los slots', '', { fuente: 'datos.js:202-205' })
  }

  for (let i = 0; i < 18; i++) {
    const directa = datos.camaParaSlot(i)
    if (clavePunto(directa) !== clavePunto(camas[i])) {
      registro.fail('Slots y layout', `camaParaSlot(${i}) no coincide con camaEnPosicion(${i}, 18)`,
        `${clavePunto(directa)} contra ${clavePunto(camas[i])}`, { fuente: 'datos.js:213-215' })
      break
    }
  }

  const integrantes = Array.from({ length: 18 }, (_, i) => ({
    id: i + 1, nombre: `Persona ${i + 1}`, rol: 'integrante', escritorio_slot: i, cama_slot: i,
  }))
  const agentes = datos.crearAgentes(integrantes)
  const posiciones = new Set(agentes.map((agente) => clavePunto(agente)))
  if (agentes.length === 18 && posiciones.size === 18) {
    registro.ok('Slots y layout', 'crearAgentes(18) asigna 18 escritorios únicos')
  } else {
    registro.fail('Slots y layout', `crearAgentes(18) devuelve ${agentes.length} agentes y ${posiciones.size} posiciones`,
      '', { fuente: 'datos.js:571-596' })
  }
  const slotsMalos = agentes.filter((agente, i) => agente.escritorioSlot !== i || agente.camaSlot !== i)
  if (slotsMalos.length) {
    registro.fail('Slots y layout', `${slotsMalos.length} agentes no conservan su slot`, '', { fuente: 'datos.js:571-596' })
  }

  const diecinueve = datos.crearAgentes([...integrantes, {
    id: 19, nombre: 'Persona 19', rol: 'integrante', escritorio_slot: 18, cama_slot: 18,
  }])
  if (diecinueve.length > 18) {
    registro.warn('Slots y layout', 'crearAgentes(19) crea un 19.º escritorio',
      'el backend debe impedir 19 integrantes; el frontend no recorta la lista',
      { fuente: 'datos.js:571-596 (crearAgentes), datos.js:158 (CAPACIDAD_SLOTS)' })
  }
  if (datos.camasPara(19).length !== 18) {
    registro.fail('Slots y layout', 'camasPara(19) no se limita a 18', '', { fuente: 'datos.js:207-210' })
  }

  const camasInvalidas = datos.camasParaSlots([18])
  if (camasInvalidas.some((cama) => cama.slot === 18)) {
    registro.warn('Slots y layout', 'camasParaSlots acepta el slot 18',
      'el contrato dice 0..17; validar en backend antes de dibujar', { fuente: 'datos.js:202-205' })
  }
}

function auditarDestinos(registro, contexto) {
  const zonas = new Map(datos.ZONAS.map((zona) => [zona.id, zona]))
  const { lado, rejNormal } = contexto

  let total = 0
  const todos = new Map()
  for (const [grupo, puntos] of Object.entries(datos.DESTINOS)) {
    const zona = zonas.get(ZONA_DE_DESTINO[grupo] ?? grupo)
    if (!zona) {
      registro.warn('DESTINOS', `Grupo ${grupo} sin zona conocida`,
        'añadir la zona a ZONA_DE_DESTINO o corregir el id', { fuente: 'datos.js:220-266, datos.js:8-18' })
    }
    for (let i = 0; i < puntos.length; i++) {
      const punto = puntos[i]
      total += 1
      const etiqueta = `DESTINOS.${grupo}[${i}] (${red(punto.x)}, ${red(punto.y)})`
      if (!Number.isFinite(punto.x) || !Number.isFinite(punto.y)) {
        registro.fail('DESTINOS', `${etiqueta} sin coordenadas finitas`, '', { fuente: 'datos.js:220-266' })
        continue
      }
      if (punto.x < 0 || punto.x > lado || punto.y < 0 || punto.y > lado) {
        registro.fail('DESTINOS', `${etiqueta} fuera de 0..${lado}`, '', { fuente: 'datos.js:220-266' })
      }
      if (zona && !dentro(punto, zona)) {
        registro.fail('DESTINOS', `${etiqueta} fuera de la zona ${zona.id}`,
          `zona [${zona.x}, ${zona.y}, ${zona.x + zona.w}, ${zona.y + zona.h}]`, { fuente: 'datos.js:220-266' })
      }
      if (!punto.pose) registro.warn('DESTINOS', `${etiqueta} sin pose`, '', { fuente: 'datos.js:220-266' })
      if (punto.asiento != null && !Number.isFinite(punto.asiento)) {
        registro.fail('DESTINOS', `${etiqueta} con asiento no numérico`, '', { fuente: 'datos.js:220-266' })
      }
      if (punto.asiento == null) {
        const rects = [...datos.OBSTACULOS.map((rect, j) => [`OBSTACULOS[${j}]`, rect]),
          ...datos.OBSTACULOS_FIESTA.map((rect, j) => [`OBSTACULOS_FIESTA[${j}]`, rect])]
        for (const [nombre, rect] of rects) {
          if (dentroRect(punto, rect)) {
            registro.fail('DESTINOS', `${etiqueta} dentro de ${nombre}`,
              `rect [${rect.map((n) => red(n)).join(', ')}]`, { fuente: 'datos.js:358-392' })
          }
        }
      }
      const clave = clavePunto(punto)
      if (todos.has(clave)) {
        registro.warn('DESTINOS', `${etiqueta} comparte coordenada con ${todos.get(clave)}`, '', { fuente: 'datos.js:220-266' })
      } else {
        todos.set(clave, etiqueta)
      }
    }
  }

  if (total) registro.ok('DESTINOS', `${total} destinos revisados`, 'coordenadas, zona, pose y colisiones de pie')

  const destinosBloqueados = [...new Set([...todos.values()])].filter((etiqueta) => {
    const coincidencia = etiqueta.match(/\(([-\d.]+), ([-\d.]+)\)$/)
    if (!coincidencia) return false
    return !ruta.estaLibre(rejNormal, Number(coincidencia[1]), Number(coincidencia[2]))
  })
  if (destinosBloqueados.length) {
    registro.info('DESTINOS', `${destinosBloqueados.length} destinos caen en una celda inflada`,
      'puede ser normal en asientos; las rutas comprueban su punto de acceso')
  }
}

function auditarFiesta(registro, contexto) {
  const { lado, rejFiesta } = contexto
  const zonaPatio = datos.ZONAS.find((zona) => zona.id === 'patio')
  const claves = new Set()
  const coordenadas = new Set()
  let fallos = 0
  let solapamientosFiesta = 0
  const ejemplosFiesta = []

  if (datos.PUNTOS_FIESTA.length === 22) {
    registro.ok('Fiesta', 'PUNTOS_FIESTA tiene 22 puntos', '8 asientos + 11 de baile + 3 de pie')
  } else {
    registro.fail('Fiesta', `PUNTOS_FIESTA tiene ${datos.PUNTOS_FIESTA.length} puntos`, 'el plano pide 22',
      { fuente: 'datos.js:281-295' })
  }

  const baile = datos.PUNTOS_FIESTA.filter((punto) => punto.actividad === 'baila')
  const asientos = datos.PUNTOS_FIESTA.filter((punto) => punto.sillon)
  if (baile.length !== 11 || asientos.length !== 8 || datos.PUNTOS_BAILE.length !== 11) {
    fallos += 1
    registro.fail('Fiesta', 'La fiesta no tiene 8 asientos + 11 de baile',
      `asientos ${asientos.length}, baile ${baile.length}, PUNTOS_BAILE ${datos.PUNTOS_BAILE.length}`,
      { fuente: 'datos.js:351-384' })
  }
  const celdas = new Set()
  for (const [i, celda] of datos.PISTA_CELDAS.entries()) {
    celdas.add(`${celda.fila}:${celda.columna}`)
    const punto = datos.PUNTOS_BAILE[i]
    const esperado = {
      x: datos.PISTA.x + (celda.columna + 0.5) * (datos.PISTA.w / 4),
      y: datos.PISTA.y + (celda.fila + 0.5) * (datos.PISTA.h / 3),
    }
    if (celda.fila < 0 || celda.fila > 2 || celda.columna < 0 || celda.columna > 3
        || !punto || Math.hypot(punto.x - esperado.x, punto.y - esperado.y) > 0.001) {
      fallos += 1
      registro.fail('Fiesta', `La celda de baile ${i + 1} no coincide con la rejilla 4 × 3`,
        `fila ${celda.fila}, columna ${celda.columna}`, { fuente: 'datos.js:351-361' })
    }
  }
  if (celdas.size !== 11 || celdas.has('2:3')) {
    fallos += 1
    registro.fail('Fiesta', 'La rejilla de baile debe tener 11 celdas y dejar libre la inferior derecha',
      `${celdas.size} celdas; inferior derecha ${celdas.has('2:3') ? 'ocupada' : 'libre'}`,
      { fuente: 'datos.js:351-353' })
  }
  const [mesaX, mesaY] = datos.MESA_BOCADILLOS
  if (mesaX >= datos.PISTA.x && mesaX <= datos.PISTA.x + datos.PISTA.w
      && mesaY >= datos.PISTA.y && mesaY <= datos.PISTA.y + datos.PISTA.h) {
    fallos += 1
    registro.fail('Fiesta', 'La mesa de postres quedó dentro de la pista',
      `(${red(mesaX)}, ${red(mesaY)})`, { fuente: 'datos.js:348' })
  }

  for (const punto of datos.PUNTOS_FIESTA) {
    if (!punto.clave) {
      fallos += 1
      registro.fail('Fiesta', 'Punto de fiesta sin clave', `(${red(punto.x)}, ${red(punto.y)})`, { fuente: 'datos.js:281-295' })
      continue
    }
    if (claves.has(punto.clave)) {
      fallos += 1
      registro.fail('Fiesta', `Clave de fiesta duplicada: ${punto.clave}`, '', { fuente: 'datos.js:281-295' })
    }
    claves.add(punto.clave)
    const clave = clavePunto(punto)
    if (coordenadas.has(clave)) {
      fallos += 1
      registro.fail('Fiesta', `Punto de fiesta duplicado en (${clave})`, '', { fuente: 'datos.js:281-295' })
    }
    coordenadas.add(clave)
    if (punto.x < 0 || punto.x > lado || punto.y < 0 || punto.y > lado) {
      fallos += 1
      registro.fail('Fiesta', `${punto.clave} fuera de 0..${lado}`, `(${red(punto.x)}, ${red(punto.y)})`)
    }
    if (!dentro(punto, zonaPatio)) {
      fallos += 1
      registro.fail('Fiesta', `${punto.clave} fuera del patio`, `(${red(punto.x)}, ${red(punto.y)})`,
        { fuente: 'datos.js:15 (zona patio), datos.js:281-295' })
    }
    if (punto.asiento == null) {
      for (let i = 0; i < datos.OBSTACULOS_FIESTA.length; i++) {
        if (dentroRect(punto, datos.OBSTACULOS_FIESTA[i])) {
          fallos += 1
          registro.fail('Fiesta', `${punto.clave} dentro de OBSTACULOS_FIESTA[${i}]`,
            `(${red(punto.x)}, ${red(punto.y)})`, { fuente: 'datos.js:389-392' })
        }
      }
      if (!ruta.estaLibre(rejFiesta, punto.x, punto.y)) {
        registro.warn('Fiesta', `${punto.clave} no está libre en la rejilla de fiesta`,
          'la ruta lo moverá al acceso más cercano', { fuente: 'ruta.js:89-119' })
      }
    }
  }

  if (!fallos) registro.ok('Fiesta', 'PUNTOS_FIESTA dentro de patio, sin claves ni coordenadas duplicadas')

  let min = { d: Infinity }
  const dePie = datos.PUNTOS_FIESTA.filter((punto) => punto.asiento == null)
  for (let i = 0; i < dePie.length; i++) {
    for (let j = i + 1; j < dePie.length; j++) {
      const d = distancia(dePie[i], dePie[j])
      if (d < min.d) min = { d, a: dePie[i].clave, b: dePie[j].clave }
    }
  }
  if (min.d < SEPARACION_MINIMA) {
    registro.fail('Fiesta', `Puntos de fiesta a ${red(min.d)} u`,
      `${min.a} y ${min.b} quedan por debajo de la separación ${SEPARACION_MINIMA}`, { fuente: 'datos.js:281-295' })
  } else if (dePie.length > 1) {
    registro.ok('Fiesta', `Separación mínima de fiesta ${red(min.d)} u`, `${min.a} / ${min.b}`)
  }

  for (const [actividad, puntos] of Object.entries(datos.FIESTA)) {
    for (let i = 0; i < puntos.length; i++) {
      const punto = puntos[i]
      if (!dentro(punto, zonaPatio)) {
        solapamientosFiesta += 1
        ejemplosFiesta.push(`FIESTA.${actividad}[${i}] fuera del patio (${red(punto.x)}, ${red(punto.y)})`)
      }
      if (punto.asiento == null) {
        for (let j = 0; j < datos.OBSTACULOS.length; j++) {
          if (dentroRect(punto, datos.OBSTACULOS[j])) {
            solapamientosFiesta += 1
            ejemplosFiesta.push(`FIESTA.${actividad}[${i}] (${red(punto.x)}, ${red(punto.y)}) dentro de OBSTACULOS[${j}]`)
          }
        }
        for (let j = 0; j < datos.OBSTACULOS_FIESTA.length; j++) {
          if (dentroRect(punto, datos.OBSTACULOS_FIESTA[j])) {
            solapamientosFiesta += 1
            ejemplosFiesta.push(`FIESTA.${actividad}[${i}] (${red(punto.x)}, ${red(punto.y)}) dentro de OBSTACULOS_FIESTA[${j}]`)
          }
        }
      }
    }
  }
  if (solapamientosFiesta) {
    registro.warn('Fiesta', `FIESTA: ${solapamientosFiesta} solapamientos con obstáculos`,
      'el motor actual usa PUNTOS_FIESTA; revisar si FIESTA se reactiva',
      { fuente: 'datos.js:297-310', ejemplos: ejemplosFiesta.slice(0, MAX_EJEMPLOS) })
  } else {
    registro.ok('Fiesta', 'FIESTA sin solapamientos con obstáculos')
  }
}

function auditarJuegos(registro, contexto) {
  const { lado, rejNormal } = contexto
  const zonaJuegos = datos.ZONAS.find((zona) => zona.id === 'juegos')
  const mesas = {
    futbolito: [datos.FUTBOLITO.x - 3.2, datos.FUTBOLITO.y - 1.8, datos.FUTBOLITO.x + 3.2, datos.FUTBOLITO.y + 1.8],
    pingpong: [datos.PINGPONG.x - datos.PINGPONG.largo / 2, datos.PINGPONG.y - datos.PINGPONG.ancho / 2,
      datos.PINGPONG.x + datos.PINGPONG.largo / 2, datos.PINGPONG.y + datos.PINGPONG.ancho / 2],
    hockey: [datos.HOCKEY.x - datos.HOCKEY.largo / 2, datos.HOCKEY.y - datos.HOCKEY.ancho / 2,
      datos.HOCKEY.x + datos.HOCKEY.largo / 2, datos.HOCKEY.y + datos.HOCKEY.ancho / 2],
    billar: [datos.BILLAR.x - datos.BILLAR.largo / 2, datos.BILLAR.y - datos.BILLAR.ancho / 2,
      datos.BILLAR.x + datos.BILLAR.largo / 2, datos.BILLAR.y + datos.BILLAR.ancho / 2],
  }
  let fallos = 0
  for (const [juego, datosJuego] of Object.entries(datos.JUEGOS)) {
    if (datosJuego.lados.length !== 2) {
      fallos += 1
      registro.fail('Juegos', `${juego} no tiene dos lados`, '', { fuente: 'datos.js:125-146' })
    }
    for (let i = 0; i < datosJuego.lados.length; i++) {
      const punto = datosJuego.lados[i]
      if (punto.x < 0 || punto.x > lado || punto.y < 0 || punto.y > lado) {
        fallos += 1
        registro.fail('Juegos', `${juego}[${i}] fuera de 0..${lado}`, `(${red(punto.x)}, ${red(punto.y)})`)
      }
      if (!dentro(punto, zonaJuegos)) {
        fallos += 1
        registro.fail('Juegos', `${juego}[${i}] fuera de la sala de juegos`, `(${red(punto.x)}, ${red(punto.y)})`,
          { fuente: 'datos.js:17 (zona juegos), datos.js:125-146' })
      }
      if (dentroRect(punto, mesas[juego])) {
        fallos += 1
        registro.fail('Juegos', `${juego}[${i}] dentro de su mesa`, `(${red(punto.x)}, ${red(punto.y)})`,
          { fuente: 'datos.js:121-146, datos.js:373-379' })
      }
      if (!ruta.estaLibre(rejNormal, punto.x, punto.y)) {
        fallos += 1
        registro.fail('Juegos', `${juego}[${i}] no está libre en la rejilla`, `(${red(punto.x)}, ${red(punto.y)})`,
          { fuente: 'ruta.js:89-119' })
      }
    }
  }
  if (!fallos) registro.ok('Juegos', '8 lados de juego dentro de la zona y libres')
}

function validarMueble(registro, lado, categoria, etiqueta, punto, zona, fuente, { estricto = true } = {}) {
  let bien = true
  if (!Number.isFinite(punto.x) || !Number.isFinite(punto.y)) {
    registro.fail(categoria, `${etiqueta} sin coordenadas finitas`, '', { fuente })
    return false
  }
  if (punto.x < 0 || punto.x > lado || punto.y < 0 || punto.y > lado) {
    registro.fail(categoria, `${etiqueta} fuera de 0..${lado}`, `(${red(punto.x)}, ${red(punto.y)})`, { fuente })
    bien = false
  }
  if (zona && !dentro(punto, zona)) {
    const nivel = estricto ? 'fail' : 'warn'
    registro.add(nivel, categoria, `${etiqueta} fuera de ${zona.id}`, `(${red(punto.x)}, ${red(punto.y)})`, { fuente })
    bien = false
  }
  return bien
}

function auditarMobiliario(registro, contexto) {
  const { lado } = contexto
  const zonas = new Map(datos.ZONAS.map((zona) => [zona.id, zona]))
  const grupos = [
    ['Sillas de cafetería', datos.SILLAS_CAFE, 'cafeteria', 'datos.js:55-60'],
    ['Sillones de cafetería', datos.SILLONES_CAFE, 'cafeteria', 'datos.js:61-66'],
    ['Bancos de barra', datos.BANCOS_BARRA, 'cafeteria', 'datos.js:67-70'],
    ['Sillas de juntas', datos.SILLAS_JUNTAS, 'juntas', 'datos.js:316-319'],
    ['Sillones de lectura', datos.SILLONES_LECTURA, 'lectura', 'datos.js:104-108'],
    ['Sofás del patio', datos.BANCAS_PATIO, 'patio', 'datos.js:78-83'],
    ['Asientos de sofá', datos.SOFA_ASIENTOS, 'patio', 'datos.js:85-97'],
    ['Máquinas', datos.MAQUINAS, 'lectura', 'datos.js:112-115'],
  ]
  for (const [etiqueta, lista, zonaId, fuente] of grupos) {
    const zona = zonas.get(zonaId)
    let fuera = 0
    for (let i = 0; i < lista.length; i++) {
      const punto = lista[i]
      if (!validarMueble(registro, lado, 'Mobiliario', `${etiqueta}[${i}]`, punto, zona, fuente, { estricto: false })) fuera += 1
    }
    if (!fuera) registro.ok('Mobiliario', `${etiqueta}: ${lista.length} dentro de ${zonaId}`)
  }

  const librerosFuera = datos.LIBREROS.filter((librero) => !dentro(librero, zonas.get('lectura')))
  if (librerosFuera.length) {
    registro.warn('Mobiliario', `${librerosFuera.length} libreros con centro fuera de lectura`,
      'están contra el muro (y=1.5) y la zona empieza en y=2; el frente de lectura sí queda dentro',
      { fuente: 'datos.js:99-103, datos.js:10 (zona lectura)' })
  } else {
    registro.ok('Mobiliario', 'Libreros dentro de lectura')
  }

  const sofaLectura = { x: datos.SOFA_LECTURA.x, y: datos.SOFA_LECTURA.y }
  validarMueble(registro, lado, 'Mobiliario', 'Sofá de lectura', sofaLectura, zonas.get('lectura'), 'datos.js:104-108')
  if (!datos.MAQUINAS.every((maquina) => Number.isFinite(maquina.x) && Number.isFinite(maquina.y))) {
    registro.fail('Mobiliario', 'Máquina sin coordenadas', '', { fuente: 'datos.js:112-115' })
  }
  for (const [id, lugar] of Object.entries(datos.LUGARES_MAQUINA)) {
    validarMueble(registro, lado, 'Mobiliario', `Lugar de máquina ${id}`, lugar, zonas.get('lectura'), 'datos.js:116-118')
    if (!ruta.estaLibre(contexto.rejNormal, lugar.x, lugar.y)) {
      registro.fail('Mobiliario', `Lugar de máquina ${id} bloqueado`,
        `punto de uso (${red(lugar.x)}, ${red(lugar.y)})`, { fuente: 'datos.js:116-118, ruta.js:89-119' })
    }
  }
  const frentesBloqueados = []
  for (let i = 0; i < datos.LUGARES_LIBRERO.length; i++) {
    const lugar = datos.LUGARES_LIBRERO[i]
    validarMueble(registro, lado, 'Mobiliario', `Frente de librero ${i}`, lugar, zonas.get('lectura'), 'datos.js:103, 268-269')
    if (!ruta.estaLibre(contexto.rejNormal, lugar.x, lugar.y)) {
      const acceso = ruta.puntoLlegada(contexto.rejNormal, lugar.x, lugar.y)
      frentesBloqueados.push(`librero ${i} (${red(lugar.x)}, ${red(lugar.y)}) → acceso (${red(acceso.x)}, ${red(acceso.y)})`)
    }
  }
  if (frentesBloqueados.length) {
    registro.warn('Mobiliario', `${frentesBloqueados.length} frentes de librero en celda inflada`,
      'la ruta termina en el acceso más cercano; revisar la distancia al mueble',
      { fuente: 'datos.js:99-103, ruta.js:171-178', ejemplos: frentesBloqueados })
  } else {
    registro.ok('Mobiliario', 'Frentes de librero libres en la rejilla')
  }

  const mesas = [...datos.MESAS_CAFE.map(([x, y], i) => [`Mesa de cafetería ${i}`, { x, y }]),
    [`Mesa de lectura`, { x: datos.MESA_LECTURA[0], y: datos.MESA_LECTURA[1] }]]
  for (const [etiqueta, punto] of mesas) {
    const zona = etiqueta.includes('cafetería') ? zonas.get('cafeteria') : zonas.get('lectura')
    validarMueble(registro, lado, 'Mobiliario', etiqueta, punto, zona, 'datos.js:54, 108')
  }
}

function auditarNpc(registro, contexto) {
  const zonas = new Map(datos.ZONAS.map((zona) => [zona.id, zona]))
  const { lado, rejNormal, rejFiesta } = contexto
  const zonaDeMascota = (mascota) => {
    for (const [id, zona] of zonas) if (dentro(mascota, zona)) return id
    return 'patio'
  }
  const zonaDormidero = { lectura: 'lectura', ventana: 'juegos', sillones: 'recepcion', recreativa: 'patio' }
  const npc = [
    ['Recepcionista', datos.RECEPCIONISTA, 'recepcion', 'datos.js:149', rejNormal],
    ['Payaso', datos.PAYASO, 'patio', 'datos.js:274', rejFiesta],
    ['Tiburón', datos.TIBURON, 'patio', 'datos.js:275', rejFiesta],
    ['Dinosaurio', datos.DINOSAURIO, 'patio', 'datos.js:276', rejFiesta],
    ...datos.MASCOTAS.map((mascota) => [`Mascota ${mascota.nombre}`, mascota, zonaDeMascota(mascota),
      'datos.js:483-494', rejNormal]),
    ...datos.DORMIDEROS_MASCOTA.map((dormidero, i) => [`Dormidero ${i}`, dormidero,
      zonaDormidero[dormidero.zona] ?? dormidero.zona, 'datos.js:496-507', rejNormal]),
  ]
  let fallos = 0
  const bloqueados = []
  for (const [etiqueta, punto, zonaId, fuente, rejilla] of npc) {
    if (!Number.isFinite(punto.x) || !Number.isFinite(punto.y)
      || punto.x < 0 || punto.x > lado || punto.y < 0 || punto.y > lado) {
      fallos += 1
      registro.fail('NPC', `${etiqueta} fuera de 0..${lado}`, `(${red(punto.x)}, ${red(punto.y)})`, { fuente })
      continue
    }
    const zona = zonas.get(zonaId)
    if (zona && !dentro(punto, zona)) {
      fallos += 1
      registro.fail('NPC', `${etiqueta} fuera de ${zonaId}`, `(${red(punto.x)}, ${red(punto.y)})`, { fuente })
    }
    if (!ruta.estaLibre(rejilla, punto.x, punto.y)) {
      bloqueados.push(`${etiqueta} (${red(punto.x)}, ${red(punto.y)})`)
    }
  }
  if (bloqueados.length) {
    registro.warn('NPC', `${bloqueados.length} anclas/dormideros caen en celdas bloqueadas`,
      'puntoLlegada los mueve al caminar; revisar si el punto visual coincide con el mueble',
      { fuente: 'npc.js:25-42', ejemplos: bloqueados.slice(0, MAX_EJEMPLOS) })
  }
  if (!fallos) registro.ok('NPC', `${npc.length} anclas y dormideros dentro de sus zonas`)
}

function construirAsientos() {
  const asientos = []
  const vistos = new Set()
  const agregar = (id, zona, punto) => {
    const clave = clavePunto(punto)
    if (vistos.has(clave)) return
    vistos.add(clave)
    asientos.push({
      id, tipo: 'asiento', zona, x: punto.x, y: punto.y, pose: punto.pose, mira: punto.mira,
      asiento: punto.asiento, sillon: Boolean(punto.sillon), acceso: punto.acceso,
      toleranciaInicio: 2.5,
    })
  }
  for (const [grupo, puntos] of Object.entries(datos.DESTINOS)) {
    const zona = ZONA_DE_DESTINO[grupo] ?? grupo
    for (let i = 0; i < puntos.length; i++) {
      if (puntos[i].asiento != null) agregar(`destino:${grupo}:${i}`, zona, puntos[i])
    }
  }
  datos.SILLAS_JUNTAS.forEach((punto, i) => agregar(`juntas:${i}`, 'juntas', {
    ...punto, pose: 'sentado', asiento: datos.ALTO_JUNTAS,
  }))
  datos.SOFA_ASIENTOS.forEach((punto, i) => agregar(`fiesta:sillon:${i}`, 'patio', punto))
  return asientos
}

function construirOrigenes(contexto) {
  const { lado } = contexto
  const origenes = []
  for (let i = 0; i < 18; i++) {
    const escritorio = datos.escritorioEnPosicion(i, 18)
    origenes.push({
      id: `escritorio:${i}`, tipo: 'escritorio', zona: 'trabajo', x: escritorio.x, y: escritorio.y, toleranciaInicio: 2.5,
    })
    const cama = datos.camaEnPosicion(i, 18)
    origenes.push({
      id: `cama:${i}`, tipo: 'cama', zona: 'dormitorio', x: cama.actorX ?? cama.x, y: cama.actorY ?? cama.y,
      pose: 'acostado', asiento: datos.ALTO_CAMA, toleranciaInicio: 3.5,
    })
  }
  for (const asiento of construirAsientos()) {
    if (asiento.x >= 0 && asiento.x <= lado && asiento.y >= 0 && asiento.y <= lado) origenes.push(asiento)
  }
  for (const [juego, datosJuego] of Object.entries(datos.JUEGOS)) {
    datosJuego.lados.forEach((punto, i) => {
      origenes.push({
        id: `juego:${juego}:${i}`, tipo: 'juego', zona: 'juegos', x: punto.x, y: punto.y, toleranciaInicio: TOL,
      })
    })
  }
  return origenes
}

function destinoRepresentativo() {
  const buscar = (lista, filtro, respaldo = 0) => lista.find(filtro) ?? lista[respaldo]
  const destinos = []
  const agregar = (id, grupo, zona, punto) => {
    destinos.push({ id, grupo, zona, ...punto })
  }
  agregar('cafeteria:banco', 'cafeteria', 'cafeteria', buscar(datos.DESTINOS.cafeteria, (p) => p.asiento && !p.sillon))
  agregar('cafeteria:sillon', 'cafeteria', 'cafeteria', buscar(datos.DESTINOS.cafeteria, (p) => p.sillon))
  agregar('cafeteria:refri', 'cafeteria', 'cafeteria', buscar(datos.DESTINOS.cafeteria, (p) => p.uso === 'refri'))
  agregar('cafeteria:cafetera', 'cafeteria', 'cafeteria', buscar(datos.DESTINOS.cafeteria, (p) => p.uso === 'cafetera'))
  agregar('lectura:librero', 'lectura', 'lectura', datos.LUGARES_LIBRERO[0])
  agregar('lectura:sillon', 'lectura', 'lectura', buscar(datos.DESTINOS.lectura, (p) => p.sillon))
  agregar('lectura:maquina', 'lectura', 'lectura', datos.LUGARES_MAQUINA.soda)
  agregar('patio:pie', 'recreativa', 'patio', buscar(datos.DESTINOS.recreativa, (p) => p.asiento == null))
  agregar('patio:sofa', 'recreativa', 'patio', buscar(datos.DESTINOS.recreativa, (p) => p.sillon))
  agregar('juntas:silla', 'juntas', 'juntas', {
    ...datos.SILLAS_JUNTAS[0], pose: 'sentado', asiento: datos.ALTO_JUNTAS, zona: 'juntas',
  })
  agregar('juegos:futbolito', 'juegos', 'juegos', {
    ...datos.JUEGOS.futbolito.lados[0], pose: datos.JUEGOS.futbolito.pose,
  })
  agregar('juegos:ventana', 'juegos', 'juegos', buscar(datos.DESTINOS.ventana, (p) => p.asiento != null))
  agregar('recepcion:pie', 'recepcion', 'recepcion', datos.DESTINOS.recepcion[0])
  agregar('fiesta:pista', 'fiesta', 'fiesta', datos.PUNTOS_FIESTA.find((p) => p.actividad === 'baila'))
  agregar('fiesta:sofa', 'fiesta', 'fiesta', datos.PUNTOS_FIESTA.find((p) => p.sillon))
  const cama = datos.camaEnPosicion(0, 18)
  agregar('dormitorio:cama', 'dormitorio', 'dormitorio', {
    x: cama.actorX ?? cama.x, y: cama.actorY ?? cama.y, pose: 'acostado', asiento: datos.ALTO_CAMA,
  })
  return destinos
}

function accesoDe(punto) {
  if (punto.acceso) return punto.acceso
  if (!punto.sillon || !Number.isFinite(punto.mira)) return null
  return { x: punto.x + Math.sin(punto.mira) * ACCESO_SILLON, y: punto.y + Math.cos(punto.mira) * ACCESO_SILLON }
}

function rejillaParaRuta(origen, destino, contexto) {
  if (destino.zona === 'fiesta' || origen.zona === 'fiesta') return contexto.rejFiesta
  if (datos.enPatio(origen) || datos.enPatio(destino)) return contexto.rejNormal
  return contexto.rejSinPatio
}

// Muestreo fino adicional al DDA de rutaLibre: comprueba el centro de cada celda a pasos de 0.25 u.
function rutaMuestreadaLibre(rejilla, puntos, paso = 0.25) {
  for (let i = 1; i < puntos.length; i++) {
    const a = puntos[i - 1]
    const b = puntos[i]
    const tramos = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / paso))
    for (let k = 0; k <= tramos; k++) {
      const t = k / tramos
      if (!ruta.estaLibre(rejilla, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false
    }
  }
  return puntos.length > 0
}

function ejemploRuta(origen, destino, datosRuta) {
  return `${origen.id} (${red(origen.x)}, ${red(origen.y)}) → ${destino.id} `
    + `(${red(destino.x)}, ${red(destino.y)}): inicio ${red(datosRuta.inicioDist)}, `
    + `finAcceso ${red(datosRuta.finDist)}, finAsiento ${red(datosRuta.finDestinoDist)}, `
    + `fin (${red(datosRuta.finX)}, ${red(datosRuta.finY)}), ${datosRuta.puntos} pts`
}

const MOTIVOS_ORIGEN = new Set(['sinRuta', 'rutaNoLibre', 'inicioLejos', 'sinAccesoSalida'])
const MOTIVOS_DESTINO = new Set(['finNoAcceso', 'finLejos', 'sinAccesoLlegada', 'accesoBloqueado'])

function auditarRutas(registro, contexto) {
  const origenes = construirOrigenes(contexto)
  const destinos = destinoRepresentativo()
  const motivos = {
    sinRuta: 0, rutaNoLibre: 0, inicioLejos: 0, finNoAcceso: 0, finLejos: 0,
    sinAccesoSalida: 0, sinAccesoLlegada: 0, accesoBloqueado: 0, cruceExtremos: 0,
  }
  const ejemplos = Object.fromEntries(Object.keys(motivos).map((motivo) => [motivo, []]))
  const porOrigen = {}
  const porDestino = {}
  const fallos = []
  const origenesSinRuta = new Set()

  const sumar = (mapa, clave, campo) => {
    mapa[clave] ??= { total: 0, fallos: 0 }
    mapa[clave].total += 1
    if (campo) mapa[clave].fallos += 1
  }

  for (const origen of origenes) {
    for (const destino of destinos) {
      const rejilla = rejillaParaRuta(origen, destino, contexto)
      // La simulación usa rutaHastaDestino: conserva el inicio real y, si el destino es asiento/cama y llega,
      // añade el punto exacto. La auditoría debe probar esa misma función, no el recorte de buscarRuta.
      const { ruta: puntos, completa } = ruta.rutaHastaDestino(rejilla, origen, destino)
      const fin = puntos[puntos.length - 1] ?? origen
      const esAsiento = destino.asiento != null || destino.pose === 'acostado'
      const salida = { x: origen.x, y: origen.y }
      const inicioDist = distancia(puntos[0] ?? salida, salida)
      const finDestinoDist = distancia(fin, destino)
      const finDist = esAsiento ? finDestinoDist : 0
      const hayRuta = puntos.length > 1 || (origen.x === destino.x && origen.y === destino.y)
      const metro = {
        inicioDist, finDist, finDestinoDist, completa, puntos: puntos.length,
        inicioRealDist: inicioDist,
        finAsientoDist: finDestinoDist,
        finX: fin.x, finY: fin.y,
      }
      const propios = []
      if (!hayRuta) {
        propios.push('sinRuta')
        origenesSinRuta.add(origen.id)
      }
      if (!completa) propios.push('finNoAcceso')
      // El primer punto es el asiento/cama real (bloqueado a propósito) y el último puede entrar al mueble;
      // se valida el pasillo entre ambos, que es lo que realmente recorre el monito.
      const desdePasillo = 1
      const hastaPasillo = esAsiento && puntos.length > 2 ? -1 : undefined
      const rutaPasillo = puntos.length > 2 ? puntos.slice(desdePasillo, hastaPasillo) : []
      if (rutaPasillo.length && (!ruta.rutaLibre(rejilla, rutaPasillo)
        || !rutaMuestreadaLibre(rejilla, rutaPasillo))) propios.push('rutaNoLibre')
      if (inicioDist > TOL) propios.push('inicioLejos')
      if (esAsiento && completa && finDestinoDist > TOL) propios.push('finLejos')
      for (const motivo of propios) {
        motivos[motivo] += 1
        if (ejemplos[motivo].length < MAX_EJEMPLOS) ejemplos[motivo].push(ejemploRuta(origen, destino, metro))
      }
      const motivosOrigen = propios.filter((motivo) => MOTIVOS_ORIGEN.has(motivo))
      const motivosDestino = propios.filter((motivo) => MOTIVOS_DESTINO.has(motivo))
      if (propios.length) {
        fallos.push({
          origen: origen.id, tipo: origen.tipo, destino: destino.id, motivos: propios,
          motivosOrigen, motivosDestino, ...metro,
        })
      }
      sumar(porOrigen, origen.tipo, motivosOrigen.length > 0)
      sumar(porDestino, destino.grupo, motivosDestino.length > 0)
    }
  }

  const total = origenes.length * destinos.length
  registro.info('Rutas', `Matriz ${origenes.length} orígenes × ${destinos.length} destinos = ${total} rutas`,
    `rejillas normal/fiesta/sin patio; ${fallos.length} con fallo y ${total - fallos.length} sin fallo`,
    {
      fallos, porOrigen, porDestino,
      origenes: origenes.map((origen) => ({
        id: origen.id, tipo: origen.tipo, zona: origen.zona, x: origen.x, y: origen.y,
        acceso: origen.acceso ?? null,
      })),
      destinos: destinos.map((destino) => ({
        id: destino.id, grupo: destino.grupo, zona: destino.zona, x: destino.x, y: destino.y,
        acceso: destino.acceso ?? accesoDe(destino),
      })),
    })

  for (const [motivo, cantidad] of Object.entries(motivos)) {
    if (!cantidad) continue
    const etiqueta = ETIQUETA_MOTIVO[motivo]
    const extra = { ejemplos: ejemplos[motivo] }
    if (motivo === 'cruceExtremos') {
      registro.warn('Rutas', `${etiqueta}: ${cantidad} rutas`, 'transición de salida/llegada pendiente', extra)
    } else if (motivo === 'sinAccesoLlegada') {
      registro.fail('Rutas', `${etiqueta}: ${cantidad} rutas`, 'faltan nodos de acceso en los asientos/camas', extra)
    } else {
      registro.fail('Rutas', `${etiqueta}: ${cantidad} rutas`, '', extra)
    }
  }

  if (origenesSinRuta.size) {
    registro.fail('Rutas', `${origenesSinRuta.size} orígenes sin ruta a algún destino`,
      'revisar la rejilla sin patio: el patio inflado y los escritorios pueden encerrar el acceso',
      {
        fuente: 'ruta.js:89-119 (crearRejilla), ruta.js:321-339 (recorte sin ruta), motor.js:650-652',
        ejemplos: [...origenesSinRuta],
      })
  }

  for (const [tipo, resumen] of Object.entries(porOrigen)) {
    if (resumen.fallos) {
      registro.fail('Rutas', `Salida ${tipo}: ${resumen.fallos}/${resumen.total} rutas con fallo`,
        'el inicio se sustituye por una celda libre cercana o falta el acceso', { fuente: 'ruta.js:281-339, motor.js:592-606' })
    } else {
      registro.ok('Rutas', `Salida ${tipo}: ${resumen.total}/${resumen.total} rutas sin fallo`)
    }
  }
  for (const [grupo, resumen] of Object.entries(porDestino)) {
    if (resumen.fallos) {
      registro.fail('Rutas', `Llegada ${grupo}: ${resumen.fallos}/${resumen.total} rutas con fallo`,
        'revisar acceso, asiento y recorte silencioso', { fuente: 'ruta.js:171-178, 281-360' })
    } else {
      registro.ok('Rutas', `Llegada ${grupo}: ${resumen.total}/${resumen.total} rutas sin fallo`)
    }
  }

  if (!fallos.length) registro.ok('Rutas', `Las ${total} rutas pasan`, 'inicio, fin, rutaLibre y acceso')
}

function auditarDistancias(registro, contexto) {
  const dePie = []
  for (const [grupo, puntos] of Object.entries(datos.DESTINOS)) {
    puntos.forEach((punto, i) => {
      if (punto.asiento == null) dePie.push({ id: `${grupo}:${i}`, x: punto.x, y: punto.y })
    })
  }
  for (const [juego, datosJuego] of Object.entries(datos.JUEGOS)) {
    datosJuego.lados.forEach((punto, i) => dePie.push({ id: `juego:${juego}:${i}`, x: punto.x, y: punto.y }))
  }
  let min = { d: Infinity }
  const cercanos = []
  for (let i = 0; i < dePie.length; i++) {
    for (let j = i + 1; j < dePie.length; j++) {
      const d = distancia(dePie[i], dePie[j])
      if (d < min.d) min = { d, a: dePie[i].id, b: dePie[j].id }
      if (d < SEPARACION_MINIMA) cercanos.push({ d, a: dePie[i].id, b: dePie[j].id })
    }
  }
  if (min.d < SEPARACION_MINIMA) {
    registro.fail('Distancias de pie', `Mínimo ${red(min.d)} u entre ${min.a} y ${min.b}`,
      `por debajo de la separación ${SEPARACION_MINIMA}`, {
        fuente: 'motor.js:33-34 (SEPARACION), datos.js:220-266',
        ejemplos: cercanos.slice(0, MAX_EJEMPLOS).map((par) => `${par.a} / ${par.b}: ${red(par.d)} u`),
      })
  } else {
    registro.ok('Distancias de pie', `Mínimo ${red(min.d)} u entre puntos de pie`, `${min.a} / ${min.b}`)
  }

  const rects = [
    ...datos.OBSTACULOS.map((rect, i) => [`OBSTACULOS[${i}]`, rect]),
    ...datos.OBSTACULOS_FIESTA.map((rect, i) => [`OBSTACULOS_FIESTA[${i}]`, rect]),
  ]
  const solapados = []
  for (const punto of dePie) {
    for (const [nombre, rect] of rects) {
      if (dentroRect(punto, rect)) solapados.push({ punto: punto.id, obstaculo: nombre, x: punto.x, y: punto.y })
    }
  }
  if (solapados.length) {
    registro.fail('Solapamientos', `${solapados.length} puntos de pie dentro de obstáculos`,
      'no se puede reservar un lugar que el mueble ocupa', {
        fuente: 'datos.js:358-392',
        ejemplos: solapados.slice(0, MAX_EJEMPLOS).map((item) =>
          `${item.punto} (${red(item.x)}, ${red(item.y)}) dentro de ${item.obstaculo}`),
      })
  } else {
    registro.ok('Solapamientos', 'Ningún punto de pie dentro de obstáculos')
  }

  const accesosLejanos = []
  for (const origen of construirOrigenes(contexto)) {
    if (origen.tipo === 'juego') continue
    const acceso = ruta.puntoLlegada(contexto.rejNormal, origen.x, origen.y)
    const d = distancia(acceso, origen)
    if (d > 4.5) accesosLejanos.push({ origen: origen.id, distancia: d, acceso })
  }
  if (accesosLejanos.length) {
    registro.warn('Solapamientos', `${accesosLejanos.length} orígenes con acceso a más de 4.5 u`,
      'el teletransporte al entrar/salir puede ser visible', {
        fuente: 'ruta.js:171-178',
        ejemplos: accesosLejanos.slice(0, MAX_EJEMPLOS).map((item) =>
          `${item.origen}: acceso (${red(item.acceso.x)}, ${red(item.acceso.y)}), ${red(item.distancia)} u`),
      })
  } else {
    registro.ok('Solapamientos', 'Todos los accesos de asientos/camas quedan a 4.5 u o menos')
  }
}

function auditarCasosLimite(registro, contexto) {
  const lado = contexto.lado
  const sonda = new Uint8Array(lado * lado)
  const casos = [
    ['(0, 0)', ruta.estaLibre(sonda, 0, 0), true],
    [`(${lado - 1}, ${lado - 1})`, ruta.estaLibre(sonda, lado - 1, lado - 1), true],
    [`(${lado}, 0)`, ruta.estaLibre(sonda, lado, 0), false],
    [`(0, ${lado})`, ruta.estaLibre(sonda, 0, lado), false],
    ['(-1, 10)', ruta.estaLibre(sonda, -1, 10), false],
    [`(${lado}, ${lado})`, ruta.estaLibre(sonda, lado, lado), false],
  ]
  for (const [etiqueta, obtenido, esperado] of casos) {
    if (obtenido === esperado) registro.ok('Casos límite', `Borde ${etiqueta} = ${esperado}`)
    else registro.fail('Casos límite', `Borde ${etiqueta} = ${obtenido}`, `se esperaba ${esperado}`,
      { fuente: 'ruta.js:121-146 (celda/estaLibre)' })
  }

  const rejilla = new Uint8Array(lado * lado)
  const encierro = [[48, 48, 52, 52]]
  for (const [x1, y1, x2, y2] of encierro) {
    for (let y = y1; y <= y2; y++) {
      for (let x = x1; x <= x2; x++) {
        if (x >= 0 && x < lado && y >= 0 && y < lado) rejilla[y * lado + x] = 1
      }
    }
  }
  const desde = { x: 20, y: 50 }
  const hasta = { x: 50, y: 50 }
  const sinRuta = ruta.buscarRuta(rejilla, desde, hasta)
  const fin = sinRuta[sinRuta.length - 1]
  if (distancia(fin, hasta) > 0.5) {
    registro.ok('Casos límite', 'Destino encerrado no se alcanza',
      `${sinRuta.length} punto(s); termina a ${red(distancia(fin, hasta))} u, sin colocar en el destino`)
  } else {
    registro.fail('Casos límite', 'Destino encerrado se reporta como alcanzado',
      `fin (${red(fin.x)}, ${red(fin.y)})`, { fuente: 'ruta.js:321-339' })
  }

  const mismo = ruta.buscarRuta(new Uint8Array(lado * lado), { x: 10, y: 10 }, { x: 10, y: 10 })
  if (mismo.length && distancia(mismo[mismo.length - 1], { x: 10, y: 10 }) <= TOL) {
    registro.ok('Casos límite', 'Ruta al mismo punto termina en el punto')
  } else {
    registro.fail('Casos límite', 'Ruta al mismo punto no termina en el punto', '', { fuente: 'ruta.js:281-287' })
  }

  if (lado === 120) {
    registro.ok('Casos límite', 'Bordes 0/120 comprobados')
  } else {
    registro.info('Casos límite', `Bordes 0/${lado} comprobados`, 'se repetirán con 0/120 tras la migración')
  }
}

function contar(registro) {
  const total = { ok: 0, warn: 0, fail: 0, info: 0 }
  for (const item of registro.items) total[item.nivel] += 1
  return total
}

function renderMarkdown(registro, meta, opciones) {
  const total = contar(registro)
  const lineas = []
  lineas.push('# Auditoría automática de la oficina')
  lineas.push('')
  lineas.push(`- **Fecha:** ${meta.fecha}`)
  lineas.push(`- **Commit:** ${meta.commit ?? 'sin git'}`)
  lineas.push(`- **Contrato:** lado lógico ${meta.lado}, rejilla ${meta.rejilla.x} × ${meta.rejilla.y}, `
    + `centro ${meta.centro}, escala ${meta.escala}, lado físico ${meta.fisico}`)
  lineas.push(`- **Resultado:** ${total.fail ? '❌ CON FALLOS' : '✅ OK'} `
    + `(${total.fail} fallos, ${total.warn} avisos, ${total.ok} comprobaciones correctas)`)
  lineas.push('')
  lineas.push('> Herramienta de solo lectura: no modifica `motor.js`, `datos.js`, `Muebles.jsx`, '
    + '`Escena3D.jsx` ni el layout. Los fallos son hallazgos para el agente principal.')
  lineas.push('')

  const categorias = [...new Set(registro.items.map((item) => item.categoria))]
  categorias.sort((a, b) => {
    const ia = ORDEN_CATEGORIAS.indexOf(a)
    const ib = ORDEN_CATEGORIAS.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })
  for (const categoria of categorias) {
    const items = registro.items.filter((item) => item.categoria === categoria)
    const visibles = items.filter((item) => opciones.detalle || item.nivel !== 'ok')
    if (!visibles.length) continue
    lineas.push(`## ${categoria}`)
    lineas.push('')
    for (const item of visibles) {
      const icono = { fail: '❌', warn: '⚠️', ok: '✅', info: 'ℹ️' }[item.nivel] ?? '•'
      lineas.push(`- ${icono} **${item.titulo}**${item.detalle ? ` — ${item.detalle}` : ''}`)
      if (item.fuente) lineas.push(`  - Fuente: \`${item.fuente}\``)
      if (item.ejemplos?.length) {
        for (const ejemplo of item.ejemplos) lineas.push(`    - ${ejemplo}`)
      }
      if (item.resumen) lineas.push(`  - ${item.resumen}`)
    }
    lineas.push('')
  }

  lineas.push('## Resumen')
  lineas.push('')
  lineas.push(`- Comprobaciones correctas: **${total.ok}**`)
  lineas.push(`- Avisos: **${total.warn}**`)
  lineas.push(`- Fallos: **${total.fail}**`)
  lineas.push(`- Información: **${total.info}**`)
  lineas.push('')
  lineas.push('## Fuentes principales')
  lineas.push('')
  for (const fuente of [
    '`datos.js:8-18` zonas; `datos.js:22-33` muros/patio',
    '`datos.js:55-97` cafetería, barra y sofás; `datos.js:99-118` libreros y máquinas',
    '`datos.js:121-146` juegos; `datos.js:149-150` recepción',
    '`datos.js:157-215` capacidad, escritorios y camas',
    '`datos.js:220-266` DESTINOS; `datos.js:281-312` PUNTOS_FIESTA/FIESTA',
    '`datos.js:316-323` sillas de juntas y macetas; `datos.js:339-392` respaldos y obstáculos',
    '`ruta.js:6` LADO; `ruta.js:62-119` rectángulos y rejilla',
    '`ruta.js:171-178` punto de llegada; `ruta.js:281-360` buscarRuta (inicio sustituto y recorte)',
    '`motor.js:592-606` unión de posición real y asiento a la ruta',
    '`plano.js:1-7` aMundo, centro y escala',
  ]) lineas.push(`- ${fuente}`)
  lineas.push('')
  return lineas.join('\n')
}

function main() {
  const opciones = leerOpciones()
  const lado = ladoPlanoLogico()
  const contexto = crearContexto(lado)
  const registro = new Registro()

  auditarContrato(registro, contexto)
  auditarSlots(registro, contexto)
  auditarDestinos(registro, contexto)
  auditarFiesta(registro, contexto)
  auditarJuegos(registro, contexto)
  auditarMobiliario(registro, contexto)
  auditarNpc(registro, contexto)
  auditarDistancias(registro, contexto)
  auditarRutas(registro, contexto)
  auditarCasosLimite(registro, contexto)

  const total = contar(registro)
  const meta = {
    fecha: new Date().toISOString(),
    commit: commitActual(),
    lado,
    rejilla: ladoRejilla(),
    centro: plano.CENTRO,
    escala: plano.ESCALA,
    fisico: ladoPlanoFisico(lado),
    total,
  }

  if (opciones.json) {
    console.log(JSON.stringify({ meta, items: registro.items }, null, 2))
  } else {
    const markdown = renderMarkdown(registro, meta, opciones)
    console.log(markdown)
    if (opciones.out) {
      const destino = resolve(FRONTEND, opciones.out)
      mkdirSync(dirname(destino), { recursive: true })
      writeFileSync(destino, `${markdown}\n`)
      console.error(`Informe guardado en ${destino}`)
    }
  }

  if (total.fail && !opciones.permitirFallos) process.exitCode = 1
}

main()
