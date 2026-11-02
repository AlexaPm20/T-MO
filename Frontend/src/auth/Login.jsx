import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useSesion } from './contexto'
import PantallaAuth from './PantallaAuth'
import ReenviarVerificacion from './ReenviarVerificacion'
import ErrorCampo from '../componentes/ErrorCampo'
import { invalido, useErrores } from '../utilidades/validacion'

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Pantalla de inicio de sesión
export default function Login() {
  const { usuario, entrar } = useSesion()
  const navigate = useNavigate()
  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  const { errores, validar, limpiar, general } = useErrores()
  const [sinVerificar, setSinVerificar] = useState(false)
  const [enviando, setEnviando] = useState(false)

  if (usuario) return <Navigate to="/" replace />

  async function enviar(e) {
    e.preventDefault()
    const limpio = correo.trim()
    if (!validar({
      correo: !limpio ? 'Escribe tu correo.' : !CORREO_VALIDO.test(limpio) ? 'Escribe un correo válido, como nombre@ut-tijuana.edu.mx.' : '',
      password: !password ? 'Escribe tu contraseña.' : '',
    })) return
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
    <PantallaAuth titulo="Bienvenido" sub="Inicia sesión en tu cuenta para continuar" onSubmit={enviar}>
      <label className="oculto" htmlFor="correo">Correo</label>
      <input id="correo" type="email" autoComplete="username" value={correo}
        onChange={(e) => { setCorreo(e.target.value); limpiar('correo') }} placeholder="Correo · nombre@ut-tijuana.edu.mx"
        {...invalido(errores, 'correo')} />
      <ErrorCampo campo="correo" errores={errores} />
      <label className="oculto" htmlFor="password">Contraseña</label>
      <input id="password" type="password" autoComplete="current-password" value={password}
        onChange={(e) => { setPassword(e.target.value); limpiar('password') }} placeholder="Contraseña"
        {...invalido(errores, 'password')} />
      <ErrorCampo campo="password" errores={errores} />
      <p className="error" role="alert">{errores.general}</p>
      {sinVerificar && <ReenviarVerificacion correo={correo.trim()} />}
      <button className="btn" disabled={enviando}>{enviando ? 'Entrando…' : 'Iniciar sesión'}</button>
      <p className="login-pie">¿No tienes cuenta? <Link to="/registro">Crea una</Link></p>
    </PantallaAuth>
  )
}
