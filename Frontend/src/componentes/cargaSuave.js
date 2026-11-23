// Ayudas de las pantallas esqueleto (Esqueleto.jsx): la demora antes de mostrarlas y la entrada del contenido
// Librerías
import { useEffect, useState } from 'react'

// true cuando ya pasó la demora: lo usan las pantallas que dibujan su propio boceto (por ejemplo, el calendario)
export function useDemora(demora = 300) {
  const [visible, setVisible] = useState(demora <= 0)
  useEffect(() => {
    if (demora <= 0) return undefined
    const t = setTimeout(() => setVisible(true), demora)
    return () => clearTimeout(t)
  }, [demora])
  return visible
}

// Clase de entrada para lo que reemplaza a un esqueleto: «aparece» solo si esta vista pasó por una carga; con los datos
// ya en caché, en recargas de fondo o al invalidar tras una mutación devuelve '' y nada se anima.
export function useAparece(cargando) {
  const [cargo, setCargo] = useState(cargando)
  if (cargando && !cargo) setCargo(true)
  return cargo && !cargando ? 'aparece' : ''
}
