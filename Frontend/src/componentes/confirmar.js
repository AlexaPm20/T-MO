// Pide confirmación con un modal de la app; responde true o false
export const confirmar = ({ titulo, mensaje, aceptar = 'Aceptar', peligro = false }) =>
  new Promise((responder) => window.dispatchEvent(new CustomEvent('confirmar', { detail: { titulo, mensaje, aceptar, peligro, responder } })))
