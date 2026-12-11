import { useEffect, useState } from 'react'
import Resaltado from './Resaltado'
import { enMantenimiento } from '../conexion/mantenimiento'
import { usePresencia } from '../utilidades/presencia'
import { SALIDA_MS } from './salida'

// Muestra los mensajes de aviso(): sube al aparecer y baja al irse; un aviso nuevo a media salida lo hace volver
export default function Toast() {
  const [texto, setTexto] = useState('')
  const [visible, setVisible] = useState(false)
  const { montado, saliendo } = usePresencia(visible, SALIDA_MS)

  useEffect(() => {
    let temporizador
    const mostrar = (e) => {
      if (enMantenimiento()) return
      setTexto(e.detail)
      setVisible(true)
      clearTimeout(temporizador)
      temporizador = setTimeout(() => setVisible(false), 2500)
    }
    window.addEventListener('aviso', mostrar)
    return () => {
      window.removeEventListener('aviso', mostrar)
      clearTimeout(temporizador)
    }
  }, [])

  return montado && texto ? <div className={`toast${saliendo ? ' saliendo' : ''}`} role="status" inert={saliendo || undefined}><Resaltado texto={texto} /></div> : null
}
