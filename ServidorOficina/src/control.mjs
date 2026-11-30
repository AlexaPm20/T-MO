// Controlador local de las oficinas autoritativas.
//
// Hay un proceso Node por proyecto (no un proceso compartido): este controlador los arranca cuando alguien abre
// una oficina, les pasa el heartbeat de espectadores y los apaga después de cinco minutos sin nadie. Al cerrar,
// cada proceso guarda a todos sus monitos dormidos en la cama antes de terminar.
import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const API = (process.env.TMO_API_BASE || 'http://127.0.0.1:8080/api/').replace(/\/?$/, '/')
const TOKEN = process.env.TMO_OFICINA_TOKEN || ''
const CONTROL_PORT = Number(process.env.TMO_OFICINA_CONTROL_PORT || 8011)
const BASE_PORT = Number(process.env.TMO_OFICINA_BASE_PORT || 8100)
const IDLE_MS = Math.max(60_000, Number(process.env.TMO_OFICINA_IDLE_MS || 5 * 60 * 1000))
const MAX_PROYECTOS = Math.max(1, Number(process.env.TMO_OFICINA_MAX_PROYECTOS || 30))
const version = 1

if (!TOKEN) {
  console.error('[oficina-control] falta TMO_OFICINA_TOKEN')
  process.exit(2)
}

/** @type {Map<number, {child: import('node:child_process').ChildProcess, port: number, lastSeen: number, closing: boolean}>} */
const oficinas = new Map()

function puertoDe(proyecto) {
  return BASE_PORT + (proyecto % 100)
}

function arrancar(proyecto) {
  if (oficinas.has(proyecto)) {
    const estado = oficinas.get(proyecto)
    estado.lastSeen = Date.now()
    estado.closing = false
    return estado
  }
  if (oficinas.size >= MAX_PROYECTOS) throw new Error('demasiadas oficinas activas')
  const puerto = puertoDe(proyecto)
  const child = spawn(process.execPath, ['--experimental-loader=./loader.mjs', 'src/servidor.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      TMO_API_BASE: API,
      TMO_OFICINA_TOKEN: TOKEN,
      TMO_PROYECTO: String(proyecto),
      TMO_OFICINA_PORT: String(puerto),
      TMO_OFICINA_SNAPSHOT_MS: process.env.TMO_OFICINA_SNAPSHOT_MS || '250',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const estado = { child, port: puerto, lastSeen: Date.now(), closing: false }
  child.stdout?.on('data', (texto) => process.stdout.write(`[oficina:${proyecto}] ${texto}`))
  child.stderr?.on('data', (texto) => process.stderr.write(`[oficina:${proyecto}] ${texto}`))
  child.on('exit', (codigo, senal) => {
    console.log(`[oficina-control] proyecto ${proyecto} terminó (${codigo ?? senal})`)
    if (oficinas.get(proyecto)?.child === child) oficinas.delete(proyecto)
  })
  oficinas.set(proyecto, estado)
  console.log(`[oficina-control] proyecto ${proyecto} en 127.0.0.1:${puerto}`)
  return estado
}

function tocar(proyecto) {
  const estado = arrancar(proyecto)
  estado.lastSeen = Date.now()
  estado.closing = false
  return estado
}

function pedirCierre(estado) {
  return new Promise((resolve) => {
    const req = http.request({
      hostname: '127.0.0.1', port: estado.port, path: '/cerrar', method: 'POST',
      headers: { 'X-Oficina-Token': TOKEN, 'Content-Type': 'application/json' },
      timeout: 4000,
    }, (res) => {
      res.resume()
      res.on('end', resolve)
    })
    req.on('error', resolve)
    req.on('timeout', () => { req.destroy(); resolve() })
    req.end('{}')
  })
}

async function cerrar(proyecto, estado) {
  if (!estado || estado.closing) return
  estado.closing = true
  console.log(`[oficina-control] proyecto ${proyecto}: sin espectadores, guardando dormidos`)
  await pedirCierre(estado)
  await new Promise((resolver) => setTimeout(resolver, 1200))
  if (!estado.child.killed) estado.child.kill('SIGTERM')
}

function json(res, codigo, datos) {
  res.writeHead(codigo, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(datos))
}

const servidor = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/salud') {
    json(res, 200, {
      ok: true, version, activas: [...oficinas.entries()].map(([proyecto, estado]) => ({
        proyecto, puerto: estado.port, lastSeen: new Date(estado.lastSeen).toISOString(), closing: estado.closing,
      })),
    })
    return
  }
  if (req.method !== 'POST') return json(res, 404, { ok: false })
  if (req.headers['x-oficina-token'] !== TOKEN) return json(res, 403, { ok: false })
  let cuerpo = ''
  req.on('data', (trozo) => { cuerpo += trozo })
  req.on('end', () => {
    let datos = {}
    try { datos = JSON.parse(cuerpo || '{}') } catch { /* payload inválido */ }
    const proyecto = Number(datos.proyecto)
    if (!Number.isInteger(proyecto) || proyecto <= 0) return json(res, 400, { ok: false, error: 'proyecto' })
    try {
      if (req.url === '/abrir' || req.url === '/latido') {
        const estado = tocar(proyecto)
        return json(res, 200, { ok: true, proyecto, puerto: estado.port, estado: 'activa' })
      }
      if (req.url === '/cerrar') {
        const estado = oficinas.get(proyecto)
        if (!estado) return json(res, 200, { ok: true, proyecto, estado: 'inactiva' })
        cerrar(proyecto, estado)
        return json(res, 200, { ok: true, proyecto, estado: 'cerrando' })
      }
    } catch (error) {
      return json(res, 503, { ok: false, error: error.message })
    }
    return json(res, 404, { ok: false })
  })
})

setInterval(() => {
  const ahora = Date.now()
  for (const [proyecto, estado] of oficinas) {
    if (!estado.closing && ahora - estado.lastSeen > IDLE_MS) cerrar(proyecto, estado)
  }
}, 15_000)

servidor.listen(CONTROL_PORT, '127.0.0.1', () => {
  console.log(`[oficina-control] escuchando en 127.0.0.1:${CONTROL_PORT}; apagado tras ${Math.round(IDLE_MS / 1000)} s`)
})

function terminar() {
  for (const estado of oficinas.values()) {
    if (!estado.child.killed) estado.child.kill('SIGTERM')
  }
  servidor.close()
  process.exit(0)
}
process.on('SIGTERM', terminar)
process.on('SIGINT', terminar)
process.on('unhandledRejection', (error) => console.error('[oficina-control] unhandled:', error))
