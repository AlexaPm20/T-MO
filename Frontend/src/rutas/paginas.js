// Cargadores por ruta: App los usa con React.lazy y el menú/presentación los precargan sin bloquear.
export const cargadores = {
  dashboard: () => import('../modulos/dashboard/DashboardPage'),
  proyectos: () => import('../modulos/proyectos/ProyectosPage'),
  actividades: () => import('../modulos/actividades/ActividadesPage'),
  calendario: () => import('../modulos/calendario/CalendarioPage'),
  'usuarios-equipos': () => import('../modulos/usuarios-equipos/UsuariosEquiposPage'),
  reportes: () => import('../modulos/reportes/ReportesPage'),
  minutas: () => import('../modulos/minutas/MinutasPage'),
  archivos: () => import('../modulos/archivos/ArchivosPage'),
  incidentes: () => import('../modulos/incidentes/IncidentesPage'),
  presupuesto: () => import('../modulos/presupuesto/PresupuestoPage'),
  agente: () => import('../modulos/agente/AgentePage'),
  perfil: () => import('../modulos/perfil/PerfilPage'),
  notificaciones: () => import('../modulos/notificaciones/NotificacionesPage'),
  invitaciones: () => import('../modulos/invitaciones/InvitacionesPage'),
  'agente/historial': () => import('../modulos/agente/HistorialAgentePage'),
  consolaLayout: () => import('../consola/ConsolaLayout'),
  consolaInicio: () => import('../consola/InicioConsola'),
  consolaChat: () => import('../consola/ChatConsola'),
  consolaBanco: () => import('../consola/BancoConsola'),
  consolaGuia: () => import('../consola/GuiaConsola'),
  consolaVoz: () => import('../consola/VozConsola'),
  consolaRegistro: () => import('../consola/RegistroConsola'),
  consolaAprendizaje: () => import('../consola/AprendizajeConsola'),
  consolaConocimiento: () => import('../consola/conocimiento/DetalleConocimiento'),
}

export function precargarRuta(ruta) {
  cargadores[ruta]?.().catch(() => undefined)
}

export function precargarRutas(rutas = Object.keys(cargadores)) {
  return Promise.allSettled(rutas.map((ruta) => cargadores[ruta]?.()))
}
