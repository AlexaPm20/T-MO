// Caché de archivos para las previsualizaciones. Usa Cache Storage (no service worker): guarda los blobs y los
// visores los abren con object URLs. Si el navegador no lo permite, todo sigue funcionando con la URL normal.
import { useEffect, useState } from 'react'

const CACHE = 'tmo-media-v1'
const MAX_ARCHIVO = 25 * 1024 * 1024

const disponible = () => typeof caches !== 'undefined'
const web = (url) => typeof url === 'string' && /^https?:\/\//i.test(url)
const absoluta = (url) => {
  try { return new URL(url, window.location.href).href } catch { return url }
}

// URL local (blob:) de un archivo ya guardado; si no está, devuelve la original.
export async function urlCacheada(url) {
  if (!url || !disponible()) return url
  const clave = absoluta(url)
  if (!web(clave)) return url
  try {
    const cache = await caches.open(CACHE)
    const respuesta = await cache.match(clave)
    if (!respuesta) return url
    return URL.createObjectURL(await respuesta.blob())
  } catch {
    return url
  }
}

// Blob de un archivo ya guardado, o null si no está (sin crear object URLs).
export async function blobCacheado(url) {
  if (!url || !disponible()) return null
  const clave = absoluta(url)
  if (!web(clave)) return null
  try {
    const respuesta = await (await caches.open(CACHE)).match(clave)
    return respuesta ? await respuesta.blob() : null
  } catch {
    return null
  }
}

// Guarda una previsualización. Devuelve true si quedó disponible sin red.
export async function cachearArchivo(url) {
  if (!url || !disponible()) return false
  const clave = absoluta(url)
  if (!web(clave)) return false
  try {
    const cache = await caches.open(CACHE)
    if (await cache.match(clave)) return true
    const respuesta = await fetch(clave)
    if (!respuesta.ok) return false
    const tamano = Number(respuesta.headers.get('content-length') || 0)
    if (tamano > MAX_ARCHIVO) return false
    const blob = await respuesta.blob()
    if (blob.size > MAX_ARCHIVO) return false
    const headers = new Headers(respuesta.headers)
    headers.delete('content-encoding')
    headers.delete('content-length')
    await cache.put(clave, new Response(blob, { headers }))
    return true
  } catch {
    return false
  }
}

export async function cachearArchivos(urls, { onProgreso } = {}) {
  const lista = [...new Set(urls.filter(web))]
  let guardados = 0
  let omitidos = 0
  for (let i = 0; i < lista.length; i++) {
    const ok = await cachearArchivo(lista[i])
    if (ok) guardados++
    else omitidos++
    onProgreso?.({ hecho: i + 1, total: lista.length, guardados, omitidos })
  }
  return { guardados, omitidos }
}

// Hook: devuelve la URL original al instante y la cambia por un blob local si estaba cacheada.
export function useArchivoLocal(url) {
  const [cacheado, setCacheado] = useState({ url: null, src: null })
  const src = cacheado.url === url && cacheado.src ? cacheado.src : url
  useEffect(() => {
    let vivo = true
    let objeto = null
    urlCacheada(url).then((local) => {
      if (!vivo || local === url) return
      objeto = local
      setCacheado({ url, src: local })
    }).catch(() => {})
    return () => {
      vivo = false
      if (objeto) URL.revokeObjectURL(objeto)
    }
  }, [url])
  return src
}
