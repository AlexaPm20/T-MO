// Librerías
import { useState } from 'react'

// Utilidades
import { usePresencia } from '../utilidades/presencia'

// Texto de un mensaje en línea (error, éxito, estado) dentro de su contenedor fijo (<p className="error" role="alert">):
// el texto nuevo aparece con un desvanecido corto y, cuando se borra, se va igual antes de quitarse (movimiento-modulos.css).
export default function TextoAviso({ texto }) {
  const [ultimo, setUltimo] = useState(texto)
  if (texto && texto !== ultimo) setUltimo(texto)
  const { montado, saliendo } = usePresencia(!!texto)
  if (!montado || !(texto || ultimo)) return null
  return <span key={texto || ultimo} className={saliendo ? 'mensaje-sale' : 'mensaje-entra'}>{texto || ultimo}</span>
}
