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
 * POST · Vincula a la cuenta el dispositivo que muestra ese código de 6 dígitos ({ codigo } → agente). El dispositivo
 * recibe su clave solo al volver a consultar. Errores en «codigo»: no existe o venció, ya se usó, el dispositivo es de
 * otra cuenta o ya tienes otro vinculado.
 * Módulo: Agente · Parte: modal «Vincular dispositivo» de «Mis dispositivos».
 */
export const AGENTE_VINCULAR = 'agente/vincular/'

/**
 * GET · PATCH · Ajustes del dispositivo propio: { volumen: 0-100, carita: 'clasica' | 'robot' | 'gatito' | 'minimal' }.
 * El dispositivo los recibe en «ajustes» de su señal de conexión (cada minuto).
 * Módulo: Agente · Parte: sección «Ajustes del Stick» de «Mis dispositivos».
 */
export const AGENTE_AJUSTES = 'agente/ajustes/'

/**
 * GET · Red Wi-Fi del dispositivo: { actual, senal (dBm), guardadas: [ssid], pendientes: [{accion, ssid}], ultima_conexion }.
 * POST · { accion: 'agregar', ssid, clave } o { accion: 'quitar', ssid } → lo mismo que GET. El dispositivo recibe el
 * cambio en segundos y el servidor borra la contraseña al entregarla. Nunca incluye la IP.
 * Módulo: Agente · Parte: sección «Red Wi-Fi» de «Mis dispositivos».
 */
export const AGENTE_REDES = 'agente/redes/'

/**
 * GET · Firmware de T-MO para el Stick: { version, archivos: [{ ruta, contenido (base64) }] } (boot.py, main.py y tmo/).
 * POST AGENTE_INSTALAR · { identificador: 'M5S3-XXXXXXXX' } liga el Stick a la cuenta de quien instala →
 * { identificador, clave, ajustes }. La clave se entrega solo esa vez para escribirla en el Stick.
 * Módulo: Agente · Parte: instalador «Instalar en un Stick nuevo» (Web Serial, Chrome y Edge).
 */
export const AGENTE_FIRMWARE = 'agente/firmware/'
export const AGENTE_INSTALAR = 'agente/instalar/'

/**
 * POST · Pide al Stick que actualice su firmware por Wi-Fi a la versión vigente (agente con actualizar_pendiente).
 * El agente (MI_AGENTE) trae version_firmware, firmware_disponible, actualizar_pendiente y error_actualizacion.
 * Módulo: Agente · Parte: sección «Firmware» de «Mis dispositivos».
 */
export const AGENTE_ACTUALIZAR = 'agente/actualizar/'


/**
 * POST · Le pide algo al agente por escrito, igual que por voz desde el dispositivo ({ texto } → { respuesta, peticion }).
 * Módulo: Agente · Parte: campo central de la pantalla del agente.
 */
export const AGENTE_PROBAR = 'agente/probar/'
export const AGENTE_CONVERSACIONES = 'agente/conversaciones/'

/**
 * GET · Usuarios mínimos para los agentes personales de la oficina virtual.
 * Solo disponible para la cuenta de Alexa; no usa IA ni consume tokens.
 * Módulo: Agente · Parte: pestaña Oficina.
 */
export const AGENTE_OFICINA = 'agente/oficina/'
export const AGENTE_OFICINA_PROYECTO = (id) => `agente/oficina/${id}/`

/**
 * GET · Posiciones públicas de los monitos del proyecto (cada integrante solo puede escribir la suya).
 * POST · Publica la posición de mi monito: { x, y, pose, estado, globo, modo, mira, asiento, zona, lleva, celular, dormido }.
 * Módulo: Oficina · Parte: escena compartida entre navegadores y el Stick mientras están abiertos.
 */
export const AGENTE_OFICINA_ESCENA = (id) => `agente/oficina/${id}/escena/`

/**
 * POST · Avisa al controlador que la oficina se abrió y mantiene su latido de espectador.
 * El servidor inicia una instancia propia del proyecto y la apaga tras cinco minutos sin nadie.
 */
