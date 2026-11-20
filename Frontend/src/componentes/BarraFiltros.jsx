// Librerías
import { Search } from 'lucide-react'

// Barra de filtros única de la app: una tarjeta de un renglón. A la izquierda «qué ver» (Interruptor y menús Selector
// con className="chico"); a la derecha «buscar y cómo verlo» (Busqueda, Alternar y el Interruptor de vista).
// En pantallas angostas pasa a dos renglones.
export default function BarraFiltros({ children, derecha, className = '', etiqueta = 'Filtros' }) {
  return (
    <div className={`card barra-filtros ${className}`} role="search" aria-label={etiqueta}>
      <div className="barra-filtros-izq">{children}</div>
      {derecha && <div className="barra-filtros-der">{derecha}</div>}
    </div>
  )
}

// Opciones dentro de una pista redondeada, como un switch. opciones: [{ valor, etiqueta, icono, cuenta, alerta, titulo }].
// Con soloIcono muestra solo el ícono (la etiqueta queda como texto accesible y de ayuda).
export function Interruptor({ opciones, valor, onCambio, etiqueta, soloIcono = false, className = '' }) {
  return (
    <div className={`interruptor ${className}`} role="group" aria-label={etiqueta}>
      {opciones.map((o) => {
        const Icono = o.icono
        return (
          <button key={String(o.valor)} type="button" aria-pressed={valor === o.valor} onClick={() => onCambio(o.valor)}
            className={`chip${soloIcono ? ' chip-icono' : ''}${o.alerta ? ' alerta' : ''}`}
            title={soloIcono ? o.etiqueta : o.titulo} aria-label={soloIcono ? o.etiqueta : undefined}>
            {Icono && <Icono size={soloIcono ? 16 : 14} aria-hidden="true" />}
            {!soloIcono && o.etiqueta}
            {!soloIcono && o.cuenta != null && <span className="cuenta">{o.cuenta}</span>}
          </button>
        )
      })}
    </div>
  )
}

// Campo de búsqueda de la barra
export function Busqueda({ valor, onCambio, placeholder = 'Buscar…', etiqueta = 'Buscar' }) {
  return (
    <label className="filtro buscar"><Search size={16} aria-hidden="true" />
      <input type="search" aria-label={etiqueta} value={valor} onChange={(e) => onCambio(e.target.value)} placeholder={placeholder} />
    </label>
  )
}

// Botón con ícono que se activa y desactiva (por ejemplo «Archivados»)
export function Alternar({ activo, onCambio, icono: Icono, etiqueta }) {
  return (
    <button type="button" className="chip alternar" aria-pressed={activo} onClick={() => onCambio(!activo)} title={etiqueta}>
      {Icono && <Icono size={15} aria-hidden="true" />}{etiqueta}
    </button>
  )
}
