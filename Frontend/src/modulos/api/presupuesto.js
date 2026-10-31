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
 * GET · Gastos del proyecto.
 * Módulo: Presupuesto · Parte: tabla «Gastos» de la página principal.
 */
export const GASTOS_DEL_PROYECTO = (proyectoId) => `gastos/?proyecto=${proyectoId}`

/**
 * GET · Detalle de un gasto.
 * Módulo: Presupuesto · Parte: detalle de una fila de la tabla «Gastos».
 */
export const GASTO = (id) => `gastos/${id}/`
