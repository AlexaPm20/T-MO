// Rutas del módulo Incidentes

/**
 * POST · Reporta un incidente.
 * Módulo: Incidentes · Parte: modal «Reportar incidente».
 */
export const INCIDENTES = 'incidentes/'

/**
 * GET · Incidentes del proyecto, opcionalmente filtrados por estado. Sin los archivados; con archivados = true, solo esos.
 * Módulo: Incidentes · Parte: lista de la página principal, su filtro por estado y el filtro «Archivados».
 */
export const INCIDENTES_DEL_PROYECTO = (proyectoId, estado, archivados) =>
  `incidentes/?proyecto=${proyectoId}${estado ? `&estado=${estado}` : ''}${archivados ? '&archivados=1' : ''}`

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

/**
 * POST · Adjunta la evidencia de un incidente que se reportó sin ella; quien lo reportó o un líder del proyecto.
 * Módulo: Incidentes · Parte: botón «Adjuntar evidencia» del detalle del incidente.
 */
export const INCIDENTE_EVIDENCIA = (id) => `incidentes/${id}/evidencia/`

/**
 * POST · Archiva ({ archivado: true }) o desarchiva ({ archivado: false }) un incidente; solo el líder del proyecto.
 * Módulo: Incidentes · Parte: botón de archivar (ícono) del detalle del incidente.
 */
export const INCIDENTE_ARCHIVAR = (id) => `incidentes/${id}/archivar/`
