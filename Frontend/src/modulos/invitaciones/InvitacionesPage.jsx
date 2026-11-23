// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { INVITACION_RESPONDER, INVITACIONES } from '../api'

// Proyecto activo
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import EstadoContenido from '../../componentes/EstadoContenido'

// Utilidades
import { fechaCorta, ROLES_PROYECTO } from '../../utilidades/formato'
import Esqueleto from '../../componentes/Esqueleto'
import { clasePresencia, useListaPresente } from '../presenciaLista'

// Invitaciones pendientes a proyectos: al aceptar, entras como miembro en el área indicada
export default function InvitacionesPage() {
  const cliente = useQueryClient()
  const navegar = useNavigate()
  const { setProyectoId } = useProyectoActivo()
  const { data: lista = [], isLoading, error } = useQuery({ queryKey: ['invitaciones'], queryFn: () => api(INVITACIONES) })
  const tarjetas = useListaPresente(lista) // la que se acepta o rechaza sale antes de quitarse

  const responder = useMutation({
    mutationFn: ({ invitacion, respuesta }) => api(INVITACION_RESPONDER(invitacion.id, respuesta), { metodo: 'POST' }),
    onSuccess: async (_, { invitacion, respuesta }) => {
      cliente.invalidateQueries({ queryKey: ['invitaciones'] })
      cliente.invalidateQueries({ queryKey: ['notificaciones'] })
      if (respuesta === 'rechazar') return aviso('Invitación rechazada')
      await cliente.invalidateQueries({ queryKey: ['proyectos'] })
      setProyectoId(invitacion.proyecto)
      aviso(`Te uniste a «${invitacion.proyecto_nombre}»`)
      navegar('/')
    },
    onError: (e) => aviso(e.message),
  })

  const rechazar = async (invitacion) => {
    if (await confirmar({ titulo: 'Rechazar invitación', mensaje: `¿Rechazar la invitación a «${invitacion.proyecto_nombre}»?`,
      aceptar: 'Rechazar', peligro: true })) responder.mutate({ invitacion, respuesta: 'rechazar' })
  }

  return (
    <>
      <Encabezado titulo="Invitaciones" sub="Proyectos a los que te invitaron; al aceptar, entras como miembro del área indicada" />
      {error ? <EstadoContenido error titulo={error.message} />
        : isLoading ? <Esqueleto forma="tarjetas" filas={3} etiqueta="Cargando invitaciones" />
          : tarjetas.length ? (
            <div className="mod-mosaicos desplaza escalonada">
              {tarjetas.map(({ item: i, clave, ...p }) => (
                <article className={`card doc-mosaico${clasePresencia(p)}`} key={clave}>
                  <div className="doc-mosaico-cab">
                    <i className="kpi-ico"><Mail size={20} /></i>
                    <span className="tag">{ROLES_PROYECTO[i.rol]}</span>
                    {i.funcion_nombre && <span className="tag p">{i.funcion_nombre}</span>}
                  </div>
                  <h2>{i.proyecto_nombre}</h2>
                  <p className="sub doc-mosaico-desc">{i.invitado_por_nombre} te invitó el {fechaCorta(i.fecha_registro)}.</p>
                  <div className="row doc-mosaico-acciones">
                    <button className="btn" disabled={responder.isPending} aria-busy={responder.isPending} onClick={() => responder.mutate({ invitacion: i, respuesta: 'aceptar' })}>
                      Aceptar
                    </button>
                    <button className="btn ghost" disabled={responder.isPending} aria-busy={responder.isPending} onClick={() => rechazar(i)}>Rechazar</button>
                  </div>
                </article>
              ))}
            </div>
          ) : <EstadoContenido className="aparece" titulo="No tienes invitaciones pendientes." />}
    </>
  )
}
