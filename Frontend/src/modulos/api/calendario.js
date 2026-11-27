// Rutas del módulo Calendario (actividades con fecha límite y reuniones)

/**
 * GET · Eventos del proyecto (fechas límite y reuniones) entre dos fechas ISO.
 * Módulo: Calendario · Parte: cuadrícula mensual de la página principal (modulos/calendario/CalendarioPage.jsx).
 */
export const PROYECTO_CALENDARIO = (proyectoId, desde, hasta) => `proyectos/${proyectoId}/calendario/?desde=${desde}&hasta=${hasta}`

/**
 * POST · Agenda (líder) o propone (miembro) una reunión.
 * Módulo: Calendario · Parte: modal «Agendar reunión» / «Proponer reunión» (modulos/calendario/FormReunion.jsx).
 */
export const REUNIONES = 'reuniones/'

/**
 * GET · Reuniones del proyecto.
 * Módulo: Calendario · Parte: página principal (sección «Reuniones propuestas por aprobar» / «Mis propuestas»)
 * y panel del día (modulos/calendario/DetalleDia.jsx).
 */
export const REUNIONES_DEL_PROYECTO = (proyectoId) => `reuniones/?proyecto=${proyectoId}`

/**
 * GET · Detalle de una reunión.
 * Módulo: Calendario · Parte: panel del día al abrir una reunión.
 */
export const REUNION = (id) => `reuniones/${id}/`

/**
 * POST · El líder aprueba o rechaza una reunión propuesta ({ aprobar }).
 * Módulo: Calendario · Parte: botones aprobar/rechazar de «Reuniones propuestas por aprobar».
 */
export const REUNION_DECISION = (id) => `reuniones/${id}/decision/`

/**
 * POST · El líder da por terminada una reunión aprobada que ya empezó.
 * Módulo: Oficina · Parte: botón «Terminar» del tablero «Reuniones de hoy».
 */
export const REUNION_TERMINAR = (id) => `reuniones/${id}/terminar/`
