// Director autoritativo de la oficina TMO.
//
// Reutiliza el motor real del frontend (`motor.js`) dentro de jsdom. No hay Chrome ni pestaña: React ejecuta el
// hook de simulación en Node, el servicio publica el snapshot y atiende la cola de órdenes.
import http from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const FRONTEND_PACKAGE = fileURLToPath(new URL('../../Frontend/package.json', import.meta.url))
const FRONTEND_ROOT = fileURLToPath(new URL('../../Frontend/', import.meta.url))
const requireFrontend = createRequire(FRONTEND_PACKAGE)

const { JSDOM } = requireFrontend('jsdom')
const dom = new JSDOM('<!doctype html><div id="raiz-oficina"></div>', {
  url: 'http://127.0.0.1/', pretendToBeVisual: true,
})
globalThis.window = dom.window
globalThis.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.Node = dom.window.Node
globalThis.IS_REACT_ACT_ENVIRONMENT = false
if (!window.matchMedia) {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
}
Object.defineProperty(document, 'hidden', { value: false, configurable: true })

// El motor programa el siguiente cuadro al inicio del callback. Si una excepción ocurre, se registra pero el
// proceso sigue vivo; es la primera red de seguridad del director de servidor.
globalThis.requestAnimationFrame = (callback) => setTimeout(() => {
  try {
    callback(performance.now())
  } catch (error) {
    console.error('[oficina] error en cuadro:', error?.stack || error)
  }
}, 30)
globalThis.cancelAnimationFrame = (id) => clearTimeout(id)

const React = requireFrontend('react')
const { createRoot } = requireFrontend('react-dom/client')
const { useMovimiento } = await import(new URL('../../Frontend/src/modulos/oficina/motor.js', import.meta.url))
const { ALTO_CAMA, camasParaSlots, crearActores } = await import(
  new URL('../../Frontend/src/modulos/oficina/datos.js', import.meta.url))

const API = (process.env.TMO_API_BASE || 'http://127.0.0.1:8080/api/').replace(/\/?$/, '/')
const TOKEN = process.env.TMO_OFICINA_TOKEN || ''
const PROYECTO = Number(process.env.TMO_PROYECTO || 0)
const PUERTO = Number(process.env.TMO_OFICINA_PORT || 8012)
const MS_DATOS = Math.max(1000, Number(process.env.TMO_OFICINA_DATA_MS || 3000))
const MS_SNAPSHOT = Math.max(200, Number(process.env.TMO_OFICINA_SNAPSHOT_MS || 250))
const MS_ORDENES = Math.max(100, Number(process.env.TMO_OFICINA_ORDERS_MS || 200))
const VERSION_LAYOUT = 2
const INICIO = Date.now()

if (!TOKEN) {
  console.error('[oficina] falta TMO_OFICINA_TOKEN')
  process.exit(2)
}
if (!PROYECTO) {
  console.error('[oficina] falta TMO_PROYECTO')
  process.exit(2)
}

let actores = []
let escenaInicial = null
let api = null
let ultimaInstantanea = null
let ultimaData = 0
let ultimoSnapshot = 0
let ultimoError = null
let ticks = 0
let ordenesAplicadas = 0
let ordenesFallidas = 0
let cerrando = false
let intervalos = []

function cabeceras() {
  return { 'Content-Type': 'application/json', 'X-Oficina-Token': TOKEN }
}

async function json(ruta, opciones = {}) {
  const respuesta = await fetch(`${API}${ruta}`, {
    ...opciones,
    headers: { ...cabeceras(), ...(opciones.headers || {}) },
    signal: AbortSignal.timeout(5000),
  })
  if (!respuesta.ok) {
    const texto = await respuesta.text().catch(() => '')
    throw new Error(`${respuesta.status} ${texto.slice(0, 240)}`)
  }
  return respuesta.status === 204 ? null : respuesta.json()
}

// Misma transformación que OficinaAgente.jsx: integra presencia, reuniones, peticiones y día libre.
function conEventos(datos, eventos) {
  const porId = Object.fromEntries((datos.integrantes ?? []).map((integrante) => [integrante.id, integrante]))
  const reuniones = (datos.reuniones ?? []).map((reunion) => ({
    id: reunion.id, titulo: reunion.titulo, virtual: reunion.modalidad === 'virtual',
    participantes: reunion.participantes, inicio: Date.parse(reunion.inicio), fin: Date.parse(reunion.fin),
  }))
  return crearActores(datos.integrantes ?? []).map((actor) => {
    if (!actor.usuario) return actor
    const persona = porId[actor.usuario]
    const peticion = (datos.peticiones ?? []).find((item) => item.usuario === actor.usuario)
    return {
      ...actor,
      datos: persona,
      diaLibre: Boolean(datos.dia_libre),
      enLinea: Boolean(persona?.en_linea),
      stick: Boolean(persona?.stick_encendido),
      ocupado: Number(persona?.actividades_en_curso || 0) > 0,
      alerta: Number(persona?.actividades_vencidas || 0) > 0 || Number(persona?.incidentes_abiertos || 0) > 0,
      reuniones: reuniones.filter((reunion) => reunion.participantes?.includes(actor.usuario))
        .map((reunion) => ({ ...reunion, asiento: reunion.participantes.indexOf(actor.usuario) })),
      peticion: peticion ? { ...peticion, fecha: Date.parse(peticion.fecha) } : null,
      evento: eventos?.get(actor.usuario) ?? null,
    }
  })
}

