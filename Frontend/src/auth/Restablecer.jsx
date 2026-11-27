import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../conexion/cliente'
import { AUTH_RESTABLECER } from '../modulos/api'
import PantallaAuth from './PantallaAuth'
import ErrorCampo from '../componentes/ErrorCampo'
import CampoContrasena from '../componentes/CampoContrasena'
import ReglasContrasena from '../componentes/ReglasContrasena'
import { aviso } from '../componentes/aviso'
import { invalido, useErrores } from '../utilidades/validacion'
import { contrasena } from '../utilidades/reglas'

// Crear la contraseña nueva con el uid y el token del enlace que llegó por correo
export default function Restablecer() {
  const [parametros] = useSearchParams()
  const navigate = useNavigate()
  const uid = parametros.get('uid') ?? ''
  const token = parametros.get('token') ?? ''
  const [v, setV] = useState({ password: '', confirmar: '' })
  const revisar = () => ({
    password: contrasena(v.password),
    confirmar: !v.confirmar ? 'Vuelve a escribir la contraseña.' : v.confirmar !== v.password ? 'Las contraseñas no coinciden.' : '',
  })
  const { errores, validar, limpiar, general, formulario } = useErrores(revisar)
  const [enviando, setEnviando] = useState(false)
  const enlaceInvalido = !uid || !token

  const cambiar = (campo) => (e) => {
    setV({ ...v, [campo]: e.target.value })
    limpiar(campo)
  }
  const campo = (nombre, placeholder) => (
    <div className="login-campo">
      <label className="oculto" htmlFor={nombre}>{placeholder}</label>
      <CampoContrasena id={nombre} autoComplete="new-password" value={v[nombre]} onChange={cambiar(nombre)}
        placeholder={placeholder} {...invalido(errores, nombre)} />
      <ErrorCampo campo={nombre} errores={errores} />
    </div>
  )

  async function enviar(e) {
    e.preventDefault()
    if (!validar(revisar())) return
    setEnviando(true)
    try {
      await api(AUTH_RESTABLECER, { metodo: 'POST', reintento: false, datos: { uid, token, nueva: v.password } })
      aviso('Contraseña actualizada. Ya puedes iniciar sesión.')
      navigate('/login')
    } catch (err) {
      general(err.message)
    } finally {
      setEnviando(false)
    }
  }

  if (enlaceInvalido) {
    return (
      <PantallaAuth titulo="Crea tu contraseña nueva" sub="Debe cumplir las mismas reglas que al registrarte" compacto>
        <p className="error" role="alert">El enlace no es válido.</p>
        <Link className="enlace" to="/recuperar">Pedir otro enlace</Link>
      </PantallaAuth>
    )
  }

  return (
    <PantallaAuth titulo="Crea tu contraseña nueva" sub="Debe cumplir las mismas reglas que al registrarte" compacto
      onSubmit={enviar} formulario={formulario}>
      <div className="login-fila">
        {campo('password', 'Contraseña nueva')}
        {campo('confirmar', 'Confirmar')}
      </div>
      <ReglasContrasena clave={v.password} confirmar={v.confirmar} />
      <p className="error" role="alert">{errores.general}</p>
      {/enlace/i.test(errores.general ?? '') && <Link className="enlace" to="/recuperar">Pedir otro enlace</Link>}
      <button className="btn" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar contraseña'}</button>
    </PantallaAuth>
  )
}
