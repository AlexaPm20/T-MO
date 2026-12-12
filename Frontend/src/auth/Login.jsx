import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { api } from '../conexion/cliente'
import { AUTH_SESION_CODIGO, AUTH_SESION_LIBERAR } from '../modulos/api'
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
  const [sesionActiva, setSesionActiva] = useState(false)
  const [codigoEnviado, setCodigoEnviado] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [enviandoCodigo, setEnviandoCodigo] = useState(false)
  const [avisoSesion, setAvisoSesion] = useState('')

  if (usuario) return <Navigate to="/" replace />

  async function enviar(e) {
    e.preventDefault()
    const limpio = correo.trim()
    if (!validar(revisar())) return
    setEnviando(true)
    setSinVerificar(false)
    setAvisoSesion('')
    try {
      await entrar(limpio, password)
      navigate('/', { replace: true })
    } catch (err) {
      if (err.status === 409) {
        setSesionActiva(true)
        setCodigoEnviado(false)
        setCodigo('')
        setAvisoSesion(err.message)
        general('')
        return
      }
      setSinVerificar(err.datos?.codigo === 'correo_no_verificado')
      general(err.message)
    } finally {
      setEnviando(false)
    }
  }

  function cerrarAvisoSesion() {
    setSesionActiva(false)
    setCodigoEnviado(false)
    setCodigo('')
    setAvisoSesion('')
    general('')
  }

  async function enviarCodigo() {
    setEnviandoCodigo(true)
    setAvisoSesion('')
    try {
      await api(AUTH_SESION_CODIGO, { metodo: 'POST', datos: { correo: correo.trim() }, reintento: false })
      setCodigoEnviado(true)
      setAvisoSesion(`Enviamos el código a ${correo.trim()}. Si pides otro, llega el mismo mientras siga vigente. Revisa también la carpeta de spam.`)
    } catch (err) {
      if (err.status === 409) {
        setSesionActiva(false)
        setCodigoEnviado(false)
        setCodigo('')
        setAvisoSesion(err.message)
        return
      }
      setAvisoSesion(err.message)
    } finally {
      setEnviandoCodigo(false)
    }
  }

  async function liberarSesion() {
    if (codigo.trim().length !== 6) return setAvisoSesion('Escribe el código de 6 dígitos.')
    setEnviandoCodigo(true)
    setAvisoSesion('')
    try {
      await api(AUTH_SESION_LIBERAR, {
        metodo: 'POST', datos: { correo: correo.trim(), codigo: codigo.trim() }, reintento: false,
      })
      setSesionActiva(false)
      setCodigoEnviado(false)
      setCodigo('')
      setPassword('')
      setAvisoSesion('Sesión anterior cerrada. Inicia sesión de nuevo.')
    } catch (err) {
      setAvisoSesion(err.message)
    } finally {
      setEnviandoCodigo(false)
    }
  }

  return (
    <PantallaAuth titulo="Bienvenido" sub="Inicia sesión en tu cuenta para continuar" onSubmit={enviar} formulario={formulario}>
      <label className="oculto" htmlFor="correo">Correo</label>
      <input id="correo" type="email" autoComplete="username" value={correo}
        onChange={(e) => { setCorreo(e.target.value); limpiar('correo'); setSesionActiva(false); setCodigoEnviado(false); setAvisoSesion('') }} placeholder="Correo"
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
      {sesionActiva && (
        <div className="login-sesion-activa" role="alert">
          <div className="login-sesion-cab">
            <b>Ya hay una sesión activa</b>
            <button type="button" className="login-sesion-cerrar" onClick={cerrarAvisoSesion} aria-label="Cerrar aviso de sesión"><X size={16} /></button>
          </div>
          <p>{avisoSesion}</p>
          {!codigoEnviado ? (
            <button type="button" className="btn ghost" disabled={enviandoCodigo} onClick={enviarCodigo}>
              {enviandoCodigo ? 'Enviando…' : 'Cerrar sesión en otro dispositivo'}
            </button>
          ) : (
            <div className="login-codigo">
              <label htmlFor="codigo-sesion">Código de 6 dígitos</label>
              <input id="codigo-sesion" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); liberarSesion() } }} />
              <div className="row envuelve">
                <button type="button" className="btn ghost chico" disabled={enviandoCodigo} onClick={enviarCodigo}>Reenviar</button>
                <button type="button" className="btn chico" disabled={enviandoCodigo || codigo.length !== 6} onClick={liberarSesion}>
                  {enviandoCodigo ? 'Verificando…' : 'Cerrar sesión anterior'}
                </button>
              </div>
            </div>
          )}
          <button type="button" className="enlace login-sesion-volver" onClick={cerrarAvisoSesion}>Ya cerré la sesión en el otro dispositivo</button>
        </div>
      )}
      {avisoSesion && !sesionActiva && <p className="login-aviso" role="status">{avisoSesion}</p>}
      {!sesionActiva && <button className="btn" disabled={enviando}>{enviando ? 'Entrando…' : 'Iniciar sesión'}</button>}
      <p className="login-pie">¿No tienes cuenta? <Link to="/registro">Crea una</Link></p>
    </PantallaAuth>
  )
}
