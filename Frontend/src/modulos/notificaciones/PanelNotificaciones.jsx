// Librerías
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { NOTIFICACIONES } from '../api'

// Archivos del módulo
import { useLeer } from './avisos'
import ItemNotificacion from './ItemNotificacion'
import Esqueleto from '../../componentes/Esqueleto'
import { clasePresencia, useListaPresente } from '../presenciaLista'

const MAXIMO = 10

// Contenido del panel de la campana (componentes/Flotante): las 10 notificaciones más recientes; «Ver todas» lleva al módulo
export default function PanelNotificaciones({ noLeidas, onCerrar }) {
  const navegar = useNavigate()
  const { data: lista = [], isLoading, error } = useQuery({
    queryKey: ['notificaciones', 'recientes', MAXIMO],
    queryFn: () => api(NOTIFICACIONES({ limite: MAXIMO })),
  })
  const { una, todas } = useLeer()
  const filas = useListaPresente(lista)


  const abrir = (n, ruta) => {
    if (!n.leida) una.mutate(n.id)
    onCerrar()
    navegar(ruta)
  }

  return (
    <>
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
        {isLoading ? <Esqueleto forma="lista" filas={3} className="esq-en-panel" />
          : error ? <p className="error">{error.message}</p>
            : filas.length ? filas.map((f) => <ItemNotificacion key={f.clave} n={f.item} onAbrir={abrir} clase={clasePresencia(f)} />)
              : <p className="sub vacio">No tienes notificaciones.</p>}
      </div>
      <button className="panel-notif-pie" onClick={() => { onCerrar(); navegar('/notificaciones') }}>Ver todas</button>
    </>
  )
}
