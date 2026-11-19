// Librerías
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { M5_PROYECTO, PROYECTOS } from '../modulos/api'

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

// Mantiene el proyecto activo
export default function ProyectoProvider({ children }) {
  // La API solo devuelve los proyectos de los que soy parte, con mi rol en cada uno
  const { data: proyectos = [], isLoading, isSuccess } = useQuery({ queryKey: ['proyectos'], queryFn: () => api(PROYECTOS) })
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
    return { proyectos, proyecto, setProyectoId, rol: proyecto?.mi_rol ?? 'miembro', cargando: isLoading }
  }, [proyectos, elegido, isLoading])

  const proyectoId = valor.proyecto?.id ?? null
  useEffect(() => {
    if (!isSuccess) return
    api(M5_PROYECTO, { metodo: 'PUT', datos: { proyecto: proyectoId } }).catch(() => {
      // La selección local sigue disponible si el servidor está desconectado.
    })
  }, [isSuccess, proyectoId])

  return <ProyectoContext.Provider value={valor}>{children}</ProyectoContext.Provider>
}
