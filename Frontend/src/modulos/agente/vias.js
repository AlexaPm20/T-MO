// Cómo resolvió el agente cada mensaje (PreguntaAgente.via): etiqueta y color para la consola
export const VIAS = {
  banco: { etiqueta: 'Banco de respuestas', color: '#2a8a68' },
  fija: { etiqueta: 'Respuesta incluida', color: '#5A2D7C' },
  aprendida: { etiqueta: 'Aprendida', color: '#0f766e' },
  atajo: { etiqueta: 'Atajo sin IA', color: '#3f7fd1' },
  herramienta: { etiqueta: 'Consulta con datos', color: '#244CA5' },
  accion: { etiqueta: 'Acción por confirmar', color: '#21306D' },
  pregunta: { etiqueta: 'Pidió un dato', color: '#8a93b8' },
  ia: { etiqueta: 'Redactó la IA', color: '#b97612' },
  fuera: { etiqueta: 'No entendida', color: '#b8372b' },
  sin_ia: { etiqueta: 'IA no disponible', color: '#c2410c' },
  inactivo: { etiqueta: 'Agente inactivo', color: '#9ca3af' },
}
