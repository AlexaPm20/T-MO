// Librerías
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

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

// Duración de la animación de colapsar/expandir: --anim-desliza de animaciones.css (300 ms si no se puede leer)
function duracionAnimacion() {
  const valor = getComputedStyle(document.documentElement).getPropertyValue('--anim-desliza').trim()
  const ms = valor.endsWith('ms') ? parseFloat(valor) : parseFloat(valor) * 1000
  return Number.isFinite(ms) ? ms : 300
}

// Estado del menú colapsado, si está animando el cambio, la función para alternarlo (guarda la elección) y el modo del pie
// del menú. Solo se anima cuando la persona da clic en escritorio y sin «reducir movimiento»; al cargar la página el menú
// ya sale en su modo. El pie (proyecto activo y tarjeta del usuario) cambia de arreglo a la mitad de la animación, justo
// cuando su desvanecido lo deja invisible (estructura.css, «menu-pie-cruce»), así no se reacomoda a la vista.
export function useMenuColapsado() {
  const [colapsado, setColapsado] = useState(leerGuardado)
  const [pieColapsado, setPieColapsado] = useState(colapsado)
  const [animando, setAnimando] = useState(false)
  const actual = useRef(colapsado)
  const temporizadores = useRef([])
  const limpiar = () => { temporizadores.current.forEach(clearTimeout); temporizadores.current = [] }
  useEffect(() => limpiar, [])
  const alternar = useCallback(() => {
    limpiar()
    const nuevo = !actual.current
    actual.current = nuevo
    try {
      localStorage.setItem(CLAVE, nuevo ? '1' : '0')
    } catch {
      // sin almacenamiento: la elección dura lo que la pestaña
    }
    setColapsado(nuevo)
    if (!esMovil() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const duracion = duracionAnimacion()
      setAnimando(true)
      temporizadores.current = [
        setTimeout(() => setPieColapsado(nuevo), duracion / 2),
        // Un poco más que la duración, para que termine también el último cuadro
        setTimeout(() => setAnimando(false), duracion + 40),
      ]
    } else {
      setAnimando(false)
      setPieColapsado(nuevo)
    }
  }, [])
  return [colapsado, alternar, animando, pieColapsado]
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
