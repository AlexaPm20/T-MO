// Librerías
import { useQuery } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Menu } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { NOTIFICACIONES_RESUMEN } from '../modulos/api'

// Sesión
import { useSesion } from '../auth/contexto'

// Componentes
import Avatar from '../componentes/Avatar'
import PanelNotificaciones from '../modulos/notificaciones/PanelNotificaciones'

// Logos
import isotipo from '../assets/logos/tmo-isotipo-oscuro.svg'

// Archivos del layout
import Icono from './Icono'
import { etiquetaDe, modulosDe } from './menu'
import { useRol } from './proyectoActivo'

// Barra superior: título de la pantalla y, a la derecha, notificaciones, agente y perfil
export default function Cabecera({ menuAbierto, onMenu, ranura }) {
  const rol = useRol()
  const { usuario } = useSesion()
  const { data: avisos } = useQuery({
    queryKey: ['notificaciones', 'resumen'],
    queryFn: () => api(NOTIFICACIONES_RESUMEN),
    refetchInterval: 60_000,
  })
  const noLeidas = avisos?.no_leidas ?? 0
  const [avisosAbiertos, setAvisosAbiertos] = useState(false)
  const campana = useRef(null)
  const cerrarAvisos = useCallback(() => setAvisosAbiertos(false), [])
  const enAvisos = useLocation().pathname.startsWith('/notificaciones')
  const agente = modulosDe(rol).find((m) => m.ruta === 'agente')

  return (
    <header className="cabecera">
      <button className="btn ghost menu-movil" aria-label="Abrir menú" aria-expanded={menuAbierto} onClick={onMenu}>
        <Menu size={20} />
      </button>
      <b className="titulo-movil"><img src={isotipo} alt="" />Teammates Multi Organizational</b>
      <div className="ranura-cab" ref={ranura} />

      <nav className="acciones-cabecera" aria-label="Accesos rápidos">
        <div className="ancla-notif">
          <button type="button" ref={campana} className={`ico-cab${enAvisos || avisosAbiertos ? ' active' : ''}`} title="Notificaciones"
            aria-haspopup="dialog" aria-expanded={avisosAbiertos}
            aria-label={noLeidas ? `Notificaciones, ${noLeidas} sin leer` : 'Notificaciones'} onClick={() => setAvisosAbiertos((a) => !a)}>
            <Icono nombre="bell" />
            {noLeidas > 0 && <span className="badge">{noLeidas}</span>}
          </button>
          {avisosAbiertos && <PanelNotificaciones noLeidas={noLeidas} ancla={campana} onCerrar={cerrarAvisos} />}
        </div>
        {agente && (
          <NavLink to="/agente" className="ico-cab" title={etiquetaDe(agente, rol)} aria-label={etiquetaDe(agente, rol)}>
            <Icono nombre={agente.icono} />
          </NavLink>
        )}
        <NavLink to="/perfil" className="perfil-cab" title="Mi perfil" aria-label="Mi perfil">
          <Avatar nombre={usuario.nombre_completo} foto={usuario.foto} />
          <span className="nombre-cab">{usuario.nombre_completo}</span>
        </NavLink>
      </nav>
    </header>
  )
}
