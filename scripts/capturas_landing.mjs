// Capturas reales de T'MO para la portada pública (Landing/medios/capturas).
//
// Requisitos:
//   1. Backend de T'MO local (el del repositorio) y Vite con su proxy:
//        cd Frontend && BACKEND_URL=http://localhost:8010 npx vite --port 5181 --strictPort
//      El puerto 8000 de esta máquina es otro proyecto: T'MO escucha en 8010.
//   2. La base con los datos de demostración. La cuenta se lee de README.md («Datos de demostración»);
//      no se escribe aquí. La sesión es única: el script cierra sesión al final, también si falla.
//
// Qué hace:
//   - Entra una sola vez, recorre las diez pantallas en claro y oscuro y guarda PNG de 1440 × 900 en un
//     directorio temporal. El tema se cambia con la clave tmo-tema y una recarga: la app lo aplica antes de pintar.
//   - Convierte cada PNG a WebP (Pillow, calidad 82) en 1440 y 720 px, con los nombres del contrato con Portada.
//   - No manda mensajes a la IA: el agente se abre con la conversación guardada; si no hay ninguna, crea una
//     con una sugerencia de consulta, que el backend atiende sin modelo (Backend/agente/chat.py).
//   - Los residuos de pruebas de etapas anteriores se borraron de la base local con autorización del revisor; el
//     script ya no oculta datos. El único ajuste de captura es quitar el anillo de foco que deja el recorrido en el
//     calendario; la app conserva su foco visible para quien navega con teclado.
//   - Deja Landing sin PNG y con exactamente los 40 WebP del contrato.

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '/home/brandon/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs'

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)))
const WEB = process.env.TMO_WEB ?? 'http://localhost:5181'
const LANDING = join(RAIZ, 'Landing/medios/capturas')
const TEMP = join(tmpdir(), 'tmo-capturas-landing')
const PYTHON = join(RAIZ, 'Backend/.venv/bin/python')
const TEMAS = ['claro', 'oscuro']
const MODULOS = ['dashboard', 'actividades', 'calendario', 'documentos', 'minutas', 'incidentes',
  'presupuesto', 'notificaciones', 'agente', 'oficina']
const ANCHO = 1440
const ALTO = 900
const LIMITE_1440 = 220 * 1024
const PROYECTO_DEMO = '1' // App de inventario: el proyecto de la demo con más datos

