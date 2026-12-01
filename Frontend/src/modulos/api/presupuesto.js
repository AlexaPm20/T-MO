// Rutas del módulo Presupuesto (líder y miembro)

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
 * GET · Detalle de un gasto. PATCH · Corrige un gasto pendiente o rechazado (vuelve a pendiente). DELETE · Lo elimina.
 * Módulo: Presupuesto · Parte: detalle y edición de un gasto.
 */
export const GASTO = (id) => `gastos/${id}/`

/**
 * POST · El líder aprueba un gasto pendiente.
 * Módulo: Presupuesto · Parte: botón Aprobar del ticket.
 */
export const GASTO_APROBAR = (id) => `gastos/${id}/aprobar/`

/**
 * POST {nota} · El líder rechaza un gasto pendiente; el motivo es obligatorio.
 * Módulo: Presupuesto · Parte: modal Rechazar gasto.
 */
export const GASTO_RECHAZAR = (id) => `gastos/${id}/rechazar/`
