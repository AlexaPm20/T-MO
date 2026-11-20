// Utilidades compartidas del módulo Actividades (tablero, formulario y detalle)
import { hoyIso } from '../../utilidades/formato'

// Clase de la etiqueta de cada prioridad
export const CLASE_PRIORIDAD = { baja: '', media: 'p', alta: 'warn', urgente: 'bad' }

// Sin terminar y con la fecha límite ya pasada
export const vencida = (a) => a.estado !== 'terminada' && a.fecha_limite < hoyIso()

// Días desde una fecha base para una fecha "AAAA-MM-DD" (sin horario de verano de por medio)
export const dia = (iso) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 864e5
}

// Avance estimado (0–100): pendiente 0, terminada 100 y en proceso según el tiempo transcurrido entre el inicio y la
// fecha límite, acotado entre 5 y 95 para que no parezca sin empezar ni terminada
export function avance(a) {
  if (a.estado === 'terminada') return 100
  if (a.estado !== 'en_proceso') return 0
  const total = dia(a.fecha_limite) - dia(a.fecha_inicio) + 1
  const pasado = dia(hoyIso()) - dia(a.fecha_inicio) + 1
  return Math.round(Math.min(95, Math.max(5, (pasado / total) * 100)))
}

// Vuelve a pedir todo lo que muestra actividades: tablero, detalle, dashboard y calendario
export function refrescarActividades(cliente, proyectoId) {
  for (const clave of ['actividades', 'dashboard', 'calendario']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
  cliente.invalidateQueries({ queryKey: ['actividad'] })
}
