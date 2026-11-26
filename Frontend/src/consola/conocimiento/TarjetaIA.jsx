// Resultado del modelo que decide si una pregunta termina en la IA.
import { BarrasH } from '../../componentes/graficas'
import { porcentaje } from '../../utilidades/formato'
import { SIN_IA } from './colores'

export default function TarjetaIA({ modelo }) {
  const m = modelo.metricas
  const ejemplos = [...(m.ejemplos ?? [])].sort((a, b) => b.probabilidad - a.probabilidad).slice(0, 5)
  return (
    <>
      <p className="voz-total"><b>{porcentaje(m.indicadores?.porcentaje_con_ia)}</b>{' '}
        <span className="sub">de las preguntas de prueba va a la IA</span>
      </p>
      <h3>Lo que más influye</h3>
      <BarrasH datos={(m.importancia ?? []).filter((v) => v.peso > 0).slice(0, 3).map((v) => ({
        clave: v.variable, etiqueta: v.etiqueta, valor: v.peso, color: SIN_IA,
        ayuda: `${v.etiqueta}: ${porcentaje(v.peso, 1)} del peso del modelo`,
      }))} />
      <h3>Preguntas que probablemente irán a la IA</h3>
      <ul className="preguntas-ia">
        {ejemplos.map((e) => (
          <li key={e.pregunta_id} title={e.mensaje}>
            <span>{e.mensaje}</span>
            <span className={`tag ${e.real ? 'ia' : 'ok'}`}>{e.real ? 'Fue a la IA' : 'Se resolvió sin IA'}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
