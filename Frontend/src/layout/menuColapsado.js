// Librerías
import { useCallback, useState, useSyncExternalStore } from 'react'

// Preferencia del menú lateral en escritorio: expandido (por defecto) o colapsado a solo íconos. Se recuerda en este
// navegador; si no hay almacenamiento, la elección dura lo que la pestaña.
const CLAVE = 'gestion-equipos.menu-colapsado'

// Lee la última elección
function leerGuardado() {
  try {
    return localStorage.getItem(CLAVE) === '1'
  } catch {
    return false
  }
}

// Estado del menú colapsado y la función para alternarlo (guarda la elección)
export function useMenuColapsado() {
  const [colapsado, setColapsado] = useState(leerGuardado)
  const alternar = useCallback(() => {
    setColapsado((previo) => {
      const nuevo = !previo
      try {
        localStorage.setItem(CLAVE, nuevo ? '1' : '0')
      } catch {
        // sin almacenamiento: la elección dura lo que la pestaña
      }
      return nuevo
    })
  }, [])
  return [colapsado, alternar]
}

// Consulta del modo teléfono/tableta (menú como cajón); coincide con el corte de 900 px de estructura.css
export const CONSULTA_MOVIL = '(max-width: 900px)'
export const esMovil = () => typeof window !== 'undefined' && window.matchMedia(CONSULTA_MOVIL).matches

// Si la ventana está en modo teléfono/tableta; se actualiza al cruzar el corte
const suscribirMovil = (avisar) => {
  const consulta = window.matchMedia(CONSULTA_MOVIL)
  consulta.addEventListener('change', avisar)
  return () => consulta.removeEventListener('change', avisar)
}
export const useEsMovil = () => useSyncExternalStore(suscribirMovil, esMovil, () => false)
