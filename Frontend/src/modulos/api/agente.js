// Rutas del módulo Agente inteligente («Mi agente» para el miembro)

/**
 * GET · Dispositivo vinculado del usuario (204 si no tiene). POST · Lo vincula. DELETE · Lo desvincula.
 * Módulo: Agente · Parte: sección «Mi dispositivo» / «Mi agente» y modal «Vincular dispositivo».
 */
export const MI_AGENTE = 'agente/'

/**
 * GET · Peticiones al agente (el líder ve las de las personas de sus proyectos, el miembro solo las suyas), opcionalmente
 * por estado. Cada una trae usuario_nombre (quien la hizo).
 * Módulo: Agente · Parte: secciones «Peticiones por aprobar» (líder, estado pendiente),
 * «Historial de peticiones» (líder) y «Mis peticiones» (miembro).
 */
export const PETICIONES = (estado) => `peticiones/${estado ? `?estado=${estado}` : ''}`

/**
 * GET · Detalle de una petición.
 * Módulo: Agente · Parte: detalle de una petición del historial.
 */
export const PETICION = (id) => `peticiones/${id}/`

/**
 * POST · El líder aprueba o rechaza una petición ({ aprobar, respuesta }).
 * Módulo: Agente · Parte: botones aprobar/rechazar de «Peticiones por aprobar».
 */
export const PETICION_RESOLVER = (id) => `peticiones/${id}/resolver/`
