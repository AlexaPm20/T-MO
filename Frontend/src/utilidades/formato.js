// Etiquetas de los códigos que guarda la API y formatos de fecha y moneda (es-MX)

export const PRIORIDADES = {
  baja: { etiqueta: 'Baja', color: 'var(--prio-baja)' },
  media: { etiqueta: 'Media', color: 'var(--prio-media)' },
  alta: { etiqueta: 'Alta', color: 'var(--prio-alta)' },
  urgente: { etiqueta: 'Urgente', color: 'var(--prio-urgente)' },
}

export const ROLES_PROYECTO = { lider: 'Líder', miembro: 'Miembro' }
export const ESTADOS_PROYECTO = { pendiente: 'Pendiente', en_proceso: 'En proceso', en_pausa: 'En pausa', completado: 'Completado', cancelado: 'Cancelado' }
export const ESTADOS_ACTIVIDAD = { pendiente: 'Pendiente', en_proceso: 'En proceso', terminada: 'Terminada' }
export const ESTADOS_REUNION = { propuesta: 'Propuesta', aprobada: 'Aprobada', rechazada: 'Rechazada' }
export const MODALIDADES = { presencial: 'Presencial', virtual: 'Virtual' }

// "AAAA-MM-DD" a Date local
export function deIso(texto) {
  const [y, m, d] = texto.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

// Date a "AAAA-MM-DD"
export const aIso = (fecha) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`

// Fecha de hoy en "AAAA-MM-DD"
export const hoyIso = () => aIso(new Date())

// Texto de fecha a Date
const aFecha = (valor) => (valor.length === 10 ? deIso(valor) : new Date(valor))

// Fecha corta
export const fechaCorta = (valor) => aFecha(valor).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' })
// Fecha larga
export const fechaLarga = (valor) =>
  aFecha(valor).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
// Fecha en números: 12-06-2026
export const fechaNumerica = (valor) => {
  const f = aFecha(valor)
  return `${String(f.getDate()).padStart(2, '0')}-${String(f.getMonth() + 1).padStart(2, '0')}-${f.getFullYear()}`
}
// Fecha con hora
export const fechaHora = (valor) =>
  new Date(valor).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

// ISO a valor de <input type="datetime-local">
export const aLocal = (iso) => {
  if (!iso) return ''
  const fecha = new Date(iso)
  return new Date(fecha - fecha.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
// Valor de <input type="datetime-local"> a ISO
export const deLocal = (local) => (local ? new Date(local).toISOString() : null)
// Hora
export const hora = (valor) => valor?.slice(0, 5) ?? ''

// Cantidad en pesos (sin centavos, salvo que se pidan decimales)
export const moneda = (valor, decimales = 0) =>
  Number(valor).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: decimales, maximumFractionDigits: decimales })

// Número como porcentaje
export const porcentaje = (fraccion, decimales = 0) =>
  fraccion == null ? '—' : `${(Number(fraccion) * 100).toFixed(decimales)}%`

// Iniciales de un nombre
export const iniciales = (nombre = '') =>
  nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()

// Texto del aviso de vencimiento
export function vence(dias) {
  if (dias < 0) return `Vencida hace ${-dias} ${-dias === 1 ? 'día' : 'días'}`
  if (dias === 0) return 'Vence hoy'
  return `En ${dias} ${dias === 1 ? 'día' : 'días'}`
}
