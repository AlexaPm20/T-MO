// Muestra un texto con los nombres entre comillas angulares («…») en negritas y color, sin las comillas.
// Los mensajes del backend (notificaciones, agente, errores) marcan así actividades, proyectos o personas.
export default function Resaltado({ texto }) {
  if (typeof texto !== 'string' || !texto.includes('«')) return texto ?? null
  return texto.split(/«([^»]*)»/).map((parte, i) => (i % 2 ? <b key={i} className="resalte">{parte}</b> : parte))
}
