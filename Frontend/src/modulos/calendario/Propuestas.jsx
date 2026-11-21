// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarClock } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { REUNION_DECISION } from '../api'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'

// Utilidades
import { deIso, hora } from '../../utilidades/formato'

const fechaLarga = (iso) => deIso(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })

// Ícono de la barra superior con las propuestas de reunión en un panel flotante (se cierra al hacer clic fuera o con Escape).
// Líder: reuniones propuestas por aprobar. Miembro: sus propuestas esperando aprobación o rechazadas.
export default function Propuestas({ esLider, reuniones, usuarioId, nombre, proyectoId }) {
  const [abierto, setAbierto] = useState(false)
  const ancla = useRef(null)
  const panel = useRef(null)
  useEffect(() => {
    if (!abierto) return undefined
    const fuera = (e) => { if (!panel.current?.contains(e.target) && !ancla.current?.contains(e.target)) setAbierto(false) }
    const tecla = (e) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla) }
  }, [abierto])

  const lista = esLider
    ? reuniones.filter((r) => r.estado === 'propuesta')
    : reuniones.filter((r) => r.creado_por === usuarioId && r.estado !== 'aprobada')
  // La insignia cuenta lo que espera respuesta: por aprobar (líder) o propias esperando (miembro)
  const cuenta = esLider ? lista.length : lista.filter((r) => r.estado === 'propuesta').length
  const nombrePanel = esLider ? 'Reuniones por aprobar' : 'Mis propuestas'
  const titulo = cuenta ? `${nombrePanel}, ${cuenta}` : nombrePanel

  return (
    <div className="ancla-notif">
      <button type="button" ref={ancla} className={`ico-cab${abierto ? ' active' : ''}`} title={titulo} aria-label={titulo}
        aria-haspopup="dialog" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <CalendarClock size={19} />
        {cuenta > 0 && <span className="badge">{cuenta}</span>}
      </button>
      {abierto && (
        <div className="panel-notif" ref={panel} role="dialog" aria-label={nombrePanel}>
          <div className="panel-notif-cab">
            <div>
              <b>{nombrePanel}</b>
              <span className="sub">{esLider
                ? (cuenta ? `${cuenta} por aprobar` : 'Ninguna por aprobar')
                : (cuenta ? `${cuenta} esperando aprobación` : 'Ninguna esperando aprobación')}</span>
            </div>
          </div>
          {esLider
            ? <PorAprobar reuniones={lista} nombre={nombre} proyectoId={proyectoId} />
            : <MisPropuestas reuniones={lista} />}
        </div>
      )}
    </div>
  )
}

// Reuniones pendientes de aprobar
function PorAprobar({ reuniones, nombre, proyectoId }) {
  const cliente = useQueryClient()
  const decidir = useMutation({
    mutationFn: ({ id, aprobar }) => api(REUNION_DECISION(id), { metodo: 'POST', datos: { aprobar } }),
    onSuccess: (_, { aprobar }) => {
      for (const clave of ['reuniones', 'calendario', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(aprobar ? 'Reunión aprobada' : 'Reunión rechazada')
    },
  })
  if (!reuniones.length) return <p className="sub vacio cal-propuestas-vacio">No hay reuniones propuestas por aprobar.</p>
  return (
    <>
      <div className="lista-notif en-panel">
        {reuniones.map((r) => (
          <div className="cal-propuesta" key={r.id}>
            <Avatar nombre={nombre(r.creado_por)} />
            <div className="cal-propuesta-texto">
              <b>{r.titulo}</b>
              <span className="sub">{nombre(r.creado_por)} · {fechaLarga(r.fecha)} · {hora(r.hora)} · {r.modalidad === 'virtual' ? 'Virtual' : 'Presencial'}</span>
              <span className="cal-propuesta-acciones">
                <button className="btn chico" disabled={decidir.isPending} aria-busy={decidir.isPending} onClick={() => decidir.mutate({ id: r.id, aprobar: true })}>Aprobar</button>
                <button className="btn ghost chico" disabled={decidir.isPending} aria-busy={decidir.isPending} onClick={() => decidir.mutate({ id: r.id, aprobar: false })}>Rechazar</button>
              </span>
            </div>
          </div>
        ))}
      </div>
      {decidir.error && <p className="error cal-propuestas-error" role="alert">{decidir.error.message}</p>}
    </>
  )
}

// Reuniones propuestas por el usuario
function MisPropuestas({ reuniones }) {
  if (!reuniones.length) return <p className="sub vacio cal-propuestas-vacio">No tienes propuestas de reunión pendientes.</p>
  return (
    <div className="lista-notif en-panel">
      {reuniones.map((r) => (
        <div className="cal-propuesta" key={r.id}>
          <div className="cal-propuesta-texto">
            <b>{r.titulo}</b>
            <span className="sub">{fechaLarga(r.fecha)} · {hora(r.hora)}</span>
          </div>
          <span className={`tag ${r.estado === 'propuesta' ? 'warn' : 'bad'}`}>
            {r.estado === 'propuesta' ? 'Esperando aprobación' : 'Rechazada'}
          </span>
        </div>
      ))}
    </div>
  )
}
