// Librerías
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellDot } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { NOTIFICACIONES } from '../api'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import Indicador from '../../layout/Indicador'

// Archivos del módulo
import { TIPOS_NOTIFICACION, useLeer } from './avisos'
import ItemNotificacion from './ItemNotificacion'
import Selector from '../../componentes/Selector'

// Pantalla de notificaciones: todas, con filtros y orden
export default function NotificacionesPage() {
  const navegar = useNavigate()
  const [noLeidas, setNoLeidas] = useState(false)
  const [orden, setOrden] = useState('recientes')
  const [tipo, setTipo] = useState('')
  const { data: lista = [], isLoading, error } = useQuery({
    queryKey: ['notificaciones', 'lista', noLeidas, orden],
    queryFn: () => api(NOTIFICACIONES({ noLeidas, orden })),
  })
  const { una, todas } = useLeer()
  const visibles = lista.filter((n) => !tipo || n.tipo === tipo)
  const pendientes = lista.filter((n) => !n.leida).length

  const abrir = (n, ruta) => {
    if (!n.leida) una.mutate(n.id)
    navegar(ruta)
  }

  return (
    <>
      <Encabezado titulo="Notificaciones" sub="Avisos de asignaciones, vencimientos, reuniones, cambios de estado e incidentes">
        <button className="btn" disabled={todas.isPending || (!noLeidas && !pendientes)} onClick={() => todas.mutate()}>
          Marcar todas como leídas
        </button>
      </Encabezado>

      <div className="notif-bento llena">
        <div className="card columna notif-principal">
          <p className="sub" style={{ margin: '0 0 8px' }}>
            {visibles.length} {visibles.length === 1 ? 'notificación' : 'notificaciones'}{!noLeidas && ` · ${pendientes} sin leer`}
          </p>
          <div className="desplaza lista-notif">
            {isLoading ? <p className="sub">Cargando…</p>
              : error ? <p className="error">{error.message}</p>
                : visibles.length ? visibles.map((n) => <ItemNotificacion key={n.id} n={n} onAbrir={abrir} />)
                  : <p className="sub vacio">{noLeidas ? 'No tienes notificaciones sin leer.' : 'No hay notificaciones.'}</p>}
          </div>
        </div>

        <div className="notif-lateral">
          <div className="notif-cifras kpis-compactas">
            <Indicador acento icono={BellDot} titulo="Sin leer" valor={pendientes} />
            <Indicador icono={Bell} titulo="Mostradas" valor={visibles.length} />
          </div>
          <div className="card notif-filtros">
            <div className="chips">
              <button className="chip" aria-pressed={!noLeidas} onClick={() => setNoLeidas(false)}>Todas</button>
              <button className="chip" aria-pressed={noLeidas} onClick={() => setNoLeidas(true)}>No leídas</button>
            </div>
            <label className="filtro">Tipo
              <Selector value={tipo} onChange={(e) => setTipo(e.target.value)}>
                <option value="">Todos</option>
                {Object.entries(TIPOS_NOTIFICACION).map(([clave, t]) => <option key={clave} value={clave}>{t.etiqueta}</option>)}
              </Selector>
            </label>
            <label className="filtro">Orden
              <Selector value={orden} onChange={(e) => setOrden(e.target.value)}>
                <option value="recientes">Más recientes primero</option>
                <option value="antiguas">Más antiguas primero</option>
              </Selector>
            </label>
          </div>
        </div>
      </div>
    </>
  )
}