// La cuenta de demostración vive en el README; el script no repite el correo ni la contraseña.
function leerCuentaDemo() {
  const texto = readFileSync(join(RAIZ, 'README.md'), 'utf8')
  const bloque = texto.match(/## Datos de demostración([\s\S]*?)(?=\n## |$)/)?.[1] ?? ''
  const correo = bloque.match(/Correo:\s*(\S+)/)?.[1]
  const clave = bloque.match(/Contraseña:\s*(\S+)/)?.[1]
  if (!correo || !clave) throw new Error('No encontré «Datos de demostración» en README.md.')
  return { correo, clave }
}

const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Deja la vista sin esqueletos visibles y con las consultas de fondo tranquilas.
async function reposo(page, ms = 500) {
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
  await page.waitForFunction(() => !document.querySelector('main .esq'), undefined, { timeout: 20000 }).catch(() => {})
  await espera(ms)
}

async function esperar(page, selector, timeout = 20000) {
  await page.waitForSelector(selector, { state: 'visible', timeout })
}

let pantalla = 'inicio'
const errores = []
const esperadosOficina = []

// El fallo de los servicios de la oficina en local (409 al abrir la escena y 406 del SSE) es conocido: la
// oficina abre con su simulación local. Se registra aparte para no confundirlo con errores de las capturas.
const esErrorDeOficina = (texto) => pantalla === 'oficina' && /(409|406)|eventos|escena\/abrir/i.test(texto)

async function captura(page, tema, modulo) {
  const aplicado = await page.evaluate(() => document.documentElement.dataset.tema)
  if (aplicado !== tema) throw new Error(`Se esperaba el tema ${tema} y la página está en ${aplicado} (${modulo}).`)
  // Sin el anillo de foco ni el hover que dejan los clics del recorrido; no aportan a la captura.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  await page.mouse.move(ANCHO / 2, 5)
  await espera(120)
  const ruta = join(TEMP, `${tema}-${modulo}.png`)
  await page.screenshot({ path: ruta, animations: 'disabled' })
  const bytes = statSync(ruta).size
  console.log(`  ${tema}/${modulo}: ${ANCHO}×${ALTO}, ${(bytes / 1024).toFixed(1)} KB`)
}

async function cerrarModal(page) {
  if (await page.locator('[role="dialog"]').count()) {
    await page.keyboard.press('Escape')
    await espera(400)
  }
}

async function cerrarNotificaciones(page) {
  const panel = page.locator('.panel-notif-cab')
  if (!(await panel.isVisible().catch(() => false))) return
  await page.keyboard.press('Escape')
  await espera(250)
  if (await panel.isVisible().catch(() => false)) {
    await page.locator('button[aria-label^="Notificaciones"]').first().click()
    await espera(250)
  }
}

async function pantallaDashboard(page) {
  await page.goto(`${WEB}/dashboard`)
  await reposo(page)
  await esperar(page, '.bento-dashboard')
}

async function pantallaActividades(page) {
  await page.goto(`${WEB}/actividades`)
  await reposo(page)
  await esperar(page, '.tablero-actividades')
}

async function pantallaCalendario(page) {
  await page.goto(`${WEB}/calendario`)
  await reposo(page)
  await esperar(page, '.op-cal')
  // La demo vive en octubre de 2026; el calendario abre en el mes actual.
  await page.locator('button[aria-label="Año"]').click()
  await page.locator('li[role="option"]:has-text("2026")').first().click()
  await page.locator('button[aria-label="Mes"]').click()
  await page.locator('li[role="option"]:has-text("Octubre")').first().click()
  await page.waitForSelector('.ev', { timeout: 20000 })
  await reposo(page)
  // El recorrido automático deja el foco en un día; en la captura sobra ese anillo.
  await page.addStyleTag({ content: '.cal button.dia:focus-visible, .cal button.dia:focus { outline: none }' })
  await espera(200)
}

async function pantallaDocumentos(page) {
  await page.goto(`${WEB}/reportes`)
  await reposo(page)
  await esperar(page, '.doc-mosaico')
  // El visor demo es «Avance semanal · semana 6».
  await page.locator('.doc-mosaico', { hasText: 'Avance semanal · semana 6' }).first()
    .locator('button:has-text("Ver y comentar")').click()
  await page.waitForSelector('[role="dialog"]', { timeout: 20000 })
  await page.waitForFunction(() => /Resumen/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''),
    undefined, { timeout: 20000 })
  await espera(700)
}

async function pantallaMinutas(page) {
  await page.goto(`${WEB}/minutas`)
  await reposo(page)
  await esperar(page, '.doc-mosaico')
  // El visor demo es «Reunión de arranque».
  await page.locator('.doc-mosaico', { hasText: 'Reunión de arranque' }).first()
    .locator('button:has-text("Ver y comentar")').click()
  await page.waitForSelector('[role="dialog"]', { timeout: 20000 })
  await page.waitForFunction(() => /Asistentes/.test(document.querySelector('[role="dialog"]')?.textContent ?? ''),
    undefined, { timeout: 20000 })
  await espera(700)
}

async function pantallaIncidentes(page) {
  await page.goto(`${WEB}/incidentes`)
  await reposo(page)
  await esperar(page, 'table')
}

async function pantallaPresupuesto(page) {
  await page.goto(`${WEB}/presupuesto`)
  await reposo(page)
  await esperar(page, 'table')
}

async function pantallaNotificaciones(page) {
  await page.goto(`${WEB}/dashboard`)
  await reposo(page)
  await esperar(page, '.bento-dashboard')
  await page.locator('button[aria-label^="Notificaciones"]').first().click()
  await page.waitForSelector('.panel-notif-cab', { timeout: 10000 })
  await page.waitForSelector('.panel-notif-cab .notif, .lista-notif.en-panel .notif', { timeout: 10000 })
  await reposo(page)
  await espera(300)
}

