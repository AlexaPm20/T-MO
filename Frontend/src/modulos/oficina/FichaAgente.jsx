import Modal from '../../componentes/Modal'
import Retrato3D from './Retrato3D'

export default function FichaAgente({ actor, estado, onCerrar }) {
  if (!actor) return null
  const mascota = actor.tipo === 'mascota'
  const d = actor.datos
  return (
    <Modal titulo={actor.nombre} ancho={480} onCerrar={onCerrar}>
      <div className="oficina-ficha">
        <div className="oficina-ficha-cab">
          <div className="oficina-ficha-sprite"><Retrato3D actor={actor} estado={estado} /></div>
          <div>
            <p className="oficina-ficha-rol">
              {mascota ? (actor.especie === 'perro' ? 'Perro de la oficina' : 'Gata de la oficina')
                : actor.lider ? 'Líder del proyecto' : 'Miembro del proyecto'}
            </p>
            {!mascota && (
              <span className={`tag ${actor.enLinea || actor.stick ? 'ok' : ''}`}>
                {actor.enLinea ? 'En línea' : actor.stick ? 'Stick encendido' : 'Fuera de línea'}
              </span>
            )}
            <p className="sub">{estado}</p>
          </div>
        </div>

        {mascota ? <p className="sub">{actor.frase}</p> : (
          <>
            <p><b>Representa a</b> {actor.persona}</p>
            <div className="oficina-cifras">
              <span><b>{d.actividades_en_curso}</b> actividades en curso</span>
              <span className={d.actividades_vencidas ? 'alerta' : ''}><b>{d.actividades_vencidas}</b> vencidas</span>
              <span className={d.incidentes_abiertos ? 'alerta' : ''}><b>{d.incidentes_abiertos}</b> incidentes abiertos</span>
            </div>
            <p className="sub">Es una representación visual de la cuenta: no ejecuta tareas ni consume IA.</p>
          </>
        )}
      </div>
    </Modal>
  )
}
