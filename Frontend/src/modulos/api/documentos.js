// Rutas de los módulos Reportes y Minutas (comparten pantallas en modulos/documentos)

/**
 * POST · Crea una plantilla de reporte o minuta (solo líder).
 * Módulo: Reportes / Minutas · Parte: modal «Plantillas», vista «Nueva plantilla» (modulos/documentos/Plantillas.jsx).
 */
export const PLANTILLAS = 'plantillas/'

/**
 * GET · Plantillas de un tipo ('reporte' | 'minuta') disponibles en el proyecto.
 * Módulo: Reportes / Minutas · Parte: página principal (modulos/documentos/DocumentosPage.jsx), que las pasa al
 * editor de documento y al modal «Plantillas».
 */
export const PLANTILLAS_DE = (tipo, proyectoId) => `plantillas/?tipo=${tipo}&proyecto=${proyectoId}`

/**
 * PATCH · Edita una plantilla. DELETE · La elimina.
 * Módulo: Reportes / Minutas · Parte: modal «Editar plantilla · <nombre>» y botón eliminar del modal «Plantillas».
 */
export const PLANTILLA = (id) => `plantillas/${id}/`

/**
 * POST · Publica un reporte nuevo.
 * Módulo: Reportes · Parte: pantalla «Nuevo reporte» (modulos/documentos/EditorDocumento.jsx).
 */
export const REPORTES = 'reportes/'

/**
 * GET · Reportes del proyecto; con mios=true solo los del usuario.
 * Módulo: Reportes · Parte: lista de la página principal y su filtro «Mis reportes».
 */
export const REPORTES_DEL_PROYECTO = (proyectoId, mios) => `reportes/?proyecto=${proyectoId}${mios ? '&mios=1' : ''}`

/**
 * GET · Detalle de un reporte. PATCH · Lo edita. DELETE · Lo elimina (su autor o un líder del proyecto).
 * Módulo: Reportes · Parte: modal de vista del reporte (modulos/documentos/VerDocumento.jsx), pantalla «Editar reporte»
 * y botón «Eliminar» de la lista.
 */
export const REPORTE = (id) => `reportes/${id}/`

/**
 * POST · Publica una minuta nueva.
 * Módulo: Minutas · Parte: pantalla «Nueva minuta» (modulos/documentos/EditorDocumento.jsx).
 */
export const MINUTAS = 'minutas/'

/**
 * GET · Minutas del proyecto; con mios=true solo las del usuario.
 * Módulo: Minutas · Parte: lista de la página principal y su filtro «Mis minutas».
 */
export const MINUTAS_DEL_PROYECTO = (proyectoId, mios) => `minutas/?proyecto=${proyectoId}${mios ? '&mios=1' : ''}`

/**
 * GET · Detalle de una minuta. PATCH · La edita. DELETE · La elimina (su autor o un líder del proyecto); su reunión
 * queda libre para hacerle una minuta nueva.
 * Módulo: Minutas · Parte: modal de vista de la minuta (modulos/documentos/VerDocumento.jsx), pantalla «Editar minuta»
 * y botón «Eliminar» de la lista.
 */
export const MINUTA = (id) => `minutas/${id}/`

/**
 * GET · PDF de un reporte con Word: LibreOffice lo convierte en el servidor y sale de su caché si el Word no cambió.
 * No registra vista; sin Word responde 400 porque ese PDF se arma en el navegador.
 * Módulo: Reportes · Parte: botones «PDF» de la lista, de la vista y del editor (modulos/documentos/descargas.js).
 */
export const REPORTE_PDF = (id) => `reportes/${id}/pdf/`

/**
 * GET · Word (.docx) de un reporte: el archivo guardado o, si es de campos, el que arma el servidor con la hoja.
 * Módulo: Reportes · Parte: botones «Word» de la lista, de la vista y del editor (modulos/documentos/descargas.js).
 */
export const REPORTE_WORD = (id) => `reportes/${id}/docx/`

/**
 * GET · PDF de una minuta con Word: LibreOffice la convierte en el servidor y sale de su caché si el Word no cambió.
 * No registra vista; sin Word responde 400 porque ese PDF se arma en el navegador.
 * Módulo: Minutas · Parte: botones «PDF» de la lista, de la vista y del editor (modulos/documentos/descargas.js).
 */
export const MINUTA_PDF = (id) => `minutas/${id}/pdf/`

/**
 * GET · Word (.docx) de una minuta: el archivo guardado o, si es de campos, el que arma el servidor con la hoja.
 * Módulo: Minutas · Parte: botones «Word» de la lista, de la vista y del editor (modulos/documentos/descargas.js).
 */
export const MINUTA_WORD = (id) => `minutas/${id}/docx/`

/**
 * POST · PDF del borrador Word que se ve en el editor: multipart con archivo (.docx de hasta 10 MB), nombre y equipo.
 * Convierte y responde el archivo; no guarda nada. Exige ser del proyecto del equipo.
 * Módulo: Reportes / Minutas · Parte: «Descargar PDF» del editor (modulos/documentos/descargas.js).
 */
export const PDF_BORRADOR = 'documentos/pdf/'

/**
 * POST · Agrega un comentario a un reporte, minuta o actividad.
 * Módulo: Reportes / Minutas / Actividades · Parte: sección «Comentarios» (componentes/Comentarios.jsx) dentro del modal
 * de vista del documento y del panel de detalle de la actividad.
 */
export const COMENTARIOS = 'comentarios/'

/**
 * GET · Comentarios de un elemento; tipo es 'reporte' | 'minuta' | 'actividad'.
 * Módulo: Reportes / Minutas / Actividades · Parte: lista de la sección «Comentarios» (componentes/Comentarios.jsx).
 */
export const COMENTARIOS_DE = (tipo, id) => `comentarios/?${tipo}=${id}`

/**
 * DELETE · Elimina un comentario propio.
 * Módulo: Reportes / Minutas / Actividades · Parte: botón eliminar de cada comentario.
 */
export const COMENTARIO = (id) => `comentarios/${id}/`

/**
 * POST · Sube un archivo (Word) y devuelve su URL.
 * Módulo: Reportes / Minutas · Parte: guardado del editor Word en el editor de documento y en el modal «Plantillas»
 * (utilidades/word.js → subirDocx).
 */
export const ARCHIVOS = 'archivos/'

/** Rutas de reportes o minutas según el tipo de documento (modulos/documentos/tipos.js). */
export const RUTAS_DOCUMENTO = {
  reporte: { crear: REPORTES, delProyecto: REPORTES_DEL_PROYECTO, detalle: REPORTE, pdf: REPORTE_PDF, word: REPORTE_WORD },
  minuta: { crear: MINUTAS, delProyecto: MINUTAS_DEL_PROYECTO, detalle: MINUTA, pdf: MINUTA_PDF, word: MINUTA_WORD },
}
