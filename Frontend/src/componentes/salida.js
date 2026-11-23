// Salida animada de las capas que el padre monta y desmonta (ventanas, panel lateral, ticket).
// Al desmontarse, la capa deja en su lugar una copia inerte que hace la animación de salida (clase «fantasma») y se
// quita sola al terminar; así cualquier cierre se anima, venga del botón cerrar, de Escape o del padre (guardar,
// cancelar, cambiar de fila). Las animaciones están en estilos/modulos/animaciones.css.
// Librerías
import { useLayoutEffect, useRef, useState } from 'react'

// Lo que tarda una salida (--anim-rapida) más un margen; las capas con usePresencia esperan esto antes de desmontar
export const SALIDA_MS = 170

export const reducirMovimiento = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Copias que siguen saliendo: { tipo, nodo, copia, relevo }
const vivas = []

// Función estable que siempre llama a la versión más reciente de fn (evita volver a registrar Escape en cada render)
export function useEstable(fn) {
  const ref = useRef(fn)
  useLayoutEffect(() => { ref.current = fn })
  return useState(() => (...args) => ref.current?.(...args))[0]
}

// La salida parte del estado actual (si se cierra a media entrada no hay salto): opacidad y transform como variables
function puntoDePartida(original, copia) {
  const estilo = getComputedStyle(original)
  copia.style.setProperty('--sale-o', estilo.opacity)
  copia.style.setProperty('--sale-t', estilo.transform === 'none' ? 'none' : estilo.transform)
}

// La copia de cloneNode no trae lo que vive en propiedades: valores de campos, scroll, lienzos e iframes
function copiarEstado(original, copia) {
  const a = [original, ...original.querySelectorAll('*')]
  const b = [copia, ...copia.querySelectorAll('*')]
  const desplazados = []
  a.forEach((el, i) => {
    const otro = b[i]
    if (!otro) return
    if (el.scrollTop || el.scrollLeft) desplazados.push([otro, el.scrollTop, el.scrollLeft])
    if (el instanceof HTMLInputElement) {
      if (el.type !== 'file') otro.value = el.value
      otro.checked = el.checked
    } else if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) otro.value = el.value
    else if (el instanceof HTMLCanvasElement) {
      try { otro.getContext('2d')?.drawImage(el, 0, 0) } catch { /* lienzo vacío o ajeno: se queda en blanco */ }
    } else if (el instanceof HTMLIFrameElement) {
      // Un iframe copiado volvería a cargar su página: en su lugar queda un hueco del mismo tamaño
      const hueco = document.createElement('div')
      hueco.className = el.className
      hueco.style.cssText = `${el.style.cssText};width:${el.offsetWidth}px;height:${el.offsetHeight}px;background:var(--card)`
      otro.replaceWith(hueco)
    }
  })
  copia.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
  copia.removeAttribute('id')
  return desplazados
}

function salir(nodo, origen, { tipo, partes, fijar }) {
  const padre = nodo.parentNode
  const siguiente = nodo.nextSibling
  const activo = document.activeElement
  const devolverFoco = nodo.contains(activo) || !activo || activo === document.body
  let registro = null

  if (padre && nodo.isConnected && !reducirMovimiento()) {
    const copia = nodo.cloneNode(true)
    puntoDePartida(nodo, copia)
    partes.forEach((sel) => {
      const parte = nodo.querySelector(sel)
      const suya = parte && copia.querySelector(sel)
      if (suya) puntoDePartida(parte, suya)
    })
    const desplazados = copiarEstado(nodo, copia)
    const caja = fijar ? nodo.getBoundingClientRect() : null
    if (caja) Object.assign(copia.style, { position: 'fixed', margin: '0', top: `${caja.top}px`, left: `${caja.left}px`,
      width: `${caja.width}px`, height: `${caja.height}px`, zIndex: '25' })
    copia.removeAttribute('data-relevo')
    copia.classList.add('fantasma')
    copia.setAttribute('inert', '')
    copia.setAttribute('aria-hidden', 'true')
    registro = { tipo, nodo, copia, relevo: false, caja, desplazados }
    vivas.push(registro)
  }

  // React quita el nodo en este mismo commit; se espera a que termine para saber si de verdad se fue
  // (en desarrollo, StrictMode desmonta y vuelve a montar sin quitarlo)
  queueMicrotask(() => {
    if (nodo.isConnected) {
      if (registro) vivas.splice(vivas.indexOf(registro), 1)
      return
    }
    const ahora = document.activeElement
    if (devolverFoco && origen?.isConnected && origen !== document.body && (!ahora || ahora === document.body)) {
      origen.focus({ preventScroll: true })
    }
    if (!registro) return
    const { copia, caja, desplazados } = registro
    padre.insertBefore(copia, siguiente?.parentNode === padre ? siguiente : null)
    if (caja) {
      // Si algún ancestro tiene transform, «fixed» se mide desde él: se corrige la diferencia
      const real = copia.getBoundingClientRect()
      copia.style.top = `${2 * caja.top - real.top}px`
      copia.style.left = `${2 * caja.left - real.left}px`
    }
    desplazados.forEach(([el, arriba, izq]) => { el.scrollTop = arriba; el.scrollLeft = izq })
    if (registro.relevo) copia.setAttribute('data-relevo', '')
    let terminado = false
    const fin = () => {
      if (terminado) return
      terminado = true
      copia.remove()
      const i = vivas.indexOf(registro)
      if (i > -1) vivas.splice(i, 1)
    }
    copia.addEventListener('animationend', (e) => { if (e.target === copia) fin() })
    setTimeout(fin, 600)
  })
}

// Entrada y salida de una capa: ref apunta a su elemento raíz.
// tipo: capas del mismo tipo se relevan (si una abre mientras otra sale, la nueva entra sin repetir el fondo y la
// vieja solo se desvanece: sin parpadeo al cambiar de fila o de ventana).
// partes: selectores de hijos con su propia animación (la ventana dentro del fondo). fijar: la capa ocupa lugar en
// la página (ticket en escritorio); su copia flota encima en la misma posición mientras el resto se acomoda.
export function useSalida(ref, { tipo, partes = [], fijar = false } = {}) {
  const opciones = useRef({ tipo, partes, fijar })
  // El origen del foco se lee en el primer render: en los efectos ya lo tomó el campo con autoFocus de la capa
  const [origen] = useState(() => document.activeElement)
  useLayoutEffect(() => {
    const nodo = ref.current
    if (!nodo) return undefined
    const op = opciones.current
    const saliendo = vivas.filter((v) => v.tipo === op.tipo && v.nodo !== nodo)
    if (saliendo.length) {
      nodo.setAttribute('data-relevo', '')
      saliendo.forEach((v) => {
        v.relevo = true
        if (v.copia.isConnected) v.copia.setAttribute('data-relevo', '')
      })
    }
    return () => salir(nodo, origen, op)
  }, [ref, origen])
}
