import { useState } from 'react'
import { api } from '../conexion/cliente'
import { AUTH_REENVIAR_VERIFICACION } from '../modulos/api'

// Botón para pedir otro enlace de verificación
export default function ReenviarVerificacion({ correo }) {
  const [estado, setEstado] = useState('')
  const reenviar = async () => {
    setEstado('enviando')
    try {
      await api(AUTH_REENVIAR_VERIFICACION, { metodo: 'POST', datos: { correo }, reintento: false })
      setEstado('enviado')
    } catch (e) {
      setEstado(e.message)
    }
  }
  return (
    <p className="login-aviso" role="status">
      {estado === 'enviado' ? `Te enviamos un nuevo enlace a ${correo}.`
        : estado && estado !== 'enviando' ? estado
          : <>¿No te llegó el correo? <button type="button" className="enlace" disabled={estado === 'enviando'} onClick={reenviar}>Reenviar enlace</button></>}
    </p>
  )
}
