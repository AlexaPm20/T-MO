// Calienta en segundo plano lo que se usa al abrir el proyecto activo. No bloquea la primera pantalla y no descarga
// archivos grandes: los PDF, Word y evidencias se cachean cuando se abren por primera vez.
import { queryClient } from './queryClient'
import { api } from './cliente'
import {
  ACTIVIDADES_DEL_PROYECTO, ARCHIVOS_DEL_PROYECTO, ENTREGABLES_DEL_PROYECTO, EQUIPOS_DEL_PROYECTO,
  FUNCIONES_DEL_PROYECTO, GASTOS_DEL_PROYECTO, INCIDENTES_DEL_PROYECTO, MINUTAS_DEL_PROYECTO,
  NOTIFICACIONES, PLANTILLAS_DE, PROYECTO_CALENDARIO, PROYECTO_COLABORADORES, PROYECTO_DASHBOARD,
  PROYECTO_MIEMBROS, PROYECTO_PRESUPUESTO, REPORTES_DEL_PROYECTO, REUNIONES_DEL_PROYECTO,
} from '../modulos/api'
import { precargarRutas } from '../rutas/paginas'

const RUTAS = ['dashboard', 'proyectos', 'actividades', 'calendario', 'reportes', 'minutas', 'archivos',
  'incidentes', 'presupuesto']

let ultimoProyecto = null
export const olvidarPrecalentamiento = () => { ultimoProyecto = null }

function rangoMes() {
  const hoy = new Date()
  const primero = new Date(hoy.getFullYear(), hoy.getMonth(), 1)
  const inicio = new Date(primero)
  inicio.setDate(1 - ((primero.getDay() + 6) % 7))
  const fin = new Date(inicio)
  const ultimoDia = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0)
  fin.setDate(inicio.getDate() + Math.ceil((((primero.getDay() + 6) % 7) + ultimoDia.getDate()) / 7) * 7 - 1)
  const aIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return [aIso(inicio), aIso(fin)]
}

// La primera visita no puede pintar desde caché; esta preparación deja lista la segunda y las pantallas del proyecto.
export async function precalentarProyecto(proyectoId, rol) {
  if (!proyectoId || ultimoProyecto === proyectoId) return
  ultimoProyecto = proyectoId
  const conexion = navigator.connection
  if (conexion?.saveData || ['slow-2g', '2g'].includes(conexion?.effectiveType)) return
  if (!navigator.onLine) return

  // Los módulos son pequeños comparados con los visores de documentos; se piden sin bloquear la pantalla actual.
  precargarRutas(RUTAS).catch(() => undefined)

  const [desde, hasta] = rangoMes()
  const consulta = (queryKey, queryFn) => queryClient.prefetchQuery({
    queryKey, queryFn, staleTime: 5 * 60 * 1000,
  }).catch(() => null)

  const tareas = [
    consulta(['miembros', proyectoId], () => api(PROYECTO_MIEMBROS(proyectoId))),
    consulta(['funciones', proyectoId], () => api(FUNCIONES_DEL_PROYECTO(proyectoId))),
    consulta(['equipos', proyectoId], () => api(EQUIPOS_DEL_PROYECTO(proyectoId))),
    consulta(['actividades', proyectoId], () => api(ACTIVIDADES_DEL_PROYECTO(proyectoId))),
    consulta(['colaboradores', proyectoId], () => api(PROYECTO_COLABORADORES(proyectoId))),
    consulta(['archivos-proyecto', proyectoId], () => api(ARCHIVOS_DEL_PROYECTO(proyectoId))),
    consulta(['calendario', proyectoId, desde, hasta], () => api(PROYECTO_CALENDARIO(proyectoId, desde, hasta))),
    consulta(['reuniones', proyectoId], () => api(REUNIONES_DEL_PROYECTO(proyectoId))),
    consulta(['documentos', 'reporte', proyectoId, false], () => api(REPORTES_DEL_PROYECTO(proyectoId, false))),
    consulta(['documentos', 'minuta', proyectoId, false], () => api(MINUTAS_DEL_PROYECTO(proyectoId, false))),
    consulta(['plantillas', 'reporte', proyectoId], () => api(PLANTILLAS_DE('reporte', proyectoId))),
    consulta(['plantillas', 'minuta', proyectoId], () => api(PLANTILLAS_DE('minuta', proyectoId))),
    consulta(['entregables', proyectoId], () => api(ENTREGABLES_DEL_PROYECTO(proyectoId))),
    consulta(['incidentes', proyectoId, false], () => api(INCIDENTES_DEL_PROYECTO(proyectoId, '', false))),
    consulta(['notificaciones', 'recientes', 10], () => api(NOTIFICACIONES({ limite: 10 }))),
    consulta(['presupuesto', proyectoId], () => api(PROYECTO_PRESUPUESTO(proyectoId))),
    consulta(['gastos', proyectoId, false], () => api(GASTOS_DEL_PROYECTO(proyectoId, false))),
  ]
  if (rol === 'lider') {
    tareas.push(consulta(['dashboard', proyectoId], () => api(PROYECTO_DASHBOARD(proyectoId))))
  }
  await Promise.allSettled(tareas)
}

// Se ejecuta después del primer renderizado; si el navegador está ocupado, espera al tiempo muerto.
export function programarPrecalentamiento(proyectoId, rol) {
  if (!proyectoId) return () => {}
  let cancelado = false
  let temporizador = null
  const ejecutar = () => {
    if (cancelado) return
    if ('requestIdleCallback' in window) {
      temporizador = window.requestIdleCallback(() => { if (!cancelado) precalentarProyecto(proyectoId, rol) }, { timeout: 4000 })
    } else {
      temporizador = setTimeout(() => { if (!cancelado) precalentarProyecto(proyectoId, rol) }, 1800)
    }
  }
  // Un pequeño respiro para que la pantalla actual termine de pintar antes de pedir datos secundarios.
  const arranque = setTimeout(ejecutar, 1200)
  return () => {
    cancelado = true
    clearTimeout(arranque)
    if (temporizador && 'cancelIdleCallback' in window) window.cancelIdleCallback(temporizador)
    else if (temporizador) clearTimeout(temporizador)
  }
}
