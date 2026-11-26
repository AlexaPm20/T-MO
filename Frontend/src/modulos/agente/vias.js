// Cómo resolvió el agente cada mensaje (PreguntaAgente.via): etiqueta y color para la consola
export const VIAS = {
  banco: { etiqueta: 'Banco de respuestas', color: 'var(--via-banco)' },
  fija: { etiqueta: 'Respuesta incluida', color: 'var(--via-fija)' },
  aprendida: { etiqueta: 'Aprendida', color: 'var(--via-aprendida)' },
  atajo: { etiqueta: 'Atajo automatizado', color: 'var(--via-atajo)' },
  herramienta: { etiqueta: 'Consulta con datos', color: 'var(--via-herramienta)' },
  accion: { etiqueta: 'Acción por confirmar', color: 'var(--via-accion)' },
  pregunta: { etiqueta: 'Pidió un dato', color: 'var(--via-pregunta)' },
  ia: { etiqueta: 'Redactó la IA', color: 'var(--via-ia)' },
  fuera: { etiqueta: 'No entendida', color: 'var(--via-fuera)' },
  sin_ia: { etiqueta: 'IA no disponible', color: 'var(--via-sin-ia)' },
  inactivo: { etiqueta: 'Agente inactivo', color: 'var(--via-inactivo)' },
}
