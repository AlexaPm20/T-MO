// Precomprime el build (dist/) en Brotli y gzip, junto a cada archivo (.br y .gz). Caddy los sirve tal cual con
// `file_server { precompressed br gzip }`: el navegador descarga menos y el servidor no comprime en cada petición.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, extname } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

// Las versiones asíncronas corren en el pool de hilos de Node: varios archivos se comprimen a la vez.
process.env.UV_THREADPOOL_SIZE ??= String(Math.max(4, availableParallelism()))
const comprimirBr = promisify(brotliCompress)
const comprimirGz = promisify(gzip)

const RAIZ = new URL('../dist/', import.meta.url).pathname
const TIPOS = new Set(['.js', '.mjs', '.css', '.html', '.svg', '.json', '.glb', '.wasm', '.txt', '.map'])
const MINIMO = 1024

let original = 0
let comprimido = 0
const archivos = []
function recorrer(carpeta) {
  for (const nombre of readdirSync(carpeta)) {
    const ruta = join(carpeta, nombre)
    if (statSync(ruta).isDirectory()) recorrer(ruta)
    else if (TIPOS.has(extname(nombre)) && statSync(ruta).size >= MINIMO) archivos.push(ruta)
  }
}

async function comprimir(ruta) {
  const datos = readFileSync(ruta)
  // Calidad máxima para lo normal; en los de más de 1.5 MB (editor de documentos, visor de PDF) baja a 5 para no
  // alargar el build.
  const calidad = datos.length > 1.5 * 1024 * 1024 ? 5 : 11
  const [br, gz] = await Promise.all([
    comprimirBr(datos, { params: { [constants.BROTLI_PARAM_QUALITY]: calidad } }),
    comprimirGz(datos, { level: 9 }),
  ])
  if (br.length < datos.length) writeFileSync(`${ruta}.br`, br)
  if (gz.length < datos.length) writeFileSync(`${ruta}.gz`, gz)
  original += datos.length
  comprimido += br.length
}

recorrer(RAIZ)
await Promise.all(archivos.map(comprimir))
const mb = (n) => (n / 1024 / 1024).toFixed(1)
console.log(`Precomprimido: ${mb(original)} MB → ${mb(comprimido)} MB en Brotli`)
