import Adjuntos from './Adjuntos'
import { useSesion } from '../auth/contexto'

// Insertar en el detalle de Actividad; no depende de que su pantalla esté terminada.
export default function Entregables({ actividad, alCambiar }) {
  const { usuario } = useSesion()
  return <Adjuntos clave={['entregables', actividad.id]} registros={actividad.entregables ?? []}
    rutaCrear={`actividades/${actividad.id}/entregables/`} carpeta="entregables"
    puedeAdjuntar={usuario.rol === 'lider' || actividad.responsable === usuario.id} alCambiar={alCambiar} />
}
