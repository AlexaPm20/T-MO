// Librerías
import { useEffect, useState } from 'react'

// Duración de las salidas: un poco más corta que las entradas (animaciones.css → --anim-rapida)
export const SALIDA_MS = 140

// Mantiene montado un elemento mientras hace su animación de salida: { montado, saliendo }.
// Con «reducir movimiento» se desmonta al momento.
export function usePresencia(visible, ms = SALIDA_MS) {
  const [montado, setMontado] = useState(visible)
  if (visible && !montado) setMontado(true) // aparece en el mismo render, sin esperar un efecto
  useEffect(() => {
    if (visible || !montado) return undefined
    const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const t = setTimeout(() => setMontado(false), reducir ? 0 : ms)
    return () => clearTimeout(t)
  }, [visible, montado, ms])
  return { montado: montado || visible, saliendo: montado && !visible }
}
