// Rutas del módulo Agente inteligente («Mi agente» para el miembro)

/**
 * GET · Dispositivo vinculado del usuario (204 si no tiene). POST · Lo vincula y regresa su clave (solo esa vez).
 * DELETE · Lo desvincula.
 * Módulo: Agente · Parte: modal «Mis dispositivos» y su formulario «Vincular dispositivo».
 */
export const MI_AGENTE = 'agente/'

/**
 * GET · Peticiones al agente (el líder ve las de las personas de sus proyectos, el miembro solo las suyas). Cada una trae
 * usuario_nombre (quien la hizo) y riesgo (bajo: se ejecutó sola; alto: espera a un líder). Filtros opcionales:
 * estado, tipo, riesgo, usuario, desde y hasta (AAAA-MM-DD), q (texto del comando o la respuesta) y limite (las N más recientes).
 * Módulo: Agente · Parte: modal «Por aprobar» (estado pendiente), panel «Historial» (limite) y página
 * «Historial del agente» (filtros).
 */
export const PETICIONES = (filtros = {}) => {
  const params = new URLSearchParams(Object.entries(typeof filtros === 'string' ? { estado: filtros } : filtros)
    .filter(([, v]) => v !== '' && v != null))
  return `peticiones/${params.size ? `?${params}` : ''}`
}

/**
 * GET · Detalle de una petición.
 * Módulo: Agente · Parte: detalle de una petición del historial.
 */
export const PETICION = (id) => `peticiones/${id}/`

/**
 * POST · El líder acepta o deniega una petición de alto riesgo ({ aprobar, respuesta }); al aceptarla se ejecuta.
 * Módulo: Agente · Parte: botones «Aceptar» / «Denegar» del modal «Por aprobar».
 */
export const PETICION_RESOLVER = (id) => `peticiones/${id}/resolver/`

/**
 * POST · Genera una clave nueva para el dispositivo ({ clave }); la anterior deja de servir.
 * Módulo: Agente · Parte: botón «Generar clave nueva» del modal «Mis dispositivos».
 */
export const AGENTE_CLAVE = 'agente/clave/'

/**
 * POST · Le pide algo al agente por escrito, igual que por voz desde el dispositivo ({ texto } → { respuesta, peticion }).
 * Módulo: Agente · Parte: campo central de la pantalla del agente.
 */
export const AGENTE_PROBAR = 'agente/probar/'

// El ESP32 usa además, con «Authorization: Dispositivo <identificador>:<clave>» (no se llaman desde la web):
// POST dispositivo/conexion/ (señal cada minuto; regresa los avisos por leer) y
// POST dispositivo/entrada/ ({ texto } → { respuesta, peticion }).
