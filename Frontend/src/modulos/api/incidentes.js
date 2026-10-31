// Rutas del módulo Incidentes

/**
 * POST · Reporta un incidente.
 * Módulo: Incidentes · Parte: modal «Reportar incidente».
 */
export const INCIDENTES = 'incidentes/'

/**
 * GET · Incidentes del proyecto, opcionalmente filtrados por estado.
 * Módulo: Incidentes · Parte: lista de la página principal y su filtro por estado.
 */
export const INCIDENTES_DEL_PROYECTO = (proyectoId, estado) => `incidentes/?proyecto=${proyectoId}${estado ? `&estado=${estado}` : ''}`

/**
 * GET · Detalle de un incidente.
 * Módulo: Incidentes · Parte: panel/modal de detalle del incidente.
 */
export const INCIDENTE = (id) => `incidentes/${id}/`

/**
 * POST · Cambia el estado del incidente.
 * Módulo: Incidentes · Parte: selector de estado del detalle del incidente.
 */
export const INCIDENTE_ESTADO = (id) => `incidentes/${id}/estado/`
