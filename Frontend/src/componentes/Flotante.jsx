// Librerías
import { useEffect, useRef } from 'react'

// Utilidades
import { usePresencia } from '../utilidades/presencia'
import { SALIDA_MS } from './salida'

// Ícono de la barra superior con su contador y un panel flotante (notificaciones, invitaciones, propuestas).
// Se cierra con clic fuera o con Escape (el foco vuelve al ícono). El panel crece desde el ícono y se encoge al cerrarse
// (si se reabre a media salida regresa desde donde va); mientras sale queda inerte.
// icono: el elemento del ícono ya armado. activo: marca el ícono como activo aunque el panel esté cerrado.
export default function Flotante({ icono, titulo, etiqueta = titulo, cuenta = 0, abierto, onCambio, activo = false,
                                   panelEtiqueta = titulo, claseBoton = 'ico-cab', clasePanel = '', children }) {
  const ancla = useRef(null)
  const panel = useRef(null)
  const { montado, saliendo } = usePresencia(abierto, SALIDA_MS)

  useEffect(() => {
    if (!abierto) return undefined
    const fuera = (e) => { if (!panel.current?.contains(e.target) && !ancla.current?.contains(e.target)) onCambio(false) }
    const tecla = (e) => { if (e.key === 'Escape') { onCambio(false); ancla.current?.focus() } }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla) }
  }, [abierto, onCambio])

  return (
    <div className="ancla-notif">
      <button type="button" ref={ancla} className={`${claseBoton}${abierto || activo ? ' active' : ''}`} title={titulo} aria-label={etiqueta}
        aria-haspopup="dialog" aria-expanded={abierto} onClick={() => onCambio(!abierto)}>
        {icono}
        {cuenta > 0 && <span className="badge">{cuenta}</span>}
      </button>
      {montado && (
        <div className={`panel-notif${clasePanel ? ` ${clasePanel}` : ''}${saliendo ? ' saliendo' : ''}`} ref={panel} role="dialog" aria-label={panelEtiqueta}
          inert={saliendo || undefined}>
          {typeof children === 'function' ? children(() => onCambio(false)) : children}
        </div>
      )}
    </div>
  )
}