// Abre el agente. Si hay conversación guardada, la usa; si no, la crea con una consulta que no pasa por la IA.
// Con menos de dos turnos, agrega otra consulta segura para que la captura muestre un hilo real.
async function pantallaAgente(page) {
  await page.goto(`${WEB}/agente`)
  await reposo(page)
  await esperar(page, '.agente-chat')
  await page.waitForFunction(() => {
    const panel = document.querySelector('.cajon-historial')
    return panel && !panel.querySelector('.esq')
  }, undefined, { timeout: 15000 }).catch(() => {})
  await espera(1200)

  const filas = await page.locator('.chat-fila').count()
  let creada = false
  if (filas === 0) {
    const consultas = ['¿Qué vence esta semana?', '¿Hay algo retrasado?', '¿Qué actividades tengo?']
    for (const texto of consultas) {
      const chip = page.locator('button.chip', { hasText: texto }).first()
      if (await chip.count()) {
        await chip.click()
        creada = true
        break
      }
    }
    if (!creada) console.warn('  Aviso: no hay conversación ni sugerencia segura; se captura el resumen de inicio.')
    await page.waitForFunction(() => !document.querySelector('.agente-hilo .pensando'), undefined, { timeout: 20000 })
      .catch(() => {})
    await espera(1500)
  }

  let burbujas = await page.locator('.agente-hilo .burbuja').count()
  if (burbujas > 0 && burbujas < 4) {
    for (const texto of ['¿Qué actividades tengo?', '¿Hay algo retrasado?', '¿Qué vence esta semana?']) {
      const chip = page.locator('button.chip', { hasText: texto }).first()
      if (await chip.count()) {
        await chip.click()
        break
      }
    }
    await page.waitForFunction(() => !document.querySelector('.agente-hilo .pensando'), undefined, { timeout: 20000 })
      .catch(() => {})
    await espera(1500)
    burbujas = await page.locator('.agente-hilo .burbuja').count()
  }
  // El hilo se abre al final; para la captura interesa el saludo y el primer turno completos.
  await page.evaluate(() => {
    const hilo = document.querySelector('.agente-hilo')
    if (hilo) hilo.scrollTop = 0
  })
  await espera(300)
  return { creada, turnos: Math.floor(burbujas / 2) }
}

async function pantallaOficina(page) {
  await page.goto(`${WEB}/agente`)
  await reposo(page)
  await esperar(page, '.agente-chat')
  pantalla = 'oficina'
  await page.getByRole('tab', { name: 'Oficina' }).click()
  await page.waitForSelector('.oficina canvas', { timeout: 30000 })
  await page.waitForFunction(() => !document.querySelector('main .esq'), undefined, { timeout: 30000 }).catch(() => {})
  // La escena se acomoda y los avatares toman su lugar; se espera a que el movimiento se asiente.
  await espera(6000)
}

async function capturarTema(page, tema) {
  if (tema === 'oscuro') {
    await page.evaluate(() => localStorage.setItem('tmo-tema', 'oscuro'))
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    await page.reload()
    await page.waitForFunction(() => document.documentElement.dataset.tema === 'oscuro', undefined, { timeout: 15000 })
    await reposo(page)
  }

  pantalla = 'dashboard'
  await pantallaDashboard(page)
  await captura(page, tema, 'dashboard')

  pantalla = 'actividades'
  await pantallaActividades(page)
  await captura(page, tema, 'actividades')

  pantalla = 'calendario'
  await pantallaCalendario(page)
  await captura(page, tema, 'calendario')

  pantalla = 'documentos'
  await pantallaDocumentos(page)
  await captura(page, tema, 'documentos')
  await cerrarModal(page)

  pantalla = 'minutas'
  await pantallaMinutas(page)
  await captura(page, tema, 'minutas')
  await cerrarModal(page)

  pantalla = 'incidentes'
  await pantallaIncidentes(page)
  await captura(page, tema, 'incidentes')

  pantalla = 'presupuesto'
  await pantallaPresupuesto(page)
  await captura(page, tema, 'presupuesto')

  pantalla = 'notificaciones'
  await pantallaNotificaciones(page)
  await captura(page, tema, 'notificaciones')
  await cerrarNotificaciones(page)

  pantalla = 'agente'
  const agente = await pantallaAgente(page)
  await captura(page, tema, 'agente')
  console.log(`  Agente (${tema}): ${agente.creada ? 'conversación creada con consulta sin IA' : 'conversación guardada'}, ${agente.turnos} turno(s).`)

  await pantallaOficina(page)
  await captura(page, tema, 'oficina')
}

