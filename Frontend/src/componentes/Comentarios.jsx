// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { MessageSquare, Send, Trash2 } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { COMENTARIO, COMENTARIOS, COMENTARIOS_DE } from '../modulos/api'

// Sesión
import { useSesion } from '../auth/contexto'
import { useRol } from '../layout/proyectoActivo'

// Componentes
import Avatar from './Avatar'
import { aviso } from './aviso'
import { confirmar } from './confirmar'

// Utilidades
import { fechaHora } from '../utilidades/formato'
import EstadoContenido from './EstadoContenido'
import Esqueleto from './Esqueleto'
import { useAparece } from './cargaSuave'

// Comentarios de una actividad, reporte o minuta
export default function Comentarios({ tipo, id, nombre, alCambiar }) {
  const { usuario } = useSesion()
  const rol = useRol()
  const cliente = useQueryClient()
  const [texto, setTexto] = useState('')
  const clave = ['comentarios', tipo, id]
  const { data: comentarios = [], isLoading } = useQuery({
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
  const error = publicar.error ?? borrar.error
  const entrada = useAparece(isLoading)

  return (
    <div className="comentarios" aria-busy={isLoading || undefined}>
      {/* La lista es la que crece y hace scroll dentro del panel; el cuadro de escribir queda fijo abajo */}
      <div className="comentarios-lista">
        {isLoading ? <Esqueleto forma="lista" filas={2} etiqueta="Cargando comentarios" />
          : comentarios.length === 0 ? <EstadoContenido compacto icono={MessageSquare} titulo="Aún no hay comentarios." />
            : comentarios.map((c) => (
              <div className={`cm ${entrada}`} key={c.id}>
                <div className="cm-cab">
                  <Avatar nombre={nombre(c.usuario)} />
                  <span className="cm-quien"><b>{nombre(c.usuario)}</b><span className="sub">{fechaHora(c.fecha_registro)}</span></span>
                  {(c.usuario === usuario.id || rol === 'lider') && (
                    <button className="btn-icono" aria-label="Eliminar comentario" disabled={borrar.isPending} aria-busy={borrar.isPending}
                      title={c.usuario === usuario.id ? 'Eliminar' : 'Eliminar (líder)'} onClick={async () => (await confirmar({ titulo: 'Eliminar comentario', mensaje: '¿Eliminar este comentario? Esta acción no se puede deshacer.', aceptar: 'Eliminar', peligro: true })) && borrar.mutate(c.id)}>
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
                <p>{c.contenido}</p>
              </div>
            ))}
      </div>
      <div className="comentar">
        <textarea className="campo" rows={2} placeholder="Escribe un comentario" aria-label="Nuevo comentario"
          value={texto} onChange={(e) => setTexto(e.target.value)} />
        <button className="btn" disabled={!texto.trim() || publicar.isPending} onClick={() => publicar.mutate()}>
          <Send size={16} aria-hidden="true" /> Comentar
        </button>
      </div>
      {error && <p className="error" role="alert">{error.message}</p>}
    </div>
  )
}
