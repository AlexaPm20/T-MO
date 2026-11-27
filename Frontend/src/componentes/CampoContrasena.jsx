import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

// Campo de contraseña con un botón de ojo para mostrar u ocultar lo escrito.
// Recibe las mismas props que un <input> (id, value, onChange, autoComplete, placeholder, aria-*…).
export default function CampoContrasena({ type: _type, ...props }) {
  const [visible, setVisible] = useState(false)
  const etiqueta = visible ? 'Ocultar contraseña' : 'Mostrar contraseña'
  return (
    <span className="campo-contrasena">
      <input {...props} type={visible ? 'text' : 'password'} />
      <button type="button" className="campo-contrasena-ojo" aria-label={etiqueta} title={etiqueta}
        aria-pressed={visible} aria-controls={props.id}
        onMouseDown={(e) => e.preventDefault()} onClick={() => setVisible((v) => !v)}>
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </span>
  )
}