let eventos = new Map()
let cargandoDatos = false

async function conectarEventos() {
  while (!cerrando) {
    try {
      const respuesta = await fetch(`${API}agente/oficina/${PROYECTO}/simulacion/eventos/`, {
        // Sin Accept de SSE: DRF negocia el renderer antes del StreamingHttpResponse. El navegador va por
        // tmo-eventos/Caddy; esta conexión interna usa el endpoint de respaldo de Django.
        headers: { 'X-Oficina-Token': TOKEN },
        signal: AbortSignal.timeout(120_000),
      })
      if (!respuesta.ok || !respuesta.body) throw new Error(`SSE ${respuesta.status}`)
      const lector = respuesta.body.getReader()
      const decodificador = new TextDecoder()
      let buffer = ''
      while (!cerrando) {
        const { value, done } = await lector.read()
        if (done) break
        buffer += decodificador.decode(value, { stream: true })
        let corte
        while ((corte = buffer.indexOf('\n\n')) >= 0) {
          const bloque = buffer.slice(0, corte)
          buffer = buffer.slice(corte + 2)
          const linea = bloque.split('\n').find((l) => l.startsWith('data:'))
          if (!linea) continue
          try {
            const evento = JSON.parse(linea.slice(5).trim())
            if (Number(evento.proyecto) !== PROYECTO || !evento.usuario) continue
            eventos.set(Number(evento.usuario), evento)
            // Un evento cambia la obligación del actor; se refrescan sus datos sin esperar los 3 s normales.
            if (!cargandoDatos) cargarDatos()
          } catch { /* evento incompleto */ }
        }
      }
    } catch (error) {
      if (!cerrando) console.warn('[oficina] SSE:', error.message)
    }
    if (!cerrando) await new Promise((resolver) => setTimeout(resolver, 3000))
  }
}

function publicarCompartida(instantanea) {
  ultimaInstantanea = instantanea
  ticks += 1
}

function Host({ lista, inicial }) {
  // El servicio es el único director: esDirector=true, sin usuario propio y sin fila remota.
  const resultado = useMovimiento(lista, 0, null, null, null, null, publicarCompartida, true, false, inicial)
  React.useEffect(() => {
    api = resultado
  }, [resultado])
  return null
}

async function cargarEscenaInicial() {
  try {
    const estado = await json(`agente/oficina/${PROYECTO}/simulacion/estado/`)
    if (Array.isArray(estado?.actores) && estado.actores.length) {
      escenaInicial = {
        ahora: new Date().toISOString(),
        version_layout: VERSION_LAYOUT,
        compartida: { latido: estado.latido, actores: estado.actores, version_layout: VERSION_LAYOUT },
      }
    }
  } catch (error) {
    console.warn('[oficina] no hay snapshot inicial:', error.message)
  }
}

async function cargarDatos() {
  if (cargandoDatos) return
  cargandoDatos = true
  try {
    const datos = await json(`agente/oficina/${PROYECTO}/simulacion/datos/`)
    actores = conEventos(datos, eventos)
    ultimaData = Date.now()
    root.render(React.createElement(Host, { lista: actores, inicial: escenaInicial }))
  } catch (error) {
    ultimoError = `datos: ${error.message}`
    console.error('[oficina] datos:', error.message)
  } finally {
    cargandoDatos = false
  }
}

async function publicarEstado() {
  if (cerrando || !ultimaInstantanea?.length || Date.now() - ultimoSnapshot < MS_SNAPSHOT) return
  ultimoSnapshot = Date.now()
  try {
    await json(`agente/oficina/${PROYECTO}/simulacion/estado/`, {
      method: 'POST',
      body: JSON.stringify({
        version_layout: VERSION_LAYOUT,
        latido: new Date().toISOString(),
        actores: ultimaInstantanea,
      }),
    })
    ultimoError = null
  } catch (error) {
    ultimoError = `snapshot: ${error.message}`
    console.error('[oficina] snapshot:', error.message)
  }
}

