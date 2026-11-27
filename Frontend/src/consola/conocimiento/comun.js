// Datos compartidos por la pantalla principal y el detalle de Conocimiento.

export const DIAS = [7, 15, 30]
export const etiquetaDias = (dias) => `${dias} días`

// Clase de la etiqueta, texto largo y texto corto para la cifra
export const CONFIANZA = {
  buena: ['ok', 'Confiabilidad buena', 'Buena'],
  regular: ['warn', 'Confiabilidad regular', 'Regular'],
  baja: ['bad', 'Confiabilidad baja', 'Baja'],
  sin: ['', 'Sin calificar', 'Sin dato'],
}

export const confianza = (valor) => CONFIANZA[valor] ?? CONFIANZA.sin

// Días que abarca una extracción (los reportes viejos pueden tener otros periodos)
export const diasDe = (extraccion) => {
  if (!extraccion?.periodo_inicio || !extraccion?.periodo_fin) return null
  const inicio = new Date(`${extraccion.periodo_inicio}T12:00:00`)
  const fin = new Date(`${extraccion.periodo_fin}T12:00:00`)
  return Math.round((fin - inicio) / 86400000) + 1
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

// Los reportes viejos guardaron «sin IA»; en pantalla se lee «automatizado»
export const automatizado = (texto) => String(texto ?? '')
  .replace(/se resolvió sin IA/g, 'se resolvió de forma automatizada')
  .replace(/^Sin IA, /, 'Automatizada, ')

// Cifras con separador de miles
export const numero = (valor) => Number(valor ?? 0).toLocaleString('es-MX')

// Cambio contra el periodo anterior; el PDF usa otras flechas porque su fuente no trae ▲▼■
export function cambio(actual, anterior, puntos = false, dias = null, flechas = '▲▼■') {
  if (anterior == null) return ''
  const referencia = dias ? `los ${dias} días anteriores` : 'el periodo anterior'
  if (anterior === 0) return actual === 0 ? `Sin cambios vs. ${referencia}` : 'Sin periodo anterior comparable'
  const delta = puntos ? actual - anterior : ((actual - anterior) / anterior) * 100
  const flecha = flechas[delta > 0 ? 0 : delta < 0 ? 1 : 2]
  return `${flecha} ${Math.abs(delta).toFixed(0)} ${puntos ? 'pp' : '%'} vs. ${referencia}`
}
