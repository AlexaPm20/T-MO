// Reglas comunes de los formularios, con mensajes concretos que dicen qué falta (pendientes.md, fase 2F).
// Cada una regresa '' si el valor está bien o el mensaje para mostrar bajo el campo.

export const obligatorio = (valor, mensaje = 'Este campo es obligatorio.') =>
  (valor == null || String(valor).trim() === '' ? mensaje : '')

export function correo(valor, { obligatorio: requerido = true } = {}) {
  const v = String(valor ?? '').trim()
  if (!v) return requerido ? 'Escribe tu correo.' : ''
  if (/\s/.test(v)) return 'El correo no lleva espacios.'
  const arroba = v.indexOf('@')
  if (arroba < 0) return 'Te falta la @ (por ejemplo, nombre@escuela.edu.mx).'
  if (arroba === 0) return 'Falta el nombre antes de la @.'
  if (v.indexOf('@', arroba + 1) >= 0) return 'El correo solo lleva una @.'
  const dominio = v.slice(arroba + 1)
  if (!dominio) return 'Falta el dominio después de la @ (por ejemplo, gmail.com).'
  if (!dominio.includes('.')) return `Te falta el final del dominio, por ejemplo ${dominio}.com`
  if (/\.$/.test(dominio) || /\.[a-z]?$/i.test(dominio)) return 'El final del dominio está incompleto (por ejemplo, .com o .mx).'
  return ''
}

// Teléfono de México: 10 dígitos (se aceptan espacios, guiones y paréntesis)
export function telefono(valor, { obligatorio: requerido = false } = {}) {
  const digitos = String(valor ?? '').replace(/[\s()-]/g, '')
  if (!digitos) return requerido ? 'Escribe el teléfono.' : ''
  if (/\D/.test(digitos.replace(/^\+52/, ''))) return 'El teléfono solo lleva números.'
  const n = digitos.replace(/^\+52/, '').length
  if (n < 10) return `Faltan ${10 - n} número${10 - n === 1 ? '' : 's'} (son 10).`
  if (n > 10) return `Sobran ${n - 10} número${n - 10 === 1 ? '' : 's'} (son 10).`
  return ''
}

// Fechas en formato AAAA-MM-DD: la de fin no puede ser antes que la de inicio
export const rangoFechas = (inicio, fin, mensaje = 'La fecha límite no puede ser antes del inicio.') =>
  (inicio && fin && fin < inicio ? mensaje : '')

export function monto(valor, { obligatorio: requerido = true, minimo = 0.01 } = {}) {
  if (valor === '' || valor == null) return requerido ? 'Escribe el monto.' : ''
  const n = Number(valor)
  if (Number.isNaN(n)) return 'El monto solo lleva números.'
  if (n < minimo) return minimo > 0 ? 'El monto debe ser mayor que cero.' : `El monto debe ser al menos ${minimo}.`
  return ''
}

// ===== Contraseña: las mismas reglas que valida el servidor (AUTH_PASSWORD_VALIDATORS) =====
// Las más comunes que rechaza el servidor (CommonPasswordValidator): aquí solo una muestra para avisar antes;
// el servidor tiene la lista completa y decide al final.
const COMUNES = new Set(['12345678', '123456789', '1234567890', 'password', 'contraseña', 'contrasena', 'qwerty123',
  'qwertyui', '11111111', '00000000', 'password1', 'iloveyou', 'abc12345', 'abcd1234', '87654321', 'asdfghjk', 'tmo12345'])

const sinAcentos = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Requisitos con su estado para la lista que se palomea mientras se escribe: [{ clave, texto, ok }]
export function requisitosContrasena(clave, { nombre = '', apellido = '', correo: correoUsuario = '' } = {}) {
  const c = sinAcentos(clave)
  const datos = [nombre, apellido, String(correoUsuario).split('@')[0]].map(sinAcentos).filter((d) => d.length >= 3)
  return [
    { clave: 'largo', texto: 'Al menos 8 caracteres', ok: clave.length >= 8 },
    { clave: 'numeros', texto: 'Que no sea solo números', ok: clave.length > 0 && !/^\d+$/.test(clave) },
    { clave: 'comun', texto: 'Que no sea una contraseña común', ok: clave.length > 0 && !COMUNES.has(c) },
    { clave: 'datos', texto: 'Que no se parezca a tu nombre o correo', ok: clave.length > 0 && !datos.some((d) => c.includes(d)) },
  ]
}

export function contrasena(clave, datos) {
  if (!clave) return 'Escribe una contraseña.'
  const falta = requisitosContrasena(clave, datos).find((r) => !r.ok)
  return falta ? `${falta.texto}.` : ''
}
