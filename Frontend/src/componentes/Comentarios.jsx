// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Trash2 } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { COMENTARIO, COMENTARIOS, COMENTARIOS_DE } from '../modulos/api'

// Sesión
import { useSesion } from '../auth/contexto'

// Componentes
import Avatar from './Avatar'
import { aviso } from './aviso'

// Utilidades
import { fechaHora } from '../utilidades/formato'

// Comentarios de una actividad, reporte o minuta
export default function Comentarios({ tipo, id, nombre, alCambiar, autorPublicacion }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const [texto, setTexto] = useState('')
  const clave = ['comentarios', tipo, id]
  const { data: comentarios = [], isLoading, error: errorConsulta } = useQuery({
    queryKey: clave,
    queryFn: () => api(COMENTARIOS_DE(tipo, id)),
  })

  const refrescar = () => {
    cliente.invalidateQueries({ queryKey: clave })
    alCambiar?.()
  }
  const publicar = useMutation({
    mutationFn: () => api(COMENTARIOS, { metodo: 'POST', datos: { contenido: texto.trim(), [tipo]: id } }),
    onSuccess: () => {
      setTexto('')
      refrescar()
      aviso('Comentario publicado')
    },
  })
  const borrar = useMutation({
    mutationFn: (comentarioId) => api(COMENTARIO(comentarioId), { metodo: 'DELETE' }),
    onSuccess: () => {
      refrescar()
      aviso('Comentario eliminado')
    },
  })
  const error = errorConsulta ?? publicar.error ?? borrar.error

  return (
    <div>
      {isLoading ? <p className="sub">Cargando comentarios…</p>
        : comentarios.length === 0 ? <p className="sub">Aún no hay comentarios.</p>
          : comentarios.map((c) => (
            <div className="cm" key={c.id}>
              <div className="row" style={{ gap: 8 }}>
                <Avatar nombre={nombre(c.usuario)} />
                <b className="flex1" style={{ fontWeight: 600 }}>{nombre(c.usuario)}</b>
                <span className="sub">{fechaHora(c.fecha_registro)}</span>
                {(c.usuario === usuario.id || autorPublicacion === usuario.id || usuario.rol === 'lider') && (
                  <button className="btn ghost chico" aria-label="Eliminar comentario" disabled={borrar.isPending}
                    title={c.usuario === usuario.id ? 'Eliminar' : 'Eliminar (líder)'} onClick={() => borrar.mutate(c.id)}>
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
              <p>{c.contenido}</p>
            </div>
          ))}
      <textarea className="campo" rows={2} placeholder="Escribe un comentario" aria-label="Nuevo comentario"
        value={texto} onChange={(e) => setTexto(e.target.value)} />
      <button className="btn" style={{ marginTop: 8 }} disabled={!texto.trim() || publicar.isPending}
        onClick={() => publicar.mutate()}>
        Comentar
      </button>
      {error && <p className="error" role="alert">{error.message}</p>}
    </div>
  )
}
