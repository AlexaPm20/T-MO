import Icono from '../layout/Icono'
import { useProyectoActivo } from '../layout/proyectoActivo'

// Aviso de módulo en construcción
export default function Proximamente({ titulo, modulo, icono }) {
  const { proyecto } = useProyectoActivo()
  return (
    <>
      <div className="top">
        <div>
          <h1>{titulo}</h1>
          <p className="sub">{proyecto ? proyecto.nombre : 'Sin proyecto seleccionado'}</p>
        </div>
      </div>
      <div className="card proximamente">
        <Icono nombre={icono} />
        <b>Próximamente módulo de {modulo}</b>
      </div>
    </>
  )
}
