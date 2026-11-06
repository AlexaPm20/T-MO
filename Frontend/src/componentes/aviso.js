// Muestra un mensaje breve en pantalla
export const aviso = (texto, tipo = 'success') => window.dispatchEvent(new CustomEvent('aviso', {
  detail: { id: crypto.randomUUID(), texto, tipo, duracion: tipo === 'error' ? 7000 : 4500 },
}))
aviso.success = (texto) => aviso(texto, 'success')
aviso.error = (texto) => aviso(texto, 'error')
aviso.info = (texto) => aviso(texto, 'info')
