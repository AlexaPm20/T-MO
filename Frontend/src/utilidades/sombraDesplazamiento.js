// Sombra de la tabla de documentos: mientras quede contenido escondido a la derecha de la columna fija, deja una sombra
// suave en su borde izquierdo; se apaga al llegar al final del desplazamiento o si la tabla cabe completa.
// Se mide al desplazar y cuando cambia el tamaño de la tabla o de la ventana.
import { useCallback, useEffect, useRef, useState } from 'react'

// Hay contenido a la derecha sin ver: la tabla no cabe y todavía no está al final del desplazamiento
const quedaContenido = (caja) =>
  caja.scrollWidth > caja.clientWidth + 1 && caja.scrollLeft < caja.scrollWidth - caja.clientWidth - 1

export function useSombraDesplazamiento() {
  const [sombra, setSombra] = useState(false)
  const soltar = useRef(null)

  const observar = useCallback((caja) => {
    const revisar = () => {
      const escondido = quedaContenido(caja)
      setSombra((previa) => (previa === escondido ? previa : escondido))
    }
    revisar()
    caja.addEventListener('scroll', revisar, { passive: true })
    // El ancho de la tabla cambia con el filtro, la búsqueda, la vista o la ventana
    const observador = new ResizeObserver(revisar)
    observador.observe(caja)
    if (caja.firstElementChild) observador.observe(caja.firstElementChild)
    return () => {
      caja.removeEventListener('scroll', revisar)
      observador.disconnect()
    }
  }, [])

  // Referencia para la caja que se desplaza: al montar o desmontar (cambio de vista) se engancha o se suelta
  const refTabla = useCallback((caja) => {
    soltar.current?.()
    soltar.current = null
    if (!caja) {
      setSombra(false)
      return
    }
    soltar.current = observar(caja)
  }, [observar])

  useEffect(() => () => soltar.current?.(), [])

  return [refTabla, sombra]
}
