import { useEffect, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import Modal from './Modal'
import Resaltado from './Resaltado'

// Muestra las preguntas de confirmar(), en lugar de la ventana del navegador
export default function Confirmacion() {
  const [pregunta, setPregunta] = useState(null)

  useEffect(() => {
    const mostrar = (e) => setPregunta(e.detail)
    window.addEventListener('confirmar', mostrar)
    return () => window.removeEventListener('confirmar', mostrar)
  }, [])

  if (!pregunta) return null
  const responder = (si) => {
    pregunta.responder(si)
    setPregunta(null)
  }
  return (
    <Modal titulo={pregunta.titulo} ancho={440} onCerrar={() => responder(false)}>
      <div className="confirmacion">
        {pregunta.peligro && <span className="confirmacion-icono"><TriangleAlert size={22} /></span>}
        <p><Resaltado texto={pregunta.mensaje} /></p>
      </div>
      <div className="acciones">
        <button className="btn ghost" onClick={() => responder(false)}>Cancelar</button>
        <button className={`btn${pregunta.peligro ? ' peligro' : ''}`} onClick={() => responder(true)} autoFocus>{pregunta.aceptar}</button>
      </div>
    </Modal>
  )
}
