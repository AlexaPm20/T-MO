// Rutas del módulo Notificaciones

/**
 * GET · Notificaciones del usuario; con noLeidas=true solo las pendientes.
 * Módulo: Notificaciones · Parte: lista de la página principal (modulos/notificaciones/NotificacionesPage.jsx).
 */
export const NOTIFICACIONES = (noLeidas) => `notificaciones/${noLeidas ? '?no_leidas=1' : ''}`

/**
 * GET · Conteo de notificaciones no leídas.
 * Módulo: layout · Parte: contador de la campana en el menú lateral (layout/Sidebar.jsx).
 */
export const NOTIFICACIONES_RESUMEN = 'notificaciones/resumen/'

/**
 * POST · Marca todas las notificaciones como leídas.
 * Módulo: Notificaciones · Parte: botón «Marcar todas como leídas» de la página principal.
 */
export const NOTIFICACIONES_LEER_TODAS = 'notificaciones/leer-todas/'
