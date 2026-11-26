// Rutas de la sección Conocimiento de la consola de Tmo-T AI (solo quien administra el agente)

/**
 * POST · Genera el reporte de los últimos días ({ dias: 7 | 15 | 30 }) y entrena si hay datos.
 * Módulo: Conocimiento · Parte: botón «Generar reporte» de ConocimientoConsola.jsx y DetalleConocimiento.jsx.
 */
export const ANALITICA_ANALIZAR = 'analitica/analizar/'

/**
 * GET · Indicadores del resumen de conocimiento. Con ?extraccion=<id>, los de esa extracción.
 * Módulo: Conocimiento · Parte: tarjeta del último análisis y detalle de ConocimientoConsola.jsx.
 */
export const ANALITICA_RESUMEN = 'analitica/resumen/'

/**
 * GET · Resumen de una extracción concreta (sus modelos, conclusiones y confiabilidad).
 * Módulo: Conocimiento · Parte: DetalleConocimiento.jsx.
 */
export const ANALITICA_RESUMEN_EXTRACCION = (id) => `analitica/resumen/?extraccion=${id}`

/**
 * GET · Preguntas al agente ya preparadas, origen de las extracciones.
 * Módulo: Conocimiento · Parte: «Datos de origen» de ConocimientoConsola.jsx.
 */
export const ANALITICA_DATOS = 'analitica/datos/'

/**
 * GET · Algoritmos disponibles para entrenar.
 * Módulo: Conocimiento · Parte: ajustes del paso 2 de ConocimientoConsola.jsx.
 */
export const ANALITICA_ALGORITMOS = 'analitica/algoritmos/'

/**
 * GET · Extracciones realizadas. POST · Crea una extracción de preguntas.
 * Módulo: Conocimiento · Parte: paso 1 de ConocimientoConsola.jsx.
 */
export const ANALITICA_EXTRACCIONES = 'analitica/extracciones/'

/**
 * GET · Detalle de una extracción con sus conjuntos de datos.
 * Módulo: Conocimiento · Parte: descarga de conjuntos de ConocimientoConsola.jsx.
 */
export const ANALITICA_EXTRACCION = (id) => `analitica/extracciones/${id}/`

/**
 * GET · Preguntas preparadas de una extracción como archivo CSV.
 * Módulo: Conocimiento · Parte: «Descargar CSV» de DetalleConocimiento.jsx.
 */
export const ANALITICA_EXTRACCION_CSV = (id) => `analitica/extracciones/${id}/csv/`

/**
 * GET · Conjuntos de datos generados por las extracciones.
 * Módulo: Conocimiento · Parte: descarga de conjuntos de ConocimientoConsola.jsx.
 */
export const ANALITICA_CONJUNTOS = 'analitica/conjuntos/'

/**
 * GET · Detalle de un conjunto de datos.
 * Módulo: Conocimiento · Parte: descarga de conjuntos de ConocimientoConsola.jsx.
 */
export const ANALITICA_CONJUNTO = (id) => `analitica/conjuntos/${id}/`

/**
 * GET · Modelos entrenados. POST · Entrena un modelo nuevo.
 * Módulo: Conocimiento · Parte: paso 2 e historial de ConocimientoConsola.jsx.
 */
export const ANALITICA_MODELOS = 'analitica/modelos/'

/**
 * GET · Detalle de un modelo con sus métricas.
 * Módulo: Conocimiento · Parte: historial de ConocimientoConsola.jsx.
 */
export const ANALITICA_MODELO = (id) => `analitica/modelos/${id}/`
