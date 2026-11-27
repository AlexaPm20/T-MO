import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../conexion/cliente'
import { AUTH_RECUPERAR } from '../modulos/api'
import PantallaAuth from './PantallaAuth'
import ErrorCampo from '../componentes/ErrorCampo'
import { invalido, useErrores } from '../utilidades/validacion'
import { correo as reglaCorreo } from '../utilidades/reglas'

// Pedir el enlace para crear una contraseña nueva: siempre responde igual exista o no la cuenta
export default function Recuperar() {
  const [correo, setCorreo] = useState('')
  const revisar = () => ({ correo: reglaCorreo(correo) })
  const { errores, validar, limpiar, general, formulario } = useErrores(revisar)
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)

  async function enviar(e) {
    e.preventDefault()
    const limpio = correo.trim()
    if (!validar(revisar())) return
    setEnviando(true)
    try {
      await api(AUTH_RECUPERAR, { metodo: 'POST', datos: { correo: limpio } })
      setEnviado(true)
    } catch (err) {
      general(err.message)
    } finally {
      setEnviando(false)
    }
  }

  if (enviado) {
    return (
      <PantallaAuth titulo="Recupera tu contraseña" sub="Escribe tu correo y te enviaremos un enlace para crear una nueva">
        <p className="sub">Si el correo está registrado, te llegará un enlace para crear una contraseña nueva. Revisa también la carpeta de spam.</p>
        <Link className="btn ghost" to="/login">Volver a iniciar sesión</Link>
        <p className="login-pie"><Link to="/login">Volver a iniciar sesión</Link></p>
      </PantallaAuth>
    )
  }

  return (
    <PantallaAuth titulo="Recupera tu contraseña" sub="Escribe tu correo y te enviaremos un enlace para crear una nueva"
      onSubmit={enviar} formulario={formulario}>
      <label className="oculto" htmlFor="correo">Correo</label>
      <input id="correo" type="email" autoComplete="username" value={correo}
        onChange={(e) => { setCorreo(e.target.value); limpiar('correo') }} placeholder="Correo · nombre@ut-tijuana.edu.mx"
        {...invalido(errores, 'correo')} />
      <ErrorCampo campo="correo" errores={errores} />
      <p className="error" role="alert">{errores.general}</p>
      <button className="btn" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar enlace'}</button>
      <p className="login-pie"><Link to="/login">Volver a iniciar sesión</Link></p>
    </PantallaAuth>
  )
}
