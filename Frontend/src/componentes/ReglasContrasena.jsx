// Librerías
import { Check, Circle } from 'lucide-react'

// Utilidades
import { requisitosContrasena } from '../utilidades/reglas'

// Requisitos de la contraseña visibles desde el inicio y palomeados mientras se escribe (pendientes.md, fase 2F).
// Son las mismas reglas que valida el servidor. Con `confirmar` agrega «Las contraseñas coinciden».
export default function ReglasContrasena({ clave = '', datos, confirmar, id }) {
  const requisitos = requisitosContrasena(clave, datos)
  if (confirmar !== undefined) {
    requisitos.push({ clave: 'coinciden', texto: 'Las contraseñas coinciden', ok: Boolean(clave) && clave === confirmar })
  }
  return (
    <ul className="reglas-contrasena" id={id} aria-live="polite">
      {requisitos.map((r) => (
        <li key={r.clave} className={r.ok ? 'ok' : ''}>
          {r.ok ? <Check size={14} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
          <span>{r.texto}</span>
          <span className="oculto">{r.ok ? ' (cumplido)' : ' (pendiente)'}</span>
        </li>
      ))}
    </ul>
  )
}