async function dormirTodos() {
  const porId = new Map((ultimaInstantanea ?? []).map((fila) => [fila.actor, fila]))
  const camas = new Map(camasParaSlots(
    actores.filter((actor) => actor.tipo === 'persona' && Number.isInteger(actor.camaSlot))
      .map((actor) => actor.camaSlot),
  ).map((cama) => [cama.slot, cama]))
  const filas = actores.map((actor) => {
    const fila = porId.get(actor.id) ?? { actor: actor.id, x: actor.x, y: actor.y }
    const cama = actor.tipo === 'persona' ? camas.get(actor.camaSlot) : null
    if (cama) {
      return {
        ...fila, actor: actor.id, x: cama.actorX ?? cama.x, y: cama.actorY ?? cama.y,
        pose: 'acostado', asiento: ALTO_CAMA, dormido: true, estado: 'Dormido', globo: null,
        modo: 'automatico', mira: 0, zona: 'dormitorio', celular: false,
      }
    }
    return { ...fila, actor: actor.id, pose: 'duerme', dormido: true, estado: 'Dormido', globo: null,
      celular: false }
  })
  await json(`agente/oficina/${PROYECTO}/simulacion/estado/`, {
    method: 'POST',
    body: JSON.stringify({
      version_layout: VERSION_LAYOUT,
      latido: new Date().toISOString(),
      actores: filas,
    }),
  })
}

async function cerrarOrdenada() {
  if (cerrando) return
  cerrando = true
  intervalos.forEach((id) => clearInterval(id))
  try {
    await dormirTodos()
    console.log('[oficina] escena dormida y guardada')
  } catch (error) {
    console.error('[oficina] no se pudo guardar la escena dormida:', error.message)
  }
  salud.close()
  process.exit(0)
}

async function aplicarOrdenes() {
  if (cerrando) return
  try {
    const datos = await json(`agente/oficina/${PROYECTO}/simulacion/ordenes/`)
    const ordenes = Array.isArray(datos?.ordenes) ? datos.ordenes : []
    if (!ordenes.length) return
    const aplicadas = []
    for (const orden of ordenes) {
      if (!api?.ordenar || !orden?.actor || !orden?.orden) continue
      try {
        const resultado = api.ordenar(orden.actor, orden.orden)
        if (resultado?.mensaje) console.warn('[oficina] orden rechazada:', resultado.mensaje)
        aplicadas.push(orden.id)
      } catch (error) {
        ordenesFallidas += 1
        console.error('[oficina] orden:', error?.message || error)
      }
    }
    if (aplicadas.length) {
      ordenesAplicadas += aplicadas.length
      await json(`agente/oficina/${PROYECTO}/simulacion/ordenes/`, {
        method: 'POST', body: JSON.stringify({ ids: aplicadas }),
      })
    }
  } catch (error) {
    ultimoError = `ordenes: ${error.message}`
    console.error('[oficina] cola:', error.message)
  }
}

await cargarEscenaInicial()
const root = createRoot(document.getElementById('raiz-oficina'))
await cargarDatos()
if (!actores.length) {
  console.error('[oficina] el proyecto no tiene actores; no se inicia')
  process.exit(3)
}
root.render(React.createElement(Host, { lista: actores, inicial: escenaInicial }))
conectarEventos()

intervalos = [
  setInterval(cargarDatos, MS_DATOS),
  setInterval(publicarEstado, MS_SNAPSHOT),
  setInterval(aplicarOrdenes, MS_ORDENES),
]

const salud = http.createServer((req, res) => {
  if (req.url === '/cerrar') {
    const recibido = String(req.headers['x-oficina-token'] || '')
    if (!TOKEN || recibido !== TOKEN) {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ ok: true, cerrando: true }))
    cerrarOrdenada()
    return
  }
  if (req.url !== '/salud') {
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: false }))
    return
  }
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({
    ok: !ultimoError && !cerrando,
    proyecto: PROYECTO,
    version_layout: VERSION_LAYOUT,
    actores: actores.length,
    ticks,
    edad_datos_ms: Date.now() - ultimaData,
    ultimo_snapshot_ms: Date.now() - ultimoSnapshot,
    ordenes_aplicadas: ordenesAplicadas,
    ordenes_fallidas: ordenesFallidas,
    error: ultimoError,
    cerrando,
    uptime_s: Math.round((Date.now() - INICIO) / 1000),
    frontend: FRONTEND_ROOT,
  }))
})
salud.listen(PUERTO, '127.0.0.1', () => {
  console.log(`[oficina] director de servidor en 127.0.0.1:${PUERTO}; proyecto ${PROYECTO}`)
})

function cerrar(senal) {
  console.log(`[oficina] cerrando (${senal})`)
  intervalos.forEach((id) => clearInterval(id))
  salud.close()
  process.exit(0)
}
process.on('SIGTERM', () => cerrar('SIGTERM'))
process.on('SIGINT', () => cerrar('SIGINT'))
process.on('unhandledRejection', (error) => {
  ultimoError = `unhandled: ${error?.message || error}`
  console.error('[oficina] unhandled:', error)
})
