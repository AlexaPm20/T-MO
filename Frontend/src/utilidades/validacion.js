import { useEffect, useState } from 'react'

// Texto de un error de la API: lista de mensajes o un solo mensaje
const textoDe = (valor) => (Array.isArray(valor) ? String(valor[0] ?? '') : typeof valor === 'string' ? valor : '')

// Errores por campo del formulario: el mensaje va bajo cada campo; lo que no es de un campo va en «general».
// Con `revisar` (función que regresa { campo: mensaje } con los valores actuales) el formulario guía mientras se llena
// (pendientes.md, fase 2F): cada campo se revisa al salir de él y, si tuvo error, se vuelve a revisar con cada cambio
// hasta quedar bien. Al enviar con errores, el cursor va al primer campo marcado. Para eso el <form> recibe
// {...formulario} y cada campo lleva {...invalido(errores, 'campo')}.
export function useErrores(revisar) {
  const [guardados, setGuardados] = useState({}) // de validar(), del servidor o generales
  const [vivos, setVivos] = useState(() => new Set()) // campos que ya mostraron error: se revisan con cada cambio
  const [intento, setIntento] = useState(0) // cada envío con errores lleva el cursor al primero

  // Lo que se muestra: en los campos vivos manda la revisión con los valores actuales; si ya están bien, lo guardado
  // (por ejemplo, un error del servidor) hasta que se vuelvan a escribir
  const errores = { ...guardados }
  if (revisar && vivos.size) {
    const actuales = revisar() || {}
    for (const campo of vivos) {
      if (actuales[campo]) errores[campo] = actuales[campo]
      else if (guardados[campo] && guardados[campo] === guardados.__local?.[campo]) delete errores[campo]
    }
  }
  delete errores.__local

  useEffect(() => {
    if (!intento) return
    const campo = document.querySelector('[aria-invalid="true"]')
    if (campo) { campo.focus({ preventScroll: true }); campo.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
  }, [intento])

  const marcarVivos = (campos) => setVivos((previos) => {
    const faltan = campos.filter((c) => !previos.has(c))
    return faltan.length ? new Set([...previos, ...faltan]) : previos
  })
  const campoDe = (e) => e.target?.closest?.('[data-campo]')?.dataset.campo

  return {
    errores,
    // Valida con un objeto { campo: mensaje }; devuelve true si no hay errores. Con errores, el cursor va al primero.
    validar: (encontrados) => {
      const limpios = Object.fromEntries(Object.entries(encontrados).filter(([, m]) => m))
      setGuardados({ ...limpios, __local: limpios })
      const campos = Object.keys(limpios)
      if (campos.length) { marcarVivos(campos); setIntento((n) => n + 1) }
      return !campos.length
    },
    // Al escribir en un campo se quita su error guardado (con `revisar`, la revisión en vivo lo marca si sigue mal)
    limpiar: (campo) => setGuardados((previos) => {
      if (!previos[campo]) return previos
      const { [campo]: _, ...resto } = previos
      return resto
    }),
    // Para el <form>: al dejar un campo se revisa y, si está mal, desde entonces se revisa en vivo
    formulario: {
      onBlur: (e) => {
        const campo = campoDe(e)
        if (!campo || !revisar) return
        // Un campo vacío que nunca se tocó no se marca al pasar por él: solo lo escrito o lo ya enviado
        if (!vivos.has(campo) && 'value' in e.target && e.target.value === '') return
        if ((revisar() || {})[campo]) marcarVivos([campo])
      },
    },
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
      setGuardados(encontrados)
      if (Object.keys(encontrados).some((c) => c !== 'general')) setIntento((n) => n + 1)
    },
    general: (mensaje) => setGuardados(mensaje ? { general: mensaje } : {}),
  }
}

// Atributos de un campo con error, para el borde rojo y los lectores de pantalla
export const invalido = (errores, campo) => ({ 'aria-invalid': !!errores[campo] || undefined,
  'aria-describedby': errores[campo] ? `error-${campo}` : undefined, 'data-campo': campo })
