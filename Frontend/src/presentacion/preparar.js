// Prepara la demo sin bloquear: rutas, consultas estables y motores pesados. Los errores de una consulta no
// detienen las demás; si algo falla, la app lo cargará al abrir esa pantalla.
import { queryClient } from '../conexion/queryClient'
import { api } from '../conexion/cliente'
import {
  ACTIVIDADES_DEL_PROYECTO, ARCHIVOS_DEL_PROYECTO, ENTREGABLES_DEL_PROYECTO, EQUIPOS_DEL_PROYECTO,
  FUNCIONES_DEL_PROYECTO, GASTOS_DEL_PROYECTO, INCIDENTES_DEL_PROYECTO, INVITACIONES, MINUTAS_DEL_PROYECTO,
  NOTIFICACIONES, PLANTILLAS_DE, PROYECTO_CALENDARIO, PROYECTO_COLABORADORES, PROYECTO_DASHBOARD,
  PROYECTO_INVITACIONES, PROYECTO_MIEMBROS, PROYECTO_PRESUPUESTO, REPORTES_DEL_PROYECTO, REUNIONES_DEL_PROYECTO,
} from '../modulos/api'
import { precargarRutas } from '../rutas/paginas'

const RUTAS_DEMO = ['dashboard', 'proyectos', 'actividades', 'calendario', 'usuarios-equipos', 'reportes',
  'minutas', 'archivos', 'incidentes', 'presupuesto', 'agente', 'perfil', 'notificaciones', 'invitaciones']

const iso = (fecha) => `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`

function fechasCalendario() {
  const hoy = new Date()
  const primero = new Date(hoy.getFullYear(), hoy.getMonth(), 1)
  const inicio = new Date(primero)
  inicio.setDate(1 - ((primero.getDay() + 6) % 7))
  const fin = new Date(inicio)
  fin.setDate(inicio.getDate() + Math.ceil((((primero.getDay() + 6) % 7) + new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate()) / 7) * 7 - 1)
  return [iso(inicio), iso(fin)]
}

async function consulta(queryKey, queryFn) {
  try {
    await queryClient.prefetchQuery({ queryKey, queryFn, staleTime: 5 * 60 * 1000 })
  } catch {
    // Una consulta sin permiso o sin red no debe romper la preparación.
  }
}

export async function prepararPresentacion({ proyectoId, rol, onPaso = () => {} }) {
  const paso = (clave, etiqueta, estado) => onPaso({ clave, etiqueta, estado })
  const ahorro = typeof navigator !== 'undefined' && navigator.connection?.saveData

  paso('rutas', 'Cargando las páginas', 'cargando')
  await precargarRutas(RUTAS_DEMO)
  paso('rutas', 'Cargando las páginas', 'listo')

  if (!proyectoId) {
    for (const [clave, etiqueta] of [
      ['proyecto', 'Proyectos, tablero y equipo'], ['calendario', 'Calendario y reuniones'],
      ['documentos', 'Reportes, minutas y archivos'], ['incidentes', 'Incidentes y avisos'],
    ]) paso(clave, etiqueta, 'omitido')
  } else {
    paso('proyecto', 'Proyectos, tablero y equipo', 'cargando')
    await Promise.all([
      consulta(['miembros', proyectoId], () => api(PROYECTO_MIEMBROS(proyectoId))),
      consulta(['funciones', proyectoId], () => api(FUNCIONES_DEL_PROYECTO(proyectoId))),
      consulta(['equipos', proyectoId], () => api(EQUIPOS_DEL_PROYECTO(proyectoId))),
      consulta(['actividades', proyectoId], () => api(ACTIVIDADES_DEL_PROYECTO(proyectoId))),
      consulta(['colaboradores', proyectoId], () => api(PROYECTO_COLABORADORES(proyectoId))),
      consulta(['archivos-proyecto', proyectoId], () => api(ARCHIVOS_DEL_PROYECTO(proyectoId))),
      ...(rol === 'lider' ? [
        consulta(['dashboard', proyectoId], () => api(PROYECTO_DASHBOARD(proyectoId))),
        consulta(['presupuesto', proyectoId], () => api(PROYECTO_PRESUPUESTO(proyectoId))),
        consulta(['gastos', proyectoId, false], () => api(GASTOS_DEL_PROYECTO(proyectoId, false))),
        consulta(['invitaciones-proyecto', proyectoId], () => api(PROYECTO_INVITACIONES(proyectoId))),
      ] : []),
    ])
    paso('proyecto', 'Proyectos, tablero y equipo', 'listo')

    paso('calendario', 'Calendario y reuniones', 'cargando')
    const [desde, hasta] = fechasCalendario()
    await Promise.all([
      consulta(['calendario', proyectoId, desde, hasta], () => api(PROYECTO_CALENDARIO(proyectoId, desde, hasta))),
      consulta(['reuniones', proyectoId], () => api(REUNIONES_DEL_PROYECTO(proyectoId))),
    ])
    paso('calendario', 'Calendario y reuniones', 'listo')

    paso('documentos', 'Reportes, minutas y archivos', 'cargando')
    await Promise.all([
      consulta(['documentos', 'reporte', proyectoId, false], () => api(REPORTES_DEL_PROYECTO(proyectoId, false))),
      consulta(['documentos', 'minuta', proyectoId, false], () => api(MINUTAS_DEL_PROYECTO(proyectoId, false))),
      consulta(['plantillas', 'reporte', proyectoId], () => api(PLANTILLAS_DE('reporte', proyectoId))),
      consulta(['plantillas', 'minuta', proyectoId], () => api(PLANTILLAS_DE('minuta', proyectoId))),
      consulta(['entregables', proyectoId], () => api(ENTREGABLES_DEL_PROYECTO(proyectoId))),
    ])
    paso('documentos', 'Reportes, minutas y archivos', 'listo')

    paso('incidentes', 'Incidentes y avisos', 'cargando')
    await Promise.all([
      consulta(['incidentes', proyectoId, false], () => api(INCIDENTES_DEL_PROYECTO(proyectoId, '', false))),
      consulta(['invitaciones'], () => api(INVITACIONES)),
      consulta(['notificaciones', 'recientes', 10], () => api(NOTIFICACIONES({ limite: 10 }))),
    ])
    paso('incidentes', 'Incidentes y avisos', 'listo')
  }

  paso('motores', 'Word, PDF y Excel', 'cargando')
  await Promise.allSettled([
    import('../utilidades/word').then(({ cargarSuperDoc }) => cargarSuperDoc()),
    import('../utilidades/pdf'),
    import('xlsx'),
  ])
  paso('motores', 'Word, PDF y Excel', 'listo')

  paso('oficina', 'Oficina 3D', 'cargando')
  if (ahorro) {
    paso('oficina', 'Oficina 3D (omitida por ahorro de datos)', 'omitido')
  } else {
    await Promise.allSettled([
      import('../modulos/oficina/OficinaAgente'),
      import('../modulos/oficina/modelos/oficina.glb?url').then((m) => fetch(m.default).then((r) => r.arrayBuffer())),
      import('../modulos/oficina/modelos/kaykit.glb?url').then((m) => fetch(m.default).then((r) => r.arrayBuffer())),
    ])
    paso('oficina', 'Oficina 3D', 'listo')
  }

  return true
}
