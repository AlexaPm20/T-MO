import { useState } from 'react'

// Texto de un error de la API: lista de mensajes o un solo mensaje
const textoDe = (valor) => (Array.isArray(valor) ? String(valor[0] ?? '') : typeof valor === 'string' ? valor : '')

// Errores por campo del formulario: el mensaje va bajo cada campo; lo que no es de un campo va en «general»
export function useErrores() {
  const [errores, setErrores] = useState({})
  return {
    errores,
    // Valida con un objeto { campo: mensaje }; devuelve true si no hay errores
    validar: (encontrados) => {
      const limpios = Object.fromEntries(Object.entries(encontrados).filter(([, m]) => m))
      setErrores(limpios)
      return !Object.keys(limpios).length
    },
    // Al escribir en un campo se quita su error
    limpiar: (campo) => setErrores((previos) => {
      if (!previos[campo]) return previos
      const { [campo]: _, ...resto } = previos
      return resto
    }),
    // Errores que regresa la API; equivalencias = { campoApi: campoFormulario }
    deApi: (error, equivalencias = {}) => {
      const datos = error?.datos
      const encontrados = {}
      if (datos && typeof datos === 'object' && !Array.isArray(datos)) {
        for (const [clave, valor] of Object.entries(datos)) {
          const campo = equivalencias[clave]
          if (campo && textoDe(valor)) encontrados[campo] ??= textoDe(valor)
        }
      }
      if (!Object.keys(encontrados).length) encontrados.general = error?.message ?? 'Ocurrió un error.'
      setErrores(encontrados)
    },
    general: (mensaje) => setErrores(mensaje ? { general: mensaje } : {}),
  }
}

// Atributos de un campo con error, para el borde rojo y los lectores de pantalla
export const invalido = (errores, campo) => ({ 'aria-invalid': !!errores[campo] || undefined,
  'aria-describedby': errores[campo] ? `error-${campo}` : undefined })
