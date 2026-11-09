// Utilidades compartidas del módulo Actividades (tablero, formulario y detalle)
import { hoyIso } from '../../utilidades/formato'

// Clase de la etiqueta de cada prioridad
export const CLASE_PRIORIDAD = { baja: '', media: 'p', alta: 'warn', urgente: 'bad' }

// Sin terminar y con la fecha límite ya pasada
export const vencida = (a) => a.estado !== 'terminada' && a.fecha_limite < hoyIso()

// Vuelve a pedir todo lo que muestra actividades: tablero, detalle, dashboard y calendario
export function refrescarActividades(cliente, proyectoId) {
  for (const clave of ['actividades', 'dashboard', 'calendario']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
  cliente.invalidateQueries({ queryKey: ['actividad'] })
}
