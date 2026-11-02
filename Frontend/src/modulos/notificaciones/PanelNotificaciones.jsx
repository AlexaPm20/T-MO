// Librerías
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { NOTIFICACIONES } from '../api'

// Archivos del módulo
import { useLeer } from './avisos'
import ItemNotificacion from './ItemNotificacion'

const MAXIMO = 10

// Panel desplegado bajo la campana con las 10 notificaciones más recientes; «Ver todas» lleva al módulo
export default function PanelNotificaciones({ noLeidas, ancla, onCerrar }) {
  const navegar = useNavigate()
  const panel = useRef(null)
  const { data: lista = [], isLoading, error } = useQuery({
    queryKey: ['notificaciones', 'recientes', MAXIMO],
    queryFn: () => api(NOTIFICACIONES({ limite: MAXIMO })),
  })
  const { una, todas } = useLeer()

  // Se cierra al hacer clic fuera o con Escape
  useEffect(() => {
    const fuera = (e) => {
      if (!panel.current?.contains(e.target) && !ancla.current?.contains(e.target)) onCerrar()
    }
    const tecla = (e) => {
      if (e.key === 'Escape') { onCerrar(); ancla.current?.focus() }
    }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [ancla, onCerrar])

  const abrir = (n, ruta) => {
    if (!n.leida) una.mutate(n.id)
    onCerrar()
    navegar(ruta)
  }

  return (
    <div className="panel-notif" ref={panel} role="dialog" aria-label="Notificaciones">
      <div className="panel-notif-cab">
        <div>
          <b>Notificaciones</b>
          <span className="sub">{noLeidas ? `${noLeidas} sin leer` : 'Estás al día'}</span>
        </div>
        {noLeidas > 0 && (
          <button className="enlace" disabled={todas.isPending} onClick={() => todas.mutate()}>Marcar todas como leídas</button>
        )}
      </div>
      <div className="lista-notif en-panel">
        {isLoading ? <p className="sub vacio">Cargando…</p>
          : error ? <p className="error">{error.message}</p>
            : lista.length ? lista.map((n) => <ItemNotificacion key={n.id} n={n} onAbrir={abrir} />)
              : <p className="sub vacio">No tienes notificaciones.</p>}
      </div>
      <button className="panel-notif-pie" onClick={() => { onCerrar(); navegar('/notificaciones') }}>Ver todas</button>
    </div>
  )
}
