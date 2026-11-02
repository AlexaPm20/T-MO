import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../conexion/cliente'
import { AUTH_VERIFICAR } from '../modulos/api'
import PantallaAuth from './PantallaAuth'

// Abre el enlace del correo y marca la cuenta como verificada
export default function Verificar() {
  const [parametros] = useSearchParams()
  const [estado, setEstado] = useState({ cargando: true, error: '' })
  const enviado = useRef(false)

  useEffect(() => {
    if (enviado.current) return
    enviado.current = true
    api(AUTH_VERIFICAR, { metodo: 'POST', reintento: false, datos: { token: parametros.get('token') ?? '' } })
      .then(() => setEstado({ cargando: false, error: '' }))
      .catch((e) => setEstado({ cargando: false, error: e.message }))
  }, [parametros])

  if (estado.cargando) return <PantallaAuth titulo="Verificando…" sub="Un momento, estamos activando tu cuenta" />
  return estado.error ? (
    <PantallaAuth titulo="Enlace no válido" sub={estado.error}>
      <p className="login-texto">Inicia sesión con tu correo y contraseña para pedir un enlace nuevo.</p>
      <Link className="btn" to="/login">Ir a iniciar sesión</Link>
    </PantallaAuth>
  ) : (
    <PantallaAuth titulo="¡Correo verificado!" sub="Tu cuenta ya está activa">
      <p className="login-texto">Inicia sesión para crear tu primer proyecto o responder las invitaciones que te hayan enviado.</p>
      <Link className="btn" to="/login">Iniciar sesión</Link>
    </PantallaAuth>
  )
}
