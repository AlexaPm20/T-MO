// Librerías
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { BOOTSTRAP } from '../modulos/api'

// Proyecto activo
import { ProyectoContext } from './proyectoActivo'

const CLAVE = 'gestion-equipos.proyecto'

// Lee el último proyecto elegido
function leerGuardado() {
  try {
    return Number(localStorage.getItem(CLAVE)) || null
  } catch {
    return null
  }
}

// Mantiene el proyecto activo. Proyectos viene del mismo arranque que la sesión: una sola petición.
export default function ProyectoProvider({ children }) {
  const { data: bootstrap, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['bootstrap'],
    queryFn: () => api(BOOTSTRAP),
    staleTime: 5 * 60 * 1000,
    refetchInterval: false,
  })
  const proyectos = useMemo(() => bootstrap?.proyectos ?? [], [bootstrap?.proyectos])
  const [elegido, setElegido] = useState(leerGuardado)

  const valor = useMemo(() => {
    const proyecto = proyectos.find((p) => p.id === elegido) ?? proyectos[0] ?? null
    const setProyectoId = (id) => {
      setElegido(id)
      try {
        localStorage.setItem(CLAVE, String(id))
      } catch {
        // sin almacenamiento: la elección dura lo que la pestaña
      }
    }
    return { proyectos, proyecto, setProyectoId, rol: proyecto?.mi_rol ?? 'miembro', cargando: isLoading,
      error: isError ? error : null, reintentar: refetch }
  }, [proyectos, elegido, isLoading, isError, error, refetch])

  return <ProyectoContext.Provider value={valor}>{children}</ProyectoContext.Provider>
}
