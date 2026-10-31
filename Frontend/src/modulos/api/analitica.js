// Rutas del módulo Extracción de conocimientos (solo líder)

/**
 * GET · Indicadores del resumen analítico.
 * Módulo: Extracción de conocimientos · Parte: pestaña «Resumen» (modulos/analitica/ResumenAnalitico.jsx).
 */
export const ANALITICA_RESUMEN = 'analitica/resumen/'

/**
 * GET · Dataset de actividades usado como origen de las extracciones.
 * Módulo: Extracción de conocimientos · Parte: pestaña «Datos de origen» (modulos/analitica/DatosOrigen.jsx).
 */
export const ANALITICA_DATASET = 'analitica/dataset/'

/**
 * GET · Algoritmos disponibles para entrenar.
 * Módulo: Extracción de conocimientos · Parte: formulario de entrenamiento de la pestaña «Modelos» (modulos/analitica/Modelos.jsx).
 */
export const ANALITICA_ALGORITMOS = 'analitica/algoritmos/'

/**
 * GET · Extracciones realizadas. POST · Crea una extracción (periodo, proyecto y % de prueba).
 * Módulo: Extracción de conocimientos · Parte: pestaña «Extracciones» (formulario y lista, modulos/analitica/Extracciones.jsx)
 * y selector de extracción del formulario de la pestaña «Modelos».
 */
export const ANALITICA_EXTRACCIONES = 'analitica/extracciones/'

/**
 * GET · Detalle de una extracción con sus conjuntos de datos.
 * Módulo: Extracción de conocimientos · Parte: modal «Extracción #<id>» de la pestaña «Extracciones».
 */
export const ANALITICA_EXTRACCION = (id) => `analitica/extracciones/${id}/`

/**
 * GET · Conjuntos de datos (objetivo, entrenamiento y prueba) generados por las extracciones.
 * Módulo: Extracción de conocimientos · Parte: conjuntos mostrados en el modal «Extracción #<id>».
 */
export const ANALITICA_CONJUNTOS = 'analitica/conjuntos/'

/**
 * GET · Detalle de un conjunto de datos.
 * Módulo: Extracción de conocimientos · Parte: descarga/vista de un conjunto dentro del modal «Extracción #<id>».
 */
export const ANALITICA_CONJUNTO = (id) => `analitica/conjuntos/${id}/`

/**
 * GET · Modelos entrenados. POST · Entrena un modelo nuevo.
 * Módulo: Extracción de conocimientos · Parte: pestaña «Modelos» (lista y formulario de entrenamiento).
 */
export const ANALITICA_MODELOS = 'analitica/modelos/'

/**
 * GET · Detalle de un modelo con sus métricas.
 * Módulo: Extracción de conocimientos · Parte: modal «<modelo> · v<versión>» de la pestaña «Modelos».
 */
export const ANALITICA_MODELO = (id) => `analitica/modelos/${id}/`
