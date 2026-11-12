// Rutas del módulo Presupuesto (solo líder)

/**
 * GET · Resumen del presupuesto del proyecto: asignado, gastado y disponible.
 * Módulo: Presupuesto · Parte: tarjetas de resumen de la página principal.
 */
export const PROYECTO_PRESUPUESTO = (proyectoId) => `proyectos/${proyectoId}/presupuesto/`

/**
 * POST · Registra un gasto.
 * Módulo: Presupuesto · Parte: modal «Registrar gasto».
 */
export const GASTOS = 'gastos/'

/**
 * GET · Gastos del proyecto, sin los archivados; con archivados = true, solo esos.
 * Módulo: Presupuesto · Parte: tabla «Gastos» de la página principal y su filtro «Archivados».
 */
export const GASTOS_DEL_PROYECTO = (proyectoId, archivados) => `gastos/?proyecto=${proyectoId}${archivados ? '&archivados=1' : ''}`

/**
 * POST · Archiva ({ archivado: true }) o desarchiva ({ archivado: false }) un gasto; solo el líder. Sigue contando en el presupuesto.
 * Módulo: Presupuesto · Parte: botón de archivar (ícono) del detalle del gasto.
 */
export const GASTO_ARCHIVAR = (id) => `gastos/${id}/archivar/`

/**
 * GET · Detalle de un gasto.
 * Módulo: Presupuesto · Parte: detalle de una fila de la tabla «Gastos».
 */
export const GASTO = (id) => `gastos/${id}/`
