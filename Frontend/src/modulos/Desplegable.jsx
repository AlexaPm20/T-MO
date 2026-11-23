// Librerías
import { useEffect, useState } from 'react'

// Utilidades
import { usePresencia } from '../utilidades/presencia'

const DESPLIEGA_MS = 220 // --anim-media

// Sección que se despliega y se pliega: la fila de la rejilla pasa de 0fr a 1fr (movimiento-modulos.css, .despliega) y el
// contenido sigue montado mientras se pliega. Ya abierta deja de recortar lo que sobresale (menús del editor, sombras).
// Sin @starting-style en el navegador simplemente aparece.
export default function Desplegable({ abierto, children, className = '' }) {
  const { montado, saliendo } = usePresencia(abierto, DESPLIEGA_MS)
  const [asentada, setAsentada] = useState(false)
  useEffect(() => {
    if (!abierto) return undefined
    const t = setTimeout(() => setAsentada(true), DESPLIEGA_MS)
    return () => { clearTimeout(t); setAsentada(false) }
  }, [abierto])
  if (!montado) return null
  const clases = ['despliega', !saliendo && 'abierta', asentada && !saliendo && 'asentada', className].filter(Boolean).join(' ')
  return <div className={clases}><div>{children}</div></div>
}
