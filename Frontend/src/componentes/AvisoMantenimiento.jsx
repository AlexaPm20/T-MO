import { useEffect, useRef, useSyncExternalStore } from 'react'
import { enMantenimiento, suscribirMantenimiento } from '../conexion/mantenimiento'

// Alerta del modo mantenimiento: bloquea toda la página y solo se puede aceptar, que recarga
export default function AvisoMantenimiento() {
  return useSyncExternalStore(suscribirMantenimiento, enMantenimiento) ? <Alerta /> : null
}

// <dialog> nativo: queda por encima de todo (también de menús popover) y deja inerte el resto de la página
function Alerta() {
  const capa = useRef(null)
  const boton = useRef(null)

  useEffect(() => {
    const dialogo = capa.current
    const abrir = () => {
      if (!dialogo.open) dialogo.showModal()
      boton.current.focus()
    }
    // Ninguna tecla llega a las pantallas de atrás; Escape no cierra y Tab no saca el foco del botón
    const tecla = (e) => {
      e.stopImmediatePropagation()
      if (e.key === 'Escape' || e.key === 'Tab') e.preventDefault()
      if (document.activeElement !== boton.current) boton.current.focus()
    }
    const cancelar = (e) => e.preventDefault()
    abrir()
    window.addEventListener('keydown', tecla, true)
    dialogo.addEventListener('cancel', cancelar)
    dialogo.addEventListener('close', abrir)
    return () => {
      window.removeEventListener('keydown', tecla, true)
      dialogo.removeEventListener('cancel', cancelar)
      dialogo.removeEventListener('close', abrir)
      dialogo.close()
    }
  }, [])

  return (
    <dialog ref={capa} className="modal modal-mantenimiento" role="alertdialog" aria-modal="true" closedby="none"
      aria-labelledby="mantenimiento-titulo" aria-describedby="mantenimiento-texto"
      onMouseDown={(e) => { if (e.target !== boton.current) e.preventDefault() }}>
      <div className="dlg" style={{ width: 440 }}>
        <div className="dlg-cab"><h2 className="titulo" id="mantenimiento-titulo">Estamos en mantenimiento</h2></div>
        <div className="dlg-cuerpo">
          <div className="confirmacion">
            <p id="mantenimiento-texto">Estamos actualizando T'MO. Acepta para recargar la página; volveremos en unos momentos.</p>
          </div>
          <div className="acciones">
            <button type="button" className="btn" ref={boton} onClick={() => window.location.reload()}>Aceptar</button>
          </div>
        </div>
      </div>
    </dialog>
  )
}
