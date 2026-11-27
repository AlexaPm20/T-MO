import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../conexion/cliente'
import { AUTH_REGISTRO } from '../modulos/api'
import { useSesion } from './contexto'
import PantallaAuth from './PantallaAuth'
import ReenviarVerificacion from './ReenviarVerificacion'
import ErrorCampo from '../componentes/ErrorCampo'
import CampoContrasena from '../componentes/CampoContrasena'
import { invalido, useErrores } from '../utilidades/validacion'
import { contrasena, correo as reglaCorreo, obligatorio } from '../utilidades/reglas'
import ReglasContrasena from '../componentes/ReglasContrasena'

const CAMPOS_API = { nombre_pila: 'nombre_pila', pri_ape: 'pri_ape', seg_ape: 'seg_ape', correo: 'correo', password: 'password' }

// Crear cuenta: cualquiera se registra; el rol (líder o miembro) se tiene por proyecto
export default function Registro() {
  const { usuario, entrar } = useSesion()
  const navigate = useNavigate()
  const [parametros] = useSearchParams()
  const invitacion = parametros.get('invitacion') ?? ''
  const [v, setV] = useState({ nombre_pila: '', pri_ape: '', seg_ape: '', correo: parametros.get('correo') ?? '', password: '', confirmar: '' })
  // Reglas de cada campo: se revisan al salir de él y en vivo después del primer error (utilidades/reglas.js)
  const datosPersona = { nombre: v.nombre_pila, apellido: v.pri_ape, correo: v.correo }
  const revisar = () => ({
    nombre_pila: obligatorio(v.nombre_pila, 'Escribe tu nombre.'),
    pri_ape: obligatorio(v.pri_ape, 'Escribe tu primer apellido.'),
    correo: reglaCorreo(v.correo),
    password: contrasena(v.password, datosPersona),
    confirmar: !v.confirmar ? 'Vuelve a escribir la contraseña.' : v.confirmar !== v.password ? 'Las contraseñas no coinciden.' : '',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const [enviando, setEnviando] = useState(false)
  const [creada, setCreada] = useState(null)

  if (usuario) return <Navigate to="/" replace />

  const cambiar = (campo) => (e) => {
    setV({ ...v, [campo]: e.target.value })
    limpiar(campo)
  }
  const campo = (nombre, placeholder, extra = {}) => (
    <div className="login-campo">
      <label className="oculto" htmlFor={nombre}>{placeholder}</label>
      {extra.type === 'password'
        ? <CampoContrasena id={nombre} value={v[nombre]} onChange={cambiar(nombre)} placeholder={placeholder} {...invalido(errores, nombre)} {...extra} />
        : <input id={nombre} value={v[nombre]} onChange={cambiar(nombre)} placeholder={placeholder} {...invalido(errores, nombre)} {...extra} />}
      <ErrorCampo campo={nombre} errores={errores} />
    </div>
  )

  async function enviar(e) {
    e.preventDefault()
    const correo = v.correo.trim()
    if (!validar(revisar())) return
    setEnviando(true)
    try {
      const { confirmar: _, ...datos } = v
      const respuesta = await api(AUTH_REGISTRO, { metodo: 'POST', reintento: false, datos: { ...datos, correo, invitacion } })
      // Desde una invitación el correo ya está comprobado y la invitación queda aceptada: entra directo al proyecto
      if (respuesta.verificado) {
        if (respuesta.proyecto) {
          try { localStorage.setItem('gestion-equipos.proyecto', String(respuesta.proyecto)) } catch { /* sin almacenamiento */ }
        }
        await entrar(correo, v.password)
        return navigate(respuesta.proyecto ? '/' : '/invitaciones', { replace: true })
      }
      setCreada(respuesta)
    } catch (err) {
      deApi(err, CAMPOS_API)
    } finally {
      setEnviando(false)
    }
  }

  if (creada) {
    return (
      <PantallaAuth titulo="Revisa tu correo" sub={`Te enviamos un enlace a ${creada.correo} para activar tu cuenta.`}>
        <p className="login-texto">Abre el enlace del correo y después inicia sesión. El enlace vence en 3 días.</p>
        {creada.enlace && (
          <p className="login-aviso">Modo desarrollo: el correo se imprime en la consola del backend. <a href={creada.enlace}>Abrir el enlace</a></p>
        )}
        <ReenviarVerificacion correo={creada.correo} />
        <Link className="btn" to="/login">Ir a iniciar sesión</Link>
      </PantallaAuth>
    )
  }

  return (
    <PantallaAuth titulo="Crear cuenta" compacto onSubmit={enviar} formulario={formulario}
      sub={invitacion ? 'Te invitaron a un proyecto. Crea tu cuenta con este correo para unirte.' : 'Crea tus proyectos o únete a los de tu equipo'}>
      <div className="login-fila">
        {campo('nombre_pila', 'Nombre', { autoComplete: 'given-name', autoFocus: true })}
        {campo('pri_ape', 'Primer apellido', { autoComplete: 'family-name' })}
      </div>
      {campo('seg_ape', 'Segundo apellido (opcional)', { autoComplete: 'additional-name' })}
      {campo('correo', 'Correo', { type: 'email', autoComplete: 'email', readOnly: !!invitacion && !!v.correo })}
      <div className="login-fila">
        {campo('password', 'Contraseña', { type: 'password', autoComplete: 'new-password' })}
        {campo('confirmar', 'Confirmar', { type: 'password', autoComplete: 'new-password' })}
      </div>
      <ReglasContrasena clave={v.password} confirmar={v.confirmar} datos={datosPersona} />
      <p className="error" role="alert">{errores.general}</p>
      <button className="btn" disabled={enviando}>{enviando ? 'Creando…' : 'Crear cuenta'}</button>
      <p className="login-pie">¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link></p>
    </PantallaAuth>
  )
}
