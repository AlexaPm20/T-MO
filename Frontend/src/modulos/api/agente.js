// Rutas del módulo Agente inteligente («Mi agente» para el miembro)

/**
 * GET · Dispositivo vinculado del usuario (204 si no tiene). POST · Lo vincula y regresa su clave (solo esa vez).
 * DELETE · Lo desvincula.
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

/**
 * POST · Genera una clave nueva para el dispositivo ({ clave }); la anterior deja de servir.
 * Módulo: Agente · Parte: botón «Generar clave nueva» de «Mi dispositivo».
 */
export const AGENTE_CLAVE = 'agente/clave/'

/**
 * POST · Prueba el agente escribiendo lo que se le diría por voz ({ texto } → { respuesta, peticion }).
 * Módulo: Agente · Parte: sección «Probar el agente».
 */
export const AGENTE_PROBAR = 'agente/probar/'

// El ESP32 usa además, con «Authorization: Dispositivo <identificador>:<clave>» (no se llaman desde la web):
// POST dispositivo/conexion/ (señal cada minuto; regresa los avisos por leer) y
// POST dispositivo/entrada/ ({ texto } → { respuesta, peticion }).
