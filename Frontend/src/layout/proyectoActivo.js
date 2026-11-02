import { createContext, useContext } from 'react'

export const ProyectoContext = createContext(null)

// Proyecto elegido en el sidebar
export const useProyectoActivo = () => useContext(ProyectoContext)

// Mi rol en el proyecto activo: una cuenta puede ser líder en unos proyectos y miembro en otros
export const useRol = () => useContext(ProyectoContext)?.rol ?? 'miembro'
