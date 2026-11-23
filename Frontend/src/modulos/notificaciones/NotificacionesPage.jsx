// Librerías
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BellOff, CheckCheck } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { NOTIFICACIONES } from '../api'

// Componentes
import BarraFiltros, { Interruptor } from '../../componentes/BarraFiltros'
import Encabezado from '../../componentes/Encabezado'

// Archivos del módulo
import { TIPOS_NOTIFICACION, useLeer } from './avisos'
import ItemNotificacion from './ItemNotificacion'
import Selector from '../../componentes/Selector'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import { clasePresencia, useCambio, useListaPresente } from '../presenciaLista'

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
  const filas = useListaPresente(visibles) // las que se leen (con «No leídas») o llegan entran y salen
  const cambioSinLeer = useCambio(isLoading ? null : lista.filter((n) => !n.leida).length)
  const pendientes = lista.filter((n) => !n.leida).length

  const abrir = (n, ruta) => {
    if (!n.leida) una.mutate(n.id)
    navegar(ruta)
  }

  return (
    <>
      <Encabezado titulo="Notificaciones" sub="Avisos de asignaciones, vencimientos, reuniones, cambios de estado e incidentes">
        <button className="btn" disabled={todas.isPending || (!noLeidas && !pendientes)} onClick={() => todas.mutate()}>
          <CheckCheck size={16} /> Marcar todas como leídas
        </button>
      </Encabezado>

      {/* Filtros arriba, como en las demás pantallas */}
      <BarraFiltros>
        <Interruptor etiqueta="Mostrar" valor={noLeidas} onCambio={setNoLeidas} opciones={[
          { valor: false, etiqueta: 'Todas' },
          { valor: true, etiqueta: 'No leídas', cuenta: isLoading ? null : pendientes },
        ]} />
        <Selector className="chico" aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos los tipos</option>
          {Object.entries(TIPOS_NOTIFICACION).map(([clave, t]) => <option key={clave} value={clave}>{t.etiqueta}</option>)}
        </Selector>
        <Selector className="chico" aria-label="Orden" value={orden} onChange={(e) => setOrden(e.target.value)}>
          <option value="recientes">Más recientes primero</option>
          <option value="antiguas">Más antiguas primero</option>
        </Selector>
      </BarraFiltros>

      <div className="notif-bento llena">
        <div className="card columna notif-principal">
          <p className="sub" style={{ margin: '0 0 8px' }}>
            {isLoading ? <Esqueleto forma="linea" /> : <>{visibles.length} {visibles.length === 1 ? 'notificación' : 'notificaciones'}{!noLeidas && <> · <span className={`cifra-mov ${cambioSinLeer}`}>{pendientes}</span> sin leer</>}</>}
          </p>
          <div className="desplaza lista-notif escalonada" aria-busy={isLoading || undefined}>
            {isLoading ? <Esqueleto forma="lista" filas={6} etiqueta="Cargando notificaciones" />
              : error ? <p className="error">{error.message}</p>
                : filas.length ? filas.map((f) => <ItemNotificacion key={f.clave} n={f.item} onAbrir={abrir} clase={clasePresencia(f)} />)
                  : <EstadoContenido compacto icono={BellOff} className="aparece" titulo={noLeidas ? 'No tienes notificaciones sin leer.' : 'No hay notificaciones.'} />}
          </div>
        </div>

      </div>
    </>
  )
}