async function salir(page) {
  try {
    const tokens = await page.evaluate(() => localStorage.getItem('gestion-equipos.tokens'))
    if (!tokens) return
    const { access, refresh } = JSON.parse(tokens)
    if (!access) return
    const respuesta = await page.request.post(`${WEB}/api/auth/logout/`, {
      headers: { Authorization: `Bearer ${access}` },
      data: { refresh },
    })
    if (!respuesta.ok() && respuesta.status() !== 401) {
      console.error(`  No se pudo cerrar la sesión: HTTP ${respuesta.status()}.`)
    } else {
      console.log('  Sesión cerrada.')
    }
  } catch (error) {
    console.error(`  No se pudo cerrar la sesión: ${error.message}`)
  }
}

function limpiarSalida() {
  for (const tema of TEMAS) {
    const directorio = join(LANDING, tema)
    mkdirSync(directorio, { recursive: true })
    for (const archivo of readdirSync(directorio)) {
      if (/\.(webp|png)$/i.test(archivo)) rmSync(join(directorio, archivo))
    }
  }
}

function convertir() {
  const codigo = `
from PIL import Image
from pathlib import Path
import sys

origen = Path(sys.argv[1])
destino = Path(sys.argv[2])
for png in sorted(origen.glob('*.png')):
    tema, modulo = png.stem.split('-', 1)
    carpeta = destino / tema
    carpeta.mkdir(parents=True, exist_ok=True)
    with Image.open(png) as original:
        if original.size != (1440, 900):
            raise SystemExit(f'Tamaño inesperado en {png}: {original.size}')
        imagen = original.convert('RGB')
        for ancho in (1440, 720):
            alto = round(imagen.height * ancho / imagen.width)
            copia = imagen if ancho == imagen.width else imagen.resize((ancho, alto), Image.Resampling.LANCZOS)
            salida = carpeta / f'{modulo}-{ancho}.webp'
            copia.save(salida, 'WEBP', quality=82, method=6)
            with Image.open(salida) as revisada:
                print(f'{tema}/{modulo}-{ancho}.webp\\t{revisada.width}x{revisada.height}\\t{salida.stat().st_size}')
`
  const salida = execFileSync(PYTHON, ['-c', codigo, TEMP, LANDING], { encoding: 'utf8' })
  const filas = salida.trim().split('\n').filter(Boolean).map((linea) => {
    const [archivo, tamano, bytes] = linea.split('\t')
    return { archivo, tamano, bytes: Number(bytes) }
  })
  let sobrepasa = 0
  for (const fila of filas) {
    console.log(`  ${fila.archivo}: ${fila.tamano}, ${(fila.bytes / 1024).toFixed(1)} KB`)
    if (fila.archivo.endsWith('-1440.webp') && fila.bytes > LIMITE_1440) sobrepasa += 1
  }
  if (sobrepasa) throw new Error(`${sobrepasa} captura(s) de 1440 pasan de 220 KB.`)
  console.log(`  ${filas.length} WebP generados.`)
}

function verificar() {
  const faltan = []
  for (const tema of TEMAS) {
    for (const modulo of MODULOS) {
      for (const ancho of [1440, 720]) {
        const ruta = join(LANDING, tema, `${modulo}-${ancho}.webp`)
        try {
          statSync(ruta)
        } catch {
          faltan.push(`${tema}/${modulo}-${ancho}.webp`)
        }
      }
    }
  }
  const sueltos = readdirSync(LANDING, { recursive: true })
    .filter((archivo) => typeof archivo === 'string' && /\.png$/i.test(archivo))
  if (faltan.length) throw new Error(`Faltan capturas: ${faltan.join(', ')}`)
  if (sueltos.length) throw new Error(`Hay PNG en Landing: ${sueltos.join(', ')}`)
  console.log(`  Contrato completo: ${TEMAS.length * MODULOS.length * 2} WebP, sin PNG en Landing.`)
}

