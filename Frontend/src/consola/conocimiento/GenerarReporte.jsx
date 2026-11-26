// Botón «Generar reporte» con menú de periodo: 7, 15 o 30 días que terminan hoy
import { ChevronDown, Sparkles } from 'lucide-react'
import { useState } from 'react'

import Flotante from '../../componentes/Flotante'
import { DIAS, fechaDe } from './comun'

const inicioDe = (dias) => {
  const fecha = new Date()
  fecha.setDate(fecha.getDate() - (dias - 1))
  return fechaDe(fecha.toISOString())
}

export default function GenerarReporte({ generando, onGenerar }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <Flotante claseBoton="btn" clasePanel="panel-periodo" titulo="Generar reporte" panelEtiqueta="Periodo del reporte"
      abierto={abierto} onCambio={setAbierto}
      icono={<><Sparkles size={16} aria-hidden="true" /> {generando ? 'Generando…' : 'Generar reporte'} <ChevronDown size={14} aria-hidden="true" /></>}>
      {(cerrar) => (
        <>
          <div className="panel-notif-cab"><div><b>Periodo del reporte</b><span className="sub">Termina hoy</span></div></div>
          <div className="periodo-opciones">
            {DIAS.map((d) => (
              <button key={d} type="button" className="periodo-opcion" disabled={generando}
                onClick={() => { cerrar(); onGenerar(d) }}>
                <b>Últimos {d} días</b><small>Desde el {inicioDe(d)}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </Flotante>
  )
}