export const AGENTE_OFICINA_ABRIR = (id) => `agente/oficina/${id}/escena/abrir/`

/**
 * POST · Reclama el turno de director de la escena si no hay otro navegador con el préstamo vigente.
 * Devuelve { director, es_director, latido }.
 * Módulo: Oficina · Parte: escena compartida; un navegador simula y los demás dibujan su instantánea.
 */
export const AGENTE_OFICINA_ESCENA_DIRECTOR = (id) => `agente/oficina/${id}/escena/director/`
export const AGENTE_OFICINA_ESCENA_ORDEN = (id) => `agente/oficina/${id}/escena/orden/`

/**
 * POST · Solo el director publica la instantánea completa { actores: [...] } que ven todos los dispositivos.
 * Módulo: Oficina · Parte: escena compartida.
 */
export const AGENTE_OFICINA_ESCENA_DIRECTOR_POSICIONES = (id) =>
  `agente/oficina/${id}/escena/director/posiciones/`

/**
 * POST · Da el día libre de hoy al proyecto; DELETE lo quita. Solo el líder del proyecto.
 * Módulo: Oficina · Parte: botón «Dar día libre» (AgentePage.jsx).
 */
export const AGENTE_OFICINA_DIA_LIBRE = (id) => `agente/oficina/${id}/dia-libre/`

/**
 * POST · Token corto (60 s) para abrir el EventSource de la oficina.
 * Módulo: Oficina · Parte: OficinaAgente.jsx al abrir o reconectar los eventos en vivo.
 */
export const AGENTE_OFICINA_EVENTOS_TOKEN = (id) => `agente/oficina/${id}/eventos/token/`

/**
 * GET (EventSource) · Flujo SSE con los eventos de la oficina de un proyecto. No usa api(): EventSource no manda headers.
 * Módulo: Oficina · Parte: OficinaAgente.jsx.
 */
export const AGENTE_OFICINA_EVENTOS = (id, token) => `agente/oficina/${id}/eventos/?t=${encodeURIComponent(token)}`

/**
 * POST · { activo: true|false } cuando el micrófono del navegador empieza o termina de grabar.
 * Módulo: Oficina · Parte: Microfono.jsx para el globo «Escuchando…».
 */
export const AGENTE_ESCUCHANDO = 'agente/escuchando/'
export const AGENTE_CONVERSACION = (id) => `${AGENTE_CONVERSACIONES}${id}/`

/**
 * POST · Chat de texto de Tmo-T AI ({ mensaje, contexto } → { respuesta, contexto, tool?, codigo?, opciones?, accion?, tokens }).
 * Con mensaje vacío regresa el resumen de pendientes y avisos. «contexto» se devuelve tal cual en el siguiente mensaje
 * (tool a medias, acción por confirmar y última respuesta). Si hay «accion», «sí» la ejecuta y «no» la descarta.
 * GET responde {activo}: si hay un ESP puente conectado (sin él, el agente no atiende).
 * Módulo: Agente · Parte: conversación de la pantalla del agente.
 */
export const AGENTE_CHAT = 'agente/chat/'

/**
 * POST · Transcribe una petición dictada (multipart, campo «audio»: webm, ogg o mp4 de hasta 25 s) → { texto }.
 * Whisper corre en el servidor en un proceso aparte; «texto» vacío si no se escuchó voz. 503 con «codigo» si la voz
 * no está instalada, está en pausa (voz_en_pausa) u ocupada con otro audio (voz_ocupada).
 * Módulo: Agente · Parte: botón del micrófono del chat.
 */
export const AGENTE_TRANSCRIBIR = 'agente/voz/transcribir/'

/**
 * GET · Todas las sugerencias del usuario para el chat: {version, sugerencias: [{id, texto, modo, tipo, claves}]}.
 * Atajos del banco de su rol y sugerencias con sus datos («Marca «X» como terminada»). Se piden una vez y se filtran
 * en el navegador mientras escribe. Al elegir una, se manda su id en «sugerencia» a AGENTE_CHAT (se atiende sin IA).
 * Módulo: Agente · Parte: sugerencias en tiempo real del chat.
 */
