// Reportes y minutas comparten pantallas: solo cambian los textos, la ruta de la API y,
// en la minuta, la fecha de la reunión que documenta.

// Variables de la API (rutas del backend)
import { RUTAS_DOCUMENTO } from '../api'

export const TIPOS = {
  reporte: {
    api: RUTAS_DOCUMENTO.reporte, titulo: 'Reportes', uno: 'reporte', el: 'el reporte', nuevo: 'Nuevo reporte', editar: 'Editar reporte',
    mios: 'Mis reportes', publicado: 'Reporte publicado para el equipo', actualizado: 'Reporte actualizado',
    ejemplo: 'Ej. Avance semanal · semana 7', vacio: 'Aún no hay reportes en este proyecto.',
    vacioMios: 'Aún no has creado reportes en este proyecto.', sinPlantilla: 'Primero crea una plantilla de reporte',
    campos: ['Resumen', 'Logros', 'Pendientes'],
  },
  minuta: {
    api: RUTAS_DOCUMENTO.minuta, titulo: 'Minutas', uno: 'minuta', el: 'la minuta', nuevo: 'Nueva minuta', editar: 'Editar minuta',
    mios: 'Mis minutas', publicado: 'Minuta publicada para el equipo', actualizado: 'Minuta actualizada',
    ejemplo: 'Ej. Reunión de seguimiento · semana 7', vacio: 'Aún no hay minutas en este proyecto.',
    vacioMios: 'Aún no has creado minutas en este proyecto.', sinPlantilla: 'Primero crea una plantilla de minuta',
    campos: ['Asistentes', 'Temas tratados', 'Acuerdos', 'Próxima reunión'],
  },
}
