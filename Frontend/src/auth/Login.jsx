import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useSesion } from './contexto'
import PantallaAuth from './PantallaAuth'
import ReenviarVerificacion from './ReenviarVerificacion'
import ErrorCampo from '../componentes/ErrorCampo'
import CampoContrasena from '../componentes/CampoContrasena'
import { invalido, useErrores } from '../utilidades/validacion'
import { correo as reglaCorreo, obligatorio } from '../utilidades/reglas'

// Pantalla de inicio de sesión
export default function Login() {
  const { usuario, entrar } = useSesion()
  const navigate = useNavigate()
  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  const revisar = () => ({
    correo: reglaCorreo(correo),
    password: obligatorio(password, 'Escribe tu contraseña.'),
  })
  const { errores, validar, limpiar, general, formulario } = useErrores(revisar)
  const [sinVerificar, setSinVerificar] = useState(false)
  const [enviando, setEnviando] = useState(false)

  if (usuario) return <Navigate to="/" replace />

  async function enviar(e) {
    e.preventDefault()
    const limpio = correo.trim()
    if (!validar(revisar())) return
    setEnviando(true)
    setSinVerificar(false)
    try {
      await entrar(limpio, password)
      navigate('/', { replace: true })
    } catch (err) {
      setSinVerificar(err.datos?.codigo === 'correo_no_verificado')
      general(err.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <PantallaAuth titulo="Bienvenido" sub="Inicia sesión en tu cuenta para continuar" onSubmit={enviar} formulario={formulario}>
      <label className="oculto" htmlFor="correo">Correo</label>
      <input id="correo" type="email" autoComplete="username" value={correo}
        onChange={(e) => { setCorreo(e.target.value); limpiar('correo') }} placeholder="Correo"
        {...invalido(errores, 'correo')} />
      <ErrorCampo campo="correo" errores={errores} />
      <label className="oculto" htmlFor="password">Contraseña</label>
      <CampoContrasena id="password" autoComplete="current-password" value={password}
        onChange={(e) => { setPassword(e.target.value); limpiar('password') }} placeholder="Contraseña"
        {...invalido(errores, 'password')} />
      <ErrorCampo campo="password" errores={errores} />
      <Link className="login-olvide" to="/recuperar">¿Olvidaste tu contraseña?</Link>
      <p className="error" role="alert">{errores.general}</p>
      {sinVerificar && <ReenviarVerificacion correo={correo.trim()} />}
      <button className="btn" disabled={enviando}>{enviando ? 'Entrando…' : 'Iniciar sesión'}</button>
      <p className="login-pie">¿No tienes cuenta? <Link to="/registro">Crea una</Link></p>
    </PantallaAuth>
  )
}
