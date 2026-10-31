// Librerías
import { useQuery } from '@tanstack/react-query'
import { NavLink } from 'react-router-dom'
import { Menu } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { NOTIFICACIONES_RESUMEN } from '../modulos/api'

// Sesión
import { useSesion } from '../auth/contexto'

// Componentes
import Avatar from '../componentes/Avatar'

// Archivos del layout
import Icono from './Icono'
import { etiquetaDe, modulosDe } from './menu'

// Barra superior: título de la pantalla y, a la derecha, notificaciones, perfil y agente
export default function Cabecera({ menuAbierto, onMenu, ranura }) {
  const { usuario } = useSesion()
  const { data: avisos } = useQuery({
    queryKey: ['notificaciones', 'resumen'],
    queryFn: () => api(NOTIFICACIONES_RESUMEN),
    refetchInterval: 60_000,
  })
  const noLeidas = avisos?.no_leidas ?? 0
  const agente = modulosDe(usuario.rol).find((m) => m.ruta === 'agente')

  return (
    <header className="cabecera">
      <button className="btn ghost menu-movil" aria-label="Abrir menú" aria-expanded={menuAbierto} onClick={onMenu}>
        <Menu size={20} />
      </button>
      <b className="titulo-movil">Gestión de equipos</b>
      <div className="ranura-cab" ref={ranura} />

      <nav className="acciones-cabecera" aria-label="Accesos rápidos">
        <NavLink to="/notificaciones" className="ico-cab" title="Notificaciones"
          aria-label={noLeidas ? `Notificaciones, ${noLeidas} sin leer` : 'Notificaciones'}>
          <Icono nombre="bell" />
          {noLeidas > 0 && <span className="badge">{noLeidas}</span>}
        </NavLink>
        <NavLink to="/perfil" className="perfil-cab" title="Mi perfil" aria-label="Mi perfil">
          <Avatar nombre={usuario.nombre_completo} foto={usuario.foto} />
          <span className="nombre-cab">{usuario.nombre_completo}</span>
        </NavLink>
        {agente && (
          <NavLink to="/agente" className="ico-cab" title={etiquetaDe(agente, usuario.rol)} aria-label={etiquetaDe(agente, usuario.rol)}>
            <Icono nombre={agente.icono} />
          </NavLink>
        )}
      </nav>
    </header>
  )
}
