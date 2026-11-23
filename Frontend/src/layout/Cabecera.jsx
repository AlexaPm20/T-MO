// Librerías
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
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
import Flotante from '../componentes/Flotante'

// Logos
import isotipo from '../assets/logos/tmo-isotipo-oscuro.svg'

// Archivos del layout
import Icono from './Icono'
import { etiquetaDe, modulosDe } from './menu'
import { useRol } from './proyectoActivo'

// Barra superior: título de la pantalla y, a la derecha, notificaciones, agente y perfil
export default function Cabecera({ menuAbierto, onMenu, ranura, botonMenu }) {
  const rol = useRol()
  const { usuario } = useSesion()
  const { data: avisos } = useQuery({
    queryKey: ['notificaciones', 'resumen'],
    queryFn: () => api(NOTIFICACIONES_RESUMEN),
    refetchInterval: 60_000,
  })
  const noLeidas = avisos?.no_leidas ?? 0
  const [avisosAbiertos, setAvisosAbiertos] = useState(false)
  const enAvisos = useLocation().pathname.startsWith('/notificaciones')
  const agente = modulosDe(rol).find((m) => m.ruta === 'agente')

  return (
    <header className="cabecera">
      <button ref={botonMenu} type="button" className="btn ghost menu-movil" aria-label="Abrir menú" aria-expanded={menuAbierto}
        aria-controls="menu-lateral" onClick={onMenu}>
        <Menu size={20} aria-hidden="true" />
      </button>
      <b className="titulo-movil"><img src={isotipo} alt="" />Teammates Multi Organizational</b>
      <div className="ranura-cab" ref={ranura} />

      <nav className="acciones-cabecera" aria-label="Accesos rápidos">
        <Flotante icono={<Icono nombre="bell" />} titulo="Notificaciones" panelEtiqueta="Notificaciones" activo={enAvisos}
          etiqueta={noLeidas ? `Notificaciones, ${noLeidas} sin leer` : 'Notificaciones'} cuenta={noLeidas}
          abierto={avisosAbiertos} onCambio={setAvisosAbiertos}>
          {(cerrar) => <PanelNotificaciones noLeidas={noLeidas} onCerrar={cerrar} />}
        </Flotante>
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
