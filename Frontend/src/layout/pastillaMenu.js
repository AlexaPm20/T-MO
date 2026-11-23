// Librerías
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation } from 'react-router-dom'

// Píldora de la opción activa del menú lateral: se desliza hasta la nueva opción cuando la persona navega con clic en el
// menú (como la pastilla del Interruptor). Si la ruta cambia por otro lado (un enlace de la página, atrás/adelante) o el
// menú se reacomoda (colapsar, cambiar de rol, cambiar el tamaño de la ventana), salta a su lugar sin animación.
// `nav` es la referencia al <nav> (posicionado); `firma` cambia cuando cambian las opciones o el modo del menú.
// El ancho no se fija aquí: la píldora va de borde a borde del <nav> (left/right en estructura.css), como las opciones, y
// así sigue al menú cuadro a cuadro mientras se colapsa o expande. La altura y la posición vertical sí se miden; mientras el
// menú cambia de ancho las corrige el ResizeObserver en el mismo cuadro (flushSync), sin quedarse un cuadro atrás.
export function usePastillaMenu(nav, firma) {
  const { pathname } = useLocation()
  const [pastilla, setPastilla] = useState(null)
  const clic = useRef(false)

  // La opción se eligió con clic: el próximo cambio de ruta se anima
  const porClic = useCallback(() => { clic.current = true }, [])

  useLayoutEffect(() => {
    const caja = nav.current
    if (!caja) return undefined
    const medir = (animar) => {
      const activa = caja.querySelector('a[aria-current="page"]')
      if (!activa) { setPastilla(null); return }
      const nueva = { y: activa.offsetTop, alto: activa.offsetHeight }
      setPastilla((previa) => {
        if (previa && previa.y === nueva.y && previa.alto === nueva.alto) return previa
        // Solo se desliza si ya había una píldora de dónde partir
        return { ...nueva, animar: animar && Boolean(previa) }
      })
    }
    medir(clic.current)
    clic.current = false
    const observador = new ResizeObserver(() => flushSync(() => medir(false)))
    observador.observe(caja)
    return () => observador.disconnect()
  }, [nav, pathname, firma])

  return { pastilla, porClic }
}
