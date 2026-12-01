import { PREFIJO_API } from './config'

/**
 * GET · Miniatura de una imagen o de la primera página de un PDF público de media/ o Cloudinary.
 * Módulo: Incidentes, Presupuesto y evidencias · Parte: miniatura del ticket (Ticket.jsx).
 */
export const MINIATURA_ARCHIVO = (url) => `${PREFIJO_API}archivos/miniatura/?url=${encodeURIComponent(url)}`

// Entregables de las actividades del proyecto (módulo Archivos)

/**
 * GET · Archivos y enlaces entregados en las actividades del proyecto.
 * Módulo: Archivos · Parte: tabla y contadores de ArchivosPage.jsx.
 */
export const ENTREGABLES_DEL_PROYECTO = (proyectoId) => `entregables/?proyecto=${proyectoId}`
