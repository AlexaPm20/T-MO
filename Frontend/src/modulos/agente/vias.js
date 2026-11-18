// Cómo resolvió el agente cada mensaje (PreguntaAgente.via): etiqueta y color para la consola
export const VIAS = {
  banco: { etiqueta: 'Banco de respuestas', color: '#5FD3A2' },
  fija: { etiqueta: 'Respuesta incluida', color: '#B4C3D8' },
  atajo: { etiqueta: 'Atajo sin IA', color: '#9DB7FF' },
  herramienta: { etiqueta: 'Consulta con datos', color: '#56C1F0' },
  accion: { etiqueta: 'Acción por confirmar', color: '#7FA8D9' },
  pregunta: { etiqueta: 'Pidió un dato', color: '#B0BDCF' },
  ia: { etiqueta: 'Redactó la IA', color: '#F4C063' },
  fuera: { etiqueta: 'No entendida', color: '#FF8F85' },
  sin_ia: { etiqueta: 'IA no disponible', color: '#FFA96B' },
  inactivo: { etiqueta: 'Agente inactivo', color: '#8EA0BA' },
}
