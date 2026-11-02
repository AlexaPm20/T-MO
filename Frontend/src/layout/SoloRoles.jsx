import { Navigate } from 'react-router-dom'
import { inicioDe } from './menu'
import { useProyectoActivo } from './proyectoActivo'

// Redirige si mi rol en el proyecto activo no tiene acceso al módulo
export default function SoloRoles({ roles, requiereProyecto, children }) {
  const { proyecto, rol, cargando } = useProyectoActivo()
  if (cargando) return null
  if (requiereProyecto && !proyecto) return <Navigate to="/proyectos" replace />
  return roles.includes(rol) ? children : <Navigate to={inicioDe(rol)} replace />
}
