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
 * GET · Detalle de una actividad (registra la vista del usuario). PATCH · La edita. DELETE · La elimina (solo líder).
 * Módulo: Actividades y Calendario · Parte: panel lateral de detalle (modulos/actividades/DetalleActividad.jsx);
 * en Calendario, el panel del día al abrir una actividad (modulos/calendario/DetalleDia.jsx).
 */
export const ACTIVIDAD = (id) => `actividades/${id}/`

/**
 * POST · Cambia el estado de la actividad.
 * Módulo: Actividades · Parte: selector/botones de estado en la tarjeta y en el panel de detalle.
 */
export const ACTIVIDAD_ESTADO = (id) => `actividades/${id}/estado/`

/**
 * POST · Registra un entregable de la actividad: { nombre, tipo: 'enlace' | 'archivo', url }.
 * Los archivos se suben antes con ARCHIVOS (carpeta «entregables») y se guarda la URL que devuelve.
 * Módulo: Actividades · Parte: sección «Entregables» del panel de detalle.
 */
export const ACTIVIDAD_ENTREGABLES = (id) => `actividades/${id}/entregables/`

/**
 * DELETE · Quita un entregable subido por error (quien lo subió o un líder), solo si la actividad no está terminada.
 * Módulo: Actividades · Parte: la ✕ de cada entregable en «Tu trabajo» del panel de detalle.
 */
export const ACTIVIDAD_ENTREGABLE = (id, entregable) => `actividades/${id}/entregables/${entregable}/`

/**
 * POST · «Marcar como terminada»: { entregables: [{ nombre, tipo, url }] }. Guarda los archivos y enlaces que se
 * juntaron (los archivos ya subidos con ARCHIVOS) y termina la actividad, todo o nada. Regresa la actividad.
 * Módulo: Actividades · Parte: botón «Marcar como terminada» de «Tu trabajo» en el panel de detalle.
 */
export const ACTIVIDAD_ENTREGAR = (id) => `actividades/${id}/entregar/`
