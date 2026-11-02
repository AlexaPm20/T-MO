// Rutas del módulo Notificaciones

/**
 * GET · Notificaciones del usuario. Filtros: noLeidas (solo pendientes), orden ('recientes' o 'antiguas') y limite.
 * Módulo: Notificaciones · Parte: modal de la campana (layout/Cabecera.jsx) y lista de la página principal.
 */
export const NOTIFICACIONES = ({ noLeidas = false, orden = 'recientes', limite } = {}) =>
  `notificaciones/?orden=${orden}${noLeidas ? '&no_leidas=1' : ''}${limite ? `&limite=${limite}` : ''}`

/**
 * POST · Marca una notificación como leída.
 * Módulo: Notificaciones · Parte: clic en una notificación del modal o de la página principal.
 */
export const NOTIFICACION_LEER = (id) => `notificaciones/${id}/leer/`

/**
 * GET · Conteo de notificaciones no leídas.
 * Módulo: layout · Parte: contador de la campana en la barra superior (layout/Cabecera.jsx).
 */
export const NOTIFICACIONES_RESUMEN = 'notificaciones/resumen/'

/**
 * POST · Marca todas las notificaciones como leídas.
 * Módulo: Notificaciones · Parte: botón «Marcar todas como leídas» del modal y de la página principal.
 */
export const NOTIFICACIONES_LEER_TODAS = 'notificaciones/leer-todas/'
