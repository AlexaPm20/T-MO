// Rutas del módulo Proyectos

/**
 * GET · Proyectos visibles para el usuario. POST · Crea un proyecto.
 * Módulo: global y Proyectos · Parte: selector de proyecto activo del layout (layout/ProyectoProvider.jsx);
 * en Proyectos, la lista principal y el modal «Nuevo proyecto».
 */
export const PROYECTOS = 'proyectos/'

/**
 * GET · Detalle de un proyecto. PATCH · Lo edita. DELETE · Lo elimina.
 * Módulo: Proyectos · Parte: modal «Editar proyecto» y botón eliminar de cada proyecto.
 */
export const PROYECTO = (id) => `proyectos/${id}/`

/**
 * GET · Integrantes del proyecto con su función y color.
 * Módulo: compartido · Parte: hook useMiembros (conexion/consultas.js), usado en Calendario (modal «Agendar/Proponer reunión»
 * y panel del día) y en Reportes/Minutas (autores y comentarios).
 */
export const PROYECTO_MIEMBROS = (proyectoId) => `proyectos/${proyectoId}/miembros/`

/**
 * POST · Sube un archivo al proyecto.
 * Módulo: Proyectos · Parte: sección de archivos del detalle del proyecto (botón subir archivo).
 */
export const ARCHIVOS_PROYECTO = 'archivos-proyecto/'

/**
 * GET · Archivos subidos a un proyecto.
 * Módulo: Proyectos · Parte: sección de archivos del detalle del proyecto (lista).
 */
export const ARCHIVOS_DEL_PROYECTO = (proyectoId) => `archivos-proyecto/?proyecto=${proyectoId}`

/**
 * DELETE · Elimina un archivo del proyecto (solo quien lo subió o el líder).
 * Módulo: Proyectos · Parte: botón eliminar de cada archivo del detalle del proyecto.
 */
export const ARCHIVO_PROYECTO = (id) => `archivos-proyecto/${id}/`
export const DESCARGAR_ARCHIVO_PROYECTO = (id) => `archivos-proyecto/${id}/descargar/`
