// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, CalendarClock } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { REUNION_DECISION } from '../api'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'
import Flotante from '../../componentes/Flotante'

// Utilidades
import { deIso, hora } from '../../utilidades/formato'
import EstadoContenido from '../../componentes/EstadoContenido'
import { clasePresencia, useListaPresente } from '../presenciaLista'

const fechaLarga = (iso) => deIso(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })

// Ícono de la barra superior con las propuestas de reunión en un panel flotante (se cierra al hacer clic fuera o con Escape).
// Líder: reuniones propuestas por aprobar. Miembro: sus propuestas esperando aprobación o rechazadas.
export default function Propuestas({ esLider, reuniones, usuarioId, nombre, proyectoId }) {
  const [abierto, setAbierto] = useState(false)

  const lista = esLider
    ? reuniones.filter((r) => r.estado === 'propuesta')
    : reuniones.filter((r) => r.creado_por === usuarioId && r.estado !== 'aprobada')
  // La insignia cuenta lo que espera respuesta: por aprobar (líder) o propias esperando (miembro)
  const cuenta = esLider ? lista.length : lista.filter((r) => r.estado === 'propuesta').length
  const nombrePanel = esLider ? 'Reuniones por aprobar' : 'Mis propuestas'
  const titulo = cuenta ? `${nombrePanel}, ${cuenta}` : nombrePanel

  return (
    <Flotante icono={<CalendarClock size={19} />} titulo={titulo} panelEtiqueta={nombrePanel} cuenta={cuenta}
      abierto={abierto} onCambio={setAbierto}>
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
    </Flotante>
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
  // Las que se aprueban o rechazan salen de la lista antes de quitarse
  const presentes = useListaPresente(reuniones)
  if (!presentes.length) return <EstadoContenido compacto icono={CalendarCheck} className="cal-propuestas-vacio aparece" titulo="No hay reuniones propuestas por aprobar." />
  return (
    <>
      <div className="lista-notif en-panel">
        {presentes.map(({ item: r, clave, ...p }) => (
          <div className={`cal-propuesta${clasePresencia(p)}`} key={clave}>
            <Avatar nombre={nombre(r.creado_por)} />
            <div className="cal-propuesta-texto">
              <b>{r.titulo}</b>
              <span className="sub">{nombre(r.creado_por)}, {fechaLarga(r.fecha)}, {hora(r.hora)}, {r.modalidad === 'virtual' ? 'Virtual' : 'Presencial'}</span>
              <span className="cal-propuesta-acciones">
                <button className="btn chico" disabled={decidir.isPending} aria-busy={decidir.isPending} onClick={() => decidir.mutate({ id: r.id, aprobar: true })}>Aprobar</button>
                <button className="btn ghost chico" disabled={decidir.isPending} aria-busy={decidir.isPending} onClick={() => decidir.mutate({ id: r.id, aprobar: false })}>Rechazar</button>
              </span>
            </div>
          </div>
        ))}
      </div>
      {decidir.error && <EstadoContenido error compacto className="cal-propuestas-error" titulo="No se pudo responder la propuesta"
        descripcion="Revisa tu conexión y vuelve a intentarlo." />}
    </>
  )
}

// Reuniones propuestas por el usuario
function MisPropuestas({ reuniones }) {
  if (!reuniones.length) return <EstadoContenido compacto icono={CalendarCheck} className="cal-propuestas-vacio" titulo="No tienes propuestas de reunión pendientes." />
  return (
    <div className="lista-notif en-panel">
      {reuniones.map((r) => (
        <div className="cal-propuesta" key={r.id}>
          <div className="cal-propuesta-texto">
            <b>{r.titulo}</b>
            <span className="sub">{fechaLarga(r.fecha)}, {hora(r.hora)}</span>
          </div>
          <span className={`tag ${r.estado === 'propuesta' ? 'warn' : 'bad'}`}>
            {r.estado === 'propuesta' ? 'Esperando aprobación' : 'Rechazada'}
          </span>
        </div>
      ))}
    </div>
  )
}
