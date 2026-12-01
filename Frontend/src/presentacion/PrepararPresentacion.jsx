// Ventana de preparación para la demo: calienta páginas, datos y motores pesados sin bloquear la app.
import { CheckCircle2, Circle, LoaderCircle, MinusCircle, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import Modal from '../componentes/Modal'
import { useProyectoActivo } from '../layout/proyectoActivo'
import { prepararPresentacion } from './preparar'
import './presentacion.css'

const PASOS = [
  ['rutas', 'Páginas de la app'],
  ['proyecto', 'Proyecto, tablero y equipo'],
  ['calendario', 'Calendario y reuniones'],
  ['documentos', 'Reportes, minutas y archivos'],
  ['incidentes', 'Incidentes y avisos'],
  ['medios', 'Archivos y previsualizaciones'],
  ['motores', 'Word, PDF y Excel'],
  ['oficina', 'Oficina 3D'],
]

const ICONOS = { cargando: LoaderCircle, listo: CheckCircle2, omitido: MinusCircle, error: TriangleAlert }

export default function PrepararPresentacion({ onCerrar }) {
  const { proyecto, rol } = useProyectoActivo() ?? {}
  const activo = useRef(true)
  const [estados, setEstados] = useState(() => Object.fromEntries(PASOS.map(([clave]) => [clave, 'pendiente'])))
  const [terminado, setTerminado] = useState(false)
  const [fallo, setFallo] = useState('')

  useEffect(() => {
    activo.current = true
    ;(async () => {
      try {
        await prepararPresentacion({
          proyectoId: proyecto?.id,
          rol,
          onPaso: ({ clave, estado }) => {
            if (activo.current) setEstados((previos) => ({ ...previos, [clave]: estado }))
          },
        })
        if (activo.current) setTerminado(true)
      } catch (e) {
        if (activo.current) setFallo(e.message || 'No se pudo completar la preparación.')
      }
    })()
    return () => { activo.current = false }
  }, [proyecto?.id, rol])

  const cerrar = () => { activo.current = false; onCerrar() }
  const completados = PASOS.filter(([clave]) => ['listo', 'omitido'].includes(estados[clave])).length

  return <Modal titulo="Preparar presentación" ancho={620} onCerrar={cerrar} className="preparar-modal">
    <div className="preparar-intro">
      <p>Dejamos listas las páginas, los datos y las previsualizaciones que vas a mostrar. La app sigue funcionando mientras termina. Si se cae la red, mantén esta pestaña abierta; el contenido guardado seguirá disponible.</p>
      <div className="preparar-barra" role="progressbar" aria-valuemin={0} aria-valuemax={PASOS.length}
        aria-valuenow={completados} aria-label="Avance de la preparación"><i style={{ width: `${(completados / PASOS.length) * 100}%` }} /></div>
    </div>
    <ul className="preparar-lista">
      {PASOS.map(([clave, etiqueta]) => {
        const estado = estados[clave]
        const Icono = ICONOS[estado] ?? Circle
        return <li key={clave} className={`preparar-paso ${estado}`}>
          <Icono size={18} className={estado === 'cargando' ? 'gira' : undefined} aria-hidden="true" />
          <span>{etiqueta}</span>
          <small>{estado === 'listo' ? 'Listo' : estado === 'cargando' ? 'Preparando…'
            : estado === 'omitido' ? 'Omitido' : estado === 'error' ? 'No se pudo preparar' : 'En espera'}</small>
        </li>
      })}
    </ul>
    {fallo && <p className="error" role="alert">{fallo}</p>}
    <div className="preparar-pie">
      <p className="sub">{terminado ? 'Todo listo. Ya puedes presentar.' : 'Puedes cerrar; la preparación continúa en segundo plano.'}</p>
      <button type="button" className="btn" onClick={cerrar}>{terminado ? 'Cerrar' : 'Cerrar y seguir'}</button>
    </div>
  </Modal>
}
