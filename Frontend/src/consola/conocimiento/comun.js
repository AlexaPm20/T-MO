// Datos compartidos por la pantalla principal y el detalle de Conocimiento.

export const PERIODOS = { 30: 'Últimos 30 días', 90: 'Últimos 90 días', anio: 'Este año' }

// Clase de la etiqueta, texto largo y texto corto para la cifra
export const CONFIANZA = {
  buena: ['ok', 'Confiabilidad buena', 'Buena'],
  regular: ['warn', 'Confiabilidad regular', 'Regular'],
  baja: ['bad', 'Confiabilidad baja', 'Baja'],
  sin: ['', 'Sin calificar', 'Sin dato'],
}

export const confianza = (valor) => CONFIANZA[valor] ?? CONFIANZA.sin

// Primer día del periodo elegido en el selector
export const inicioDe = (clave) => {
  const fecha = new Date()
  if (clave === 'anio') return `${fecha.getFullYear()}-01-01`
  fecha.setDate(fecha.getDate() - Number(clave))
  return fecha.toISOString().slice(0, 10)
}

// Preguntas útiles con las que se hizo el análisis
export const preguntasDe = (extraccion) =>
  Number(extraccion?.estructura?.registros_utiles ?? extraccion?.cantidad_registros ?? 0)

// Temas que encontró el modelo no supervisado
export const temasDe = (noSupervisado) => noSupervisado?.metricas?.grupos?.length ?? 0

// Fecha corta con año, para tablas y documentos
export const fechaDe = (valor) => {
  if (!valor) return '—'
  const fecha = valor.length === 10 ? new Date(`${valor}T12:00:00`) : new Date(valor)
  return fecha.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '')
}

// Periodo analizado: inicio – fin
export const periodoDe = (extraccion) =>
  extraccion ? `${fechaDe(extraccion.periodo_inicio)} – ${fechaDe(extraccion.periodo_fin)}` : '—'
