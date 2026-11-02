// Mensaje de error bajo un campo del formulario
export default function ErrorCampo({ campo, errores }) {
  return errores[campo] ? <span className="error-campo" id={`error-${campo}`} role="alert">{errores[campo]}</span> : null
}
