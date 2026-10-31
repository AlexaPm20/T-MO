// Rutas del módulo Actividades

/**
 * POST · Crea una actividad (solo líder).
 * Módulo: Actividades · Parte: modal «Nueva actividad».
 */
export const ACTIVIDADES = 'actividades/'

/**
 * GET · Actividades del proyecto.
 * Módulo: Actividades · Parte: tablero principal agrupado por estado.
 */
export const ACTIVIDADES_DEL_PROYECTO = (proyectoId) => `actividades/?proyecto=${proyectoId}`

/**
 * GET · Detalle de una actividad. PATCH · La edita. DELETE · La elimina (solo líder).
 * Módulo: Actividades y Calendario · Parte: panel lateral de detalle de la actividad;
 * en Calendario, el panel del día al abrir una actividad (modulos/calendario/DetalleDia.jsx).
 */
export const ACTIVIDAD = (id) => `actividades/${id}/`

/**
 * POST · Cambia el estado de la actividad.
 * Módulo: Actividades · Parte: selector/botones de estado en la tarjeta y en el panel de detalle.
 */
export const ACTIVIDAD_ESTADO = (id) => `actividades/${id}/estado/`

/**
 * POST · Registra un entregable (evidencia) de la actividad.
 * Módulo: Actividades · Parte: modal «Agregar entregable» desde la sección «Entregables» del panel de detalle.
 */
export const ACTIVIDAD_ENTREGABLES = (id) => `actividades/${id}/entregables/`