async function main() {
  console.log("T'MO · capturas para la landing")
  console.log(`  Web: ${WEB}`)
  console.log(`  Salida: ${LANDING}`)

  const cuenta = leerCuentaDemo()
  rmSync(TEMP, { recursive: true, force: true })
  mkdirSync(TEMP, { recursive: true })
  limpiarSalida()

  const browser = await chromium.launch()
  const contexto = await browser.newContext({
    viewport: { width: ANCHO, height: ALTO },
    deviceScaleFactor: 1,
    locale: 'es-MX',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  })
  await contexto.addInitScript((proyecto) => {
    try {
      // No pisa el tema que el script pone para la pasada oscura.
      if (!localStorage.getItem('tmo-tema')) localStorage.setItem('tmo-tema', 'claro')
      localStorage.setItem('gestion-equipos.proyecto', proyecto)
      localStorage.removeItem('vista-reportes')
      localStorage.removeItem('vista-minutas')
    } catch {
      // Sin almacenamiento, la app usa sus valores por omisión.
    }
  }, PROYECTO_DEMO)
  const page = await contexto.newPage()
  page.on('console', (mensaje) => {
    if (mensaje.type() !== 'error') return
    if (esErrorDeOficina(mensaje.text())) {
      esperadosOficina.push(`consola: ${mensaje.text()}`)
      return
    }
    errores.push(`consola: ${mensaje.text()}`)
  })
  page.on('pageerror', (error) => errores.push(`pageerror: ${error.message}`))
  page.on('response', (respuesta) => {
    if (respuesta.status() < 400) return
    const url = respuesta.url()
    if (pantalla === 'oficina' && /\/api\/agente\/oficina\/\d+\/(escena\/abrir|eventos)\//.test(url)) {
      esperadosOficina.push(`HTTP ${respuesta.status()} ${url}`)
      return
    }
    errores.push(`HTTP ${respuesta.status()} ${url}`)
  })

  let completo = false
  try {
    // El proxy de Vite debe apuntar al backend de T'MO, no a otro proyecto que escuche en 8000.
    const sonda = await page.request.get(`${WEB}/api/bootstrap/`)
    if (sonda.status() === 404) {
      throw new Error(`El proxy de ${WEB} no apunta al backend de T'MO. Arráncalo con BACKEND_URL=http://localhost:8010.`)
    }

    await page.goto(`${WEB}/login`)
    await page.fill('#correo', cuenta.correo)
    await page.fill('#password', cuenta.clave)
    await page.click('button:has-text("Iniciar sesión")')
    try {
      await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30000 })
    } catch {
      const texto = await page.locator('body').innerText().catch(() => '')
      if (/sesión (abierta|activa)|otro dispositivo/i.test(texto)) {
        throw new Error('Ya hay una sesión abierta para la cuenta de la demo. Ciérrala antes de repetir.')
      }
      throw new Error(`No se pudo iniciar sesión. ${texto.replace(/\s+/g, ' ').slice(0, 220)}`)
    }
    await page.waitForLoadState('networkidle').catch(() => {})
    await reposo(page, 800)
    console.log('  Sesión iniciada con la cuenta de demostración.')

    for (const tema of TEMAS) {
      console.log(`  Tema ${tema}:`)
      await capturarTema(page, tema)
    }
    completo = true
  } finally {
    await salir(page).catch(() => {})
    await browser.close()
  }

  if (!completo) {
    console.error('  Captura incompleta; no se convirtieron los PNG.')
    process.exitCode = 1
    return
  }

  console.log('  Convirtiendo a WebP (Pillow, calidad 82):')
  convertir()
  verificar()
  rmSync(TEMP, { recursive: true, force: true })

  if (esperadosOficina.length) {
    const unicos = [...new Set(esperadosOficina.map((linea) => linea.replace(/t=[^&\s]+/, 't=…')))]
    console.log('  Oficina en local: servicios de escena apagados; se usó la simulación local.')
    for (const linea of unicos) console.log(`    ${linea}`)
  }
  if (errores.length) {
    console.error('  Errores inesperados durante las capturas:')
    for (const linea of errores) console.error(`    ${linea}`)
    process.exitCode = 1
  } else {
    console.log('  Sin errores de consola ni de red en las pantallas capturadas.')
  }
  console.log('  Listo.')
}

await main()
