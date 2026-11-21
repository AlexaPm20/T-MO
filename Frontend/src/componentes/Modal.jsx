import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

import { SALIDA_MS } from '../utilidades/presencia'

// Ventana modal; se cierra con Escape, el botón cerrar o clic fuera.
// El contenido se desplaza por dentro (las esquinas curvas no se cortan); con «documento» ocupa todo el alto y solo se desplaza el documento Word
export default function Modal({ titulo, ancho = 620, onCerrar, extra, documento = false, className = '', children }) {
  const cerrar = useCerrarAnimado(onCerrar)
  useCerrarConEscape(cerrar.fn)
  return createPortal(
    <div className={`modal${cerrar.saliendo ? ' saliendo' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && cerrar.fn()}>
      <div className={`dlg${documento ? ' dlg-documento' : ''}${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={titulo} style={{ width: ancho }}>
        {/* El botón cerrar queda siempre arriba a la derecha; en teléfono los botones extra bajan a su propia fila */}
        <div className="dlg-cab">
          <h2 className="titulo">{titulo}</h2>
          <button className="btn ghost cerrar" onClick={cerrar.fn} aria-label="Cerrar"><X size={18} /></button>
          {extra && <span className="row envuelve dlg-extra">{extra}</span>}
        </div>
        <div className="dlg-cuerpo">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

// Panel lateral derecho
export function Panel({ titulo, onCerrar, className = '', children }) {
  useCerrarConEscape(onCerrar)
  return createPortal(
    <section className={`panel${className ? ` ${className}` : ''}`} aria-label={titulo}>
      <div className="row entre">
        <h2 className="titulo">{titulo}</h2>
        <button className="btn ghost" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      {children}
    </section>,
    document.body,
  )
}

// Cierre con animación de salida: marca «saliendo» y avisa al padre cuando termina (al momento con «reducir movimiento»)
function useCerrarAnimado(onCerrar) {
  const [saliendo, setSaliendo] = useState(false)
  const alCerrar = useRef(onCerrar)
  useEffect(() => { alCerrar.current = onCerrar })
  const [fn] = useState(() => () => {
    setSaliendo((ya) => {
      if (!ya) {
        const reducir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        setTimeout(() => alCerrar.current(), reducir ? 0 : SALIDA_MS)
      }
      return true
    })
  })
  return { saliendo, fn }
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
