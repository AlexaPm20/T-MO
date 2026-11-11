// Filtro de sugerencias en tiempo real: se hace en el navegador en cada tecla, sin pedir nada al servidor.
// El servidor ya manda las «claves» normalizadas (minúsculas, sin acentos ni signos) del texto y sus frases.

const MAX = 5

export const normalizar = (texto) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[¿?¡!.,;«»"“”]/g, ' ').replace(/\s+/g, ' ').trim()

// Puntaje: 3 si una frase empieza con lo escrito; 2 si cada palabra escrita empieza alguna palabra de la frase
function puntaje(claves, escrito, palabras) {
  let mejor = 0
  for (const frase of claves.split(' | ')) {
    if (frase.startsWith(escrito)) return 3
    const suyas = frase.split(' ')
    if (palabras.every((p) => suyas.some((s) => s.startsWith(p)))) mejor = 2
  }
  return mejor
}

export function filtrar(lista, texto) {
  const escrito = normalizar(texto)
  if (escrito.length < 2) return []
  const palabras = escrito.split(' ')
  return lista
    .map((s, orden) => ({ s, orden, p: puntaje(s.claves, escrito, palabras) }))
    .filter((x) => x.p > 0 && normalizar(x.s.texto) !== escrito)
    .sort((a, b) => b.p - a.p || a.orden - b.orden)
    .slice(0, MAX)
    .map((x) => x.s)
}

// Al abrir el chat: primero lo que sale de sus datos (dos), luego atajos de consulta
export function inicio(lista) {
  const datos = lista.filter((s) => s.id.includes(':') && s.modo === 'enviar').slice(0, 2)
  const atajos = lista.filter((s) => !s.id.includes(':') && s.tipo === 'consulta').slice(0, 3)
  return [...datos, ...atajos]
}
