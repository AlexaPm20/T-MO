// Movimiento dentro de los módulos: elementos de listas que entran y salen, y cruces suaves al cambiar de vista o filtro.
// Las clases que usan (entra-lista, sale-lista, cruce-a / cruce-b, cambia-a / cambia-b) están en estilos/modulos/movimiento-modulos.css.
// Librerías
import { useEffect, useState } from 'react'

// Utilidades
import { SALIDA_MS } from '../utilidades/presencia'

// Con más cambios que esto de una vez (un filtro que cambia toda la lista) no se anima cada elemento: lo que se va se
// quita al momento y lo nuevo entra con la cascada de siempre (animaciones.css), con tope.
const MAX_ANIMADOS = 12

const ULTIMOS = new WeakMap() // instancia de useListaPresente → Map(clave → último dato mostrado)

const reducir = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Lista con presencia: devuelve [{ item, clave, saliendo, entra }] con los elementos actuales y, en su lugar de antes, los
// que se acaban de quitar, que siguen montados SALIDA_MS con «saliendo» y luego desaparecen. «entra» marca lo que se
// agregó después de montar (no en la primera carga). Solo cambia de estado cuando cambian las claves, así que las
// recargas de fondo con los mismos elementos no animan nada; los datos de los elementos vivos siempre son los actuales.
export function useListaPresente(items, clave = (x) => x.id) {
  const claves = items.map((x) => String(clave(x)))
  const firma = claves.join('\u0001')
  const [estado, setEstado] = useState(() => ({ firma, previos: items.map((item, i) => ({ item, clave: claves[i] })), salientes: [], nuevas: null }))
  // Últimos datos mostrados de cada elemento: lo que sale conserva su versión más reciente (no la de cuando entró)
  // (se guardan después de cada render, por instancia, y solo se leen cuando cambian las claves)
  const [instancia] = useState(() => ({}))
  useEffect(() => { ULTIMOS.set(instancia, new Map(items.map((item, i) => [claves[i], item]))) })

  if (estado.firma !== firma) {
    const actuales = new Set(claves)
    const antes = new Set(estado.previos.map((p) => p.clave))
    const quitados = []
    let ancla = null
    for (const p of estado.previos) {
      if (actuales.has(p.clave)) ancla = p.clave
      else quitados.push({ ...p, item: ULTIMOS.get(instancia)?.get(p.clave) ?? p.item, ancla })
    }
    const nuevas = claves.filter((c) => !antes.has(c))
    const muchos = quitados.length + nuevas.length > MAX_ANIMADOS || reducir()
    // Los que ya estaban saliendo y no volvieron siguen su salida; lo que regresa vuelve a estar vivo
    const siguen = estado.salientes.filter((s) => !actuales.has(s.clave) && !quitados.some((q) => q.clave === s.clave))
      .map((s) => (s.ancla && !actuales.has(s.ancla) ? { ...s, ancla: null } : s))
    // «entra» no se le quita a un elemento vivo: cambiar su animación la volvería a correr
    const yaEntraron = [...(estado.nuevas ?? [])].filter((c) => actuales.has(c))
    setEstado({
      firma,
      previos: items.map((item, i) => ({ item, clave: claves[i] })),
      salientes: muchos ? [] : [...siguen, ...quitados],
      nuevas: new Set(muchos ? yaEntraron : [...yaEntraron, ...nuevas]),
    })
  }

  useEffect(() => {
    if (!estado.salientes.length) return undefined
    const t = setTimeout(() => setEstado((s) => ({ ...s, salientes: [] })), SALIDA_MS)
    return () => clearTimeout(t)
  }, [estado.salientes])

  // Arma la lista: los vivos en su orden actual y cada saliente detrás del elemento que tenía antes
  const salientes = estado.firma === firma ? estado.salientes : []
  const porAncla = new Map()
  for (const s of salientes) {
    const k = s.ancla ?? ''
    if (!porAncla.has(k)) porAncla.set(k, [])
    porAncla.get(k).push(s)
  }
  const fuera = (s) => ({ item: s.item, clave: s.clave, saliendo: true, entra: false })
  const lista = (porAncla.get('') ?? []).map(fuera)
  items.forEach((item, i) => {
    lista.push({ item, clave: claves[i], saliendo: false, entra: !!estado.nuevas?.has(claves[i]) })
    for (const s of porAncla.get(claves[i]) ?? []) lista.push(fuera(s))
  })
  return lista
}

// Clase para un elemento de useListaPresente: « entra-lista», « sale-lista» o nada
export const clasePresencia = (p) => (p.saliendo ? ' sale-lista' : p.entra ? ' entra-lista' : '')

// Cruce suave: cuando «valor» cambia (pestaña, vista, filtro, mes) devuelve otra clase de entrada para que el contenido
// vuelva a aparecer sin desmontarse. En el primer render no anima nada.
// (alterna entre dos clases con la misma animación: al cambiar el nombre de la animación, el navegador la vuelve a correr)
function useVuelta(valor) {
  const [estado, setEstado] = useState({ valor, vuelta: 0 })
  // Pasar de «sin valor» (aún cargando) al primero no cuenta como cambio
  if (!Object.is(estado.valor, valor)) setEstado({ valor, vuelta: estado.valor == null ? estado.vuelta : estado.vuelta + 1 })
  return estado.vuelta
}
export function useCruce(valor) {
  const vuelta = useVuelta(valor)
  return vuelta ? (vuelta % 2 ? 'cruce-a' : 'cruce-b') : ''
}

// Cifra que cambia: un pequeño relevo (sube y aparece) cada vez que cambia el número, no al montar
export function useCambio(valor) {
  const vuelta = useVuelta(valor)
  return vuelta ? (vuelta % 2 ? 'cambia-a' : 'cambia-b') : ''
}
