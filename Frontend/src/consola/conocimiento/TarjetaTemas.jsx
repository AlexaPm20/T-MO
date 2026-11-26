// Temas de preguntas que encontró el modelo no supervisado.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { porcentaje } from '../../utilidades/formato'
import { CON_IA, SIN_IA } from './colores'

export default function TarjetaTemas({ modelo }) {
  const m = modelo.metricas
  const [abierto, setAbierto] = useState(null)
  const grupos = [...(m.grupos ?? [])].sort((a, b) => b.tamano - a.tamano)
  const tema = grupos.find((g) => g.grupo === m.indicadores?.tema_mas_ia)
  return (
    <>
      <p className="sub">{m.registros} preguntas agrupadas en {grupos.length} temas</p>
      <div className="temas-lista">
        {grupos.map((g) => {
          const conIa = Math.round(g.tamano * g.porcentaje_con_ia)
          return (
            <div key={g.grupo}>
              <button type="button" className="tema-fila" aria-expanded={abierto === g.grupo}
                onClick={() => setAbierto(abierto === g.grupo ? null : g.grupo)}>
                <span><b>{(g.palabras_clave ?? []).slice(0, 3).join(', ')}</b><small>{g.tamano} preguntas</small></span>
                <span className="sub">{porcentaje(g.porcentaje_con_ia)} con IA</span>
              </button>
              <div className="tema-barra" aria-hidden="true">
                <i style={{ '--ancho': `${((g.tamano - conIa) / g.tamano) * 100}%`, '--color': SIN_IA }} />
                <i style={{ '--ancho': `${(conIa / g.tamano) * 100}%`, '--color': CON_IA }} />
              </div>
              {abierto === g.grupo && (
                <ul className="tema-ejemplos">
                  {(g.ejemplos ?? []).map((ejemplo, i) => <li key={`${g.grupo}-${i}`}>{ejemplo}</li>)}
                </ul>
              )}
            </div>
          )
        })}
      </div>
      {tema && (
        <div className="nota destacada ia">
          El tema <b>{(tema.palabras_clave ?? []).join(', ')}</b> va a la IA el {porcentaje(tema.porcentaje_con_ia)} de las veces.
          <Link className="btn ghost chico" to="/consola/banco">Agregar al banco</Link>
        </div>
      )}
      {m.sin_tema > 0 && <p className="sub">{m.sin_tema} mensajes muy cortos (saludos, gracias) no se agruparon.</p>}
    </>
  )
}