export const AGENTE_SUGERENCIAS = (proyecto) => `agente/sugerencias/${proyecto ? `?proyecto=${proyecto}` : ''}`

/**
 * POST · Califica una respuesta del agente ({ pregunta, valor: 'like' | 'dislike' } →
 * { calificacion, aprendido: {id, frase, tool, tipo} | null, aclarar, mensaje }). Con «aclarar», el siguiente mensaje
 * del chat se manda con «aclara: <pregunta>» para que el agente aprenda de la aclaración.
 * Módulo: Agente · Parte: botones «Buena respuesta» / «Mala respuesta» del chat y registro de la consola.
 */
export const AGENTE_CALIFICAR = 'agente/calificar/'

/**
 * GET · Catálogo de tools del agente en formato de function calling. POST tools/<nombre>/ ejecuta una tool y
 * acciones/<id>/confirmar/ o cancelar/ cierran una acción preparada (ver docs/agent-tools.md).
 * Módulo: Agente · Parte: no se usa desde la pantalla; lo usa el chat del backend y servirá para la voz.
 */
export const AGENTE_TOOLS = 'agente/tools/'

// El ESP32 usa además, con «Authorization: Dispositivo <identificador>:<clave>» (no se llaman desde la web):
// POST dispositivo/conexion/ (señal cada minuto; regresa los avisos por leer y sus ajustes) y
// POST dispositivo/entrada/ ({ texto } → { respuesta, peticion }).
// Sin clave todavía, y sin autenticación: POST dispositivo/vincular/iniciar/ ({ identificador } → { codigo, expira_en })
// y POST dispositivo/vincular/estado/ ({ identificador, codigo } → { estado: pendiente | vinculado | expirado, clave? }).

// ===================== Consola del agente (/consola, solo Usuario.admin_agente) =====================

/**
 * GET · Dashboard de la consola: {activo, dias, preguntas, no_entendidas, usuarios, tokens, segundos_promedio, banco, hoy,
 * por_dia[{fecha,total,no_entendidas}], por_hora[{hora,total}], por_via[{via,etiqueta,total,segundos}],
 * herramientas[{tool,total}], voz{turnos, transcripcion, agente, habla…}}.
 * Módulo: Consola · Parte: Inicio.
 */
export const CONSOLA_RESUMEN = 'agente/consola/resumen/'

/**
 * GET {activo} y POST {mensaje, conversacion (id o null), proyecto_activo?, sugerencia?}: el mismo chat del agente,
 * con los permisos de quien prueba y una conversación guardada como el chat principal (no aparece en su lista); con
 * {mensaje: '', contexto} da el resumen inicial. Cada respuesta trae «via» (cómo se resolvió) y queda en el registro
 * con canal «consola».
 * Módulo: Consola · Parte: Chat.
 */
export const CONSOLA_CHAT = 'agente/consola/chat/'

/**
 * GET (?q=) · POST {pregunta, respuesta, activa} · respuestas fijas del banco que el agente devuelve tal cual, sin IA.
 * Módulo: Consola · Parte: Banco de respuestas.
 */
export const CONSOLA_BANCO = 'agente/consola/banco/'

/** PATCH / DELETE · Una respuesta del banco. Módulo: Consola · Parte: Banco de respuestas. */
export const CONSOLA_RESPUESTA = (id) => `agente/consola/banco/${id}/`

/** GET · Preguntas frecuentes que el agente ya trae en su código (solo lectura). Módulo: Consola · Parte: Banco. */
export const CONSOLA_INCLUIDAS = 'agente/consola/banco/incluidas/'

/**
 * GET · Registro de preguntas {preguntas, limite, usuarios, vias}; filtros via, canal, usuario, q, desde, hasta.
 * Módulo: Consola · Parte: Registro de preguntas.
 */
