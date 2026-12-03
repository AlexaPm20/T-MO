// Librerías
import { SlidersHorizontal, X } from 'lucide-react'
import { useId, useState } from 'react'

// Utilidades y layout
import { useEsMovil } from '../layout/menuColapsado'
import { usePresencia } from '../utilidades/presencia'
import { SALIDA_MS } from './salida'

// Componentes
import { Busqueda } from './BarraFiltros'

// Barra de filtros del Historial del agente y del Registro de la consola. children son los filtros (Selector, Alternar,
// RangoFechas…); el buscador y «Limpiar» los pone la barra.
// Escritorio: una sola tarjeta con los filtros, el buscador ocupa el espacio que sobra y «Limpiar» queda al final.
// ≤900 px: el buscador siempre visible y los filtros dentro de un panel plegable (cerrado de entrada) con el contador.
// activos: cuántos filtros del panel están puestos (el texto de búsqueda no cuenta: siempre se ve).
export default function FiltrosPlegables({ etiqueta, busqueda, onBusqueda, activos, hayFiltros, onLimpiar, children }) {
  const movil = useEsMovil()
  const [abierto, setAbierto] = useState(false)
  const { montado, saliendo } = usePresencia(abierto, SALIDA_MS)
  const idPanel = useId()
  const limpiar = hayFiltros && (
    <button type="button" className="btn ghost chico escala-entrada" onClick={onLimpiar}><X size={16} aria-hidden="true" /> Limpiar filtros</button>
  )
  const buscador = <Busqueda valor={busqueda} onCambio={onBusqueda} placeholder="Buscar…" />

  if (!movil) {
    return (
      <div className="card barra-filtros filtros-plegables" role="search" aria-label={etiqueta}>
        {children}
        {buscador}
        {limpiar}
      </div>
    )
  }
  return (
    <div className="card barra-filtros filtros-plegables movil" role="search" aria-label={etiqueta}>
      <div className="filtros-plegables-fila">
        {buscador}
        <button type="button" className="btn ghost chico filtros-boton" aria-expanded={abierto} aria-controls={idPanel}
          onClick={() => setAbierto((a) => !a)}>
          <SlidersHorizontal size={16} aria-hidden="true" /> {activos ? `Filtros · ${activos}` : 'Filtros'}
        </button>
      </div>
      {montado && (
        <div id={idPanel} className={`filtros-plegables-panel${saliendo ? ' saliendo' : ''}`} inert={saliendo || undefined}>
          {children}
          {limpiar}
        </div>
      )}
    </div>
  )
}

// Desde / Hasta: cada fecha limita a la otra; cambiar(campo) devuelve el onChange del campo
export function RangoFechas({ desde, hasta, cambiar }) {
  return (
    <span className="filtros-fechas">
      <label className="barra-fecha">Desde<input className="campo" type="date" value={desde} max={hasta || undefined} onChange={cambiar('desde')} /></label>
      <label className="barra-fecha">Hasta<input className="campo" type="date" value={hasta} min={desde || undefined} onChange={cambiar('hasta')} /></label>
    </span>
  )
}
