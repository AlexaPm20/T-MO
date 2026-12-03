// Genera Landing/medios/compartir.png (1200 × 630) desde la portada en claro.
// La captura base es 1440 × 900; se recorta a la altura del titular y la ventana (1440 × 730)
// y se reduce a 1200 × 630. Se cuantiza a 256 colores para quedar por debajo de 300 KB.
//
// Uso (desde la raíz, con la portada servida):
//   node scripts/compartir_landing.mjs

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '/home/brandon/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core/index.mjs'

const BASE = process.env.TMO_LANDING ?? 'http://127.0.0.1:8098'
const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ = dirname(AQUI)
const TEMP = mkdtempSync(join(tmpdir(), 'tmo-compartir-'))
const CRUDA = join(TEMP, 'base.png')
const DESTINO = join(RAIZ, 'Landing/medios/compartir.png')

try {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1,
    colorScheme: 'light', reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => {
    const img = document.querySelector('.hero .captura-clara img')
    return img && img.complete && img.naturalWidth > 0
  })
  await page.screenshot({ path: CRUDA, animations: 'disabled' })
  await browser.close()

  const codigo = `
from PIL import Image
im = Image.open(${JSON.stringify(CRUDA)}).convert('RGB')
im = im.crop((0, 0, 1440, 730)).resize((1200, 630), Image.LANCZOS)
im = im.quantize(colors=256, method=Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG)
im.save(${JSON.stringify(DESTINO)}, optimize=True)
`
  execFileSync(join(RAIZ, 'Backend/.venv/bin/python'), ['-c', codigo], { stdio: 'inherit' })
  console.log(`Listo: ${DESTINO}`)
} finally {
  rmSync(TEMP, { recursive: true, force: true })
}