export const CONSOLA_REGISTRO = (filtros = {}) => {
  const q = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v))
  return `agente/consola/registro/${q.size ? `?${q}` : ''}`
}

/** PATCH {no_entendida} · Marca o desmarca una pregunta sin borrarla. Módulo: Consola · Registro de preguntas. */
export const CONSOLA_REGISTRO_NO_ENTENDIDA = (id) => `agente/consola/registro/${id}/no_entendida/`

/**
 * GET · Catálogo para enseñar, agrupado por rama: [{rama, tools: [{nombre, descripcion, modifica,
 * argumentos: [{nombre, tipo: 'texto' | 'numero' | 'booleano' | 'lista', opciones: [] | null, descripcion}]}]}].
 * Las acciones (modifica) no traen argumentos: de ellas solo se aprende la intención. Nunca trae «proyecto».
 * Módulo: Consola · Parte: modal «Enseñar» del registro de preguntas.
 */
export const CONSOLA_ENSENAR_OPCIONES = 'agente/consola/ensenar/opciones/'

/**
 * POST {tool, argumentos} · El agente aprende que la frase de esa pregunta del registro se responde con la tool
 * (consulta con esos argumentos, o intención si la tool modifica datos) → {aprendido: {id, frase, tool, tipo}, mensaje}.
 * Módulo: Consola · Parte: botón «Enseñar» del modal del registro de preguntas.
 */
export const CONSOLA_ENSENAR = (id) => `agente/consola/registro/${id}/ensenar/`

/**
 * GET · Lo que Tmo-T AI aprendió de las calificaciones y de la consola [{id, frase, tool, tipo, origen, madre, usos,
 * activa, creada_por_nombre, fecha_registro, variantes}]; filtros q (texto) y origen (like, aclaracion, consola o variante).
 * Módulo: Consola · Parte: Aprendizaje.
 */
export const CONSOLA_APRENDIZAJE = (filtros = {}) => {
  const q = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v))
  return `agente/consola/aprendizaje/${q.size ? `?${q}` : ''}`
}

/** PATCH {activa} / DELETE (borra también sus variantes) · Una frase aprendida. Módulo: Consola · Parte: Aprendizaje. */
export const CONSOLA_APRENDIDO = (id) => `agente/consola/aprendizaje/${id}/`

/** POST {ids} · Borra varias frases aprendidas a la vez (con sus variantes). Módulo: Consola · Parte: Aprendizaje. */
export const CONSOLA_APRENDIZAJE_BORRAR = 'agente/consola/aprendizaje/borrar/'

/**
 * GET · Lo que parece mal aprendido o mal guardado en el banco [{tipo, id, texto, detalle}]; tipo: fecha_fija,
 * duplicado, banco_caduca o banco_signos. Solo lista. Módulo: Consola · Parte: Aprendizaje.
 */
export const CONSOLA_APRENDIZAJE_REVISION = 'agente/consola/aprendizaje/revision/'
export const CONSOLA_APRENDIZAJE_CONFLICTOS = 'agente/consola/aprendizaje/conflictos/'
export const CONSOLA_APRENDIZAJE_DESACTIVAR = 'agente/consola/aprendizaje/desactivar/'
export const CONSOLA_GUIAS = 'agente/consola/guias/'
export const CONSOLA_GUIA = (id) => `agente/consola/guias/${id}/`
export const CONSOLA_GUIA_OPCIONES = 'agente/consola/guias/opciones/'
export const CONSOLA_GUIAS_INCLUIDAS = 'agente/consola/guias/incluidas/'
export const CONSOLA_CORRECCIONES = 'agente/consola/correcciones/'
export const CONSOLA_CORRECCION = (id) => `agente/consola/correcciones/${id}/`
export const CONSOLA_VOZ_PROBAR = 'agente/consola/voz/probar/'
export const CONSOLA_VOZ_MUESTRAS = 'agente/consola/voz/muestras/'
export const CONSOLA_VOZ_MUESTRA = (nombre) => `agente/consola/voz/muestras/${encodeURIComponent(nombre)}/audio/`
