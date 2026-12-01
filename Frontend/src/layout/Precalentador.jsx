import { useEffect } from 'react'
import { useSesion } from '../auth/contexto'
import { programarPrecalentamiento } from '../conexion/precalentamiento'
import { useProyectoActivo } from './proyectoActivo'

// Prepara el proyecto activo en segundo plano, sin mostrar botones ni bloquear la pantalla.
export default function Precalentador() {
  const { proyecto, rol, cargando } = useProyectoActivo()
  const { usuario, pestanaBloqueada } = useSesion()
  useEffect(() => {
    if (!usuario || !proyecto?.id || cargando || pestanaBloqueada) return undefined
    return programarPrecalentamiento(proyecto.id, rol)
  }, [usuario, proyecto?.id, rol, cargando, pestanaBloqueada])
  return null
}
