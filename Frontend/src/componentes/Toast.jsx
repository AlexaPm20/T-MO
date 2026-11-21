import { useEffect, useState } from 'react'
import Resaltado from './Resaltado'
import { usePresencia } from '../utilidades/presencia'

// Muestra los mensajes de aviso()
export default function Toast() {
  const [texto, setTexto] = useState('')
  const [visible, setVisible] = useState(false)
  const { montado, saliendo } = usePresencia(visible)

  useEffect(() => {
    let temporizador
    const mostrar = (e) => {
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

  return montado && texto ? <div className={`toast${saliendo ? ' saliendo' : ''}`} role="status"><Resaltado texto={texto} /></div> : null
}
