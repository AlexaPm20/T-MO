import Modal from '../../componentes/Modal'
import { DEPARTAMENTOS } from './datos'
import PixelSprite from './PixelSprite'

const NOMBRE_DEPTO = Object.fromEntries(DEPARTAMENTOS.map((d) => [d.id, d.nombre]))

export default function FichaAgente({ actor, estado, onCerrar }) {
  if (!actor) return null
  const departamento = NOMBRE_DEPTO[actor.depto]
  const esMascota = actor.tipo === 'mascota'
  const esNpc = actor.tipo === 'npc'
  const esPersonal = actor.tipo === 'personal'
  return (
    <Modal titulo={actor.nombre} ancho={540} onCerrar={onCerrar}>
      <div className="oficina-ficha">
        <div className="oficina-ficha-cab">
          <div className="oficina-ficha-sprite"><PixelSprite actor={actor} tamano={72} /></div>
          <div>
            <p className="oficina-ficha-rol">
              {esMascota ? (actor.especie === 'perro' ? 'Perro de la oficina' : 'Gata de la oficina')
                : esNpc ? actor.rol : esPersonal ? 'Agente personal' : actor.especialidad}
            </p>
            {actor.lider && <span className="tag p">Líder de {departamento}</span>}
            {departamento && !esPersonal && !esNpc && !esMascota && <span className="tag"> {departamento}</span>}
            <p className="sub">{estado}</p>
          </div>
        </div>

        {esPersonal && (
          <>
            <p><b>Representa a</b> {actor.persona}</p>
            <p className="sub">{actor.frase}</p>
            <p className="sub">Es una representación visual de la cuenta. No es un agente de IA ni ejecuta tareas.</p>
          </>
        )}

        {(esNpc || esMascota) && <p className="sub">{actor.frase}</p>}

        {actor.tipo === 'especialista' && (
          <>
            <p><b>Enfoque de hoy:</b> {actor.enfoque}</p>
            <h3>Qué revisa</h3>
            <div className="row envuelve">{actor.revisa.map((x) => <span key={x} className="tag">{x}</span>)}</div>
            <h3>Cuándo conviene llamarlo</h3>
            <p className="sub">{actor.cuando}</p>
            <h3>Módulos relacionados</h3>
            <div className="row envuelve">{actor.modulos.map((x) => <span key={x} className="tag p">{x}</span>)}</div>
            <h3>Qué no hace</h3>
            <p className="sub">{actor.noHace}</p>
          </>
        )}
      </div>
    </Modal>
  )
}
