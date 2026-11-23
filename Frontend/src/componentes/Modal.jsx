import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

import { useEstable, useSalida } from './salida'

// Ventana modal; se cierra con Escape, el botón cerrar o clic fuera. Entra con escala y sale igual de suave aunque
// la cierre el padre (salida.js); al cerrar, el foco vuelve a donde estaba.
// El contenido se desplaza por dentro (las esquinas curvas no se cortan); con «documento» ocupa todo el alto y solo se desplaza el documento Word
export default function Modal({ titulo, ancho = 620, onCerrar, extra, documento = false, className = '', children }) {
  const cerrar = useEstable(onCerrar)
  const capa = useRef(null)
  useSalida(capa, { tipo: 'ventana', partes: [':scope > .dlg'] })
  useCerrarConEscape(cerrar)
  return createPortal(
    <div className="modal" ref={capa} onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className={`dlg${documento ? ' dlg-documento' : ''}${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={titulo} style={{ width: ancho }}>
        {/* El botón cerrar queda siempre arriba a la derecha; en teléfono los botones extra bajan a su propia fila */}
        <div className="dlg-cab">
          <h2 className="titulo">{titulo}</h2>
          <button className="btn ghost cerrar" onClick={cerrar} aria-label="Cerrar"><X size={18} /></button>
          {extra && <span className="row envuelve dlg-extra">{extra}</span>}
        </div>
        <div className="dlg-cuerpo">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

// Panel lateral derecho: entra deslizándose desde la derecha y sale hacia ella
export function Panel({ titulo, onCerrar, className = '', children }) {
  const cerrar = useEstable(onCerrar)
  const capa = useRef(null)
  useSalida(capa, { tipo: 'panel' })
  useCerrarConEscape(cerrar)
  return createPortal(
    <section className={`panel${className ? ` ${className}` : ''}`} aria-label={titulo} ref={capa}>
      <div className="row entre">
        <h2 className="titulo">{titulo}</h2>
        <button className="btn ghost" onClick={cerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      {children}
    </section>,
    document.body,
  )
}

// Ventanas abiertas, la de arriba al final: Escape solo cierra esa
const abiertas = []

// Ejecuta alCerrar al presionar Escape
export function useCerrarConEscape(onCerrar) {
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && abiertas.at(-1) === tecla && onCerrar()
    abiertas.push(tecla)
    window.addEventListener('keydown', tecla)
    return () => {
      abiertas.splice(abiertas.indexOf(tecla), 1)
      window.removeEventListener('keydown', tecla)
    }
  }, [onCerrar])
}
