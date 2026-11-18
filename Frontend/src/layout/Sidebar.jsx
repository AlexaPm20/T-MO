// Librerías
import { LogOut, TriangleAlert } from 'lucide-react'
import { NavLink } from 'react-router-dom'

// Sesión y proyecto activo
import { useSesion } from '../auth/contexto'
import { useProyectoActivo } from './proyectoActivo'

// Logos
import isotipo from '../assets/logos/tmo-isotipo-oscuro.svg'

// Utilidades
import { deIso, fechaLarga } from '../utilidades/formato'

// Archivos del layout
import Icono from './Icono'
import { agruparMenu, etiquetaDe, menuLateral, requiereProyecto } from './menu'

const ROLES = { lider: 'Líder', miembro: 'Miembro' }
// Iniciales del nombre
const iniciales = (u) => `${u.nombre_pila[0] ?? ''}${u.pri_ape[0] ?? ''}`

// Aviso cuando faltan «días de aviso» o menos para el fin estimado de un proyecto en curso
function avisoFin(p) {
  if (!p?.fecha_fin || ['completado', 'cancelado'].includes(p.estado)) return null
  const hoy = new Date()
  const dias = Math.round((deIso(p.fecha_fin) - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 86400000)
  if (dias > (p.dias_alerta ?? 5)) return null
  if (dias < 0) return `El fin estimado (${fechaLarga(p.fecha_fin)}) ya pasó.`
  if (dias === 0) return 'El fin estimado del proyecto es hoy.'
  return `Faltan ${dias} ${dias === 1 ? 'día' : 'días'} para el fin estimado (${fechaLarga(p.fecha_fin)}).`
}

// Menú lateral: módulos por sección y, abajo, el proyecto activo (informativo; se elige en el módulo Proyectos) y la cuenta
export default function Sidebar({ abierto, onNavegar }) {
  const { usuario, salir } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const aviso = avisoFin(proyecto)
  const grupos = agruparMenu(menuLateral(rol).filter((m) => proyecto || !requiereProyecto(m)))

  return (
    <aside className={abierto ? 'abierto' : ''}>
      <div className="brand">
        <div className="marca"><img src={isotipo} alt="T'MO" />Teammates Multi Organizational</div>
      </div>

      <nav aria-label="Menú principal">
        {grupos.map((g) => (
          <div key={g.seccion} className="grupo-menu">
            <span className="rotulo-menu">{g.seccion}</span>
            {g.modulos.map((m) => (
              <NavLink key={m.ruta} to={`/${m.ruta}`} onClick={onNavegar}>
                <Icono nombre={m.icono} /><span>{etiquetaDe(m, rol)}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="pie-lateral">
        <div className="proyecto-lateral">
          <small>Proyecto activo</small>
          <b className="proyecto-actual" title={proyecto?.nombre}>{proyecto?.nombre ?? 'Sin proyectos'}</b>
          {aviso && <p className="aviso-fin" role="status"><TriangleAlert size={15} />{aviso}</p>}
        </div>
        <div className="usuario-lateral">
          <span className="av" style={usuario.foto ? { backgroundImage: `url(${usuario.foto})` } : undefined}>
            {usuario.foto ? '' : iniciales(usuario)}
          </span>
          <div>
            <b>{usuario.nombre_completo}</b>
            <small>{proyecto ? `${ROLES[rol]} del proyecto` : 'Sin proyectos'}</small>
          </div>
          <button type="button" className="salir-lateral" onClick={salir} title="Cerrar sesión" aria-label="Cerrar sesión">
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
        <small className="version-app">T&apos;MO v{import.meta.env.VITE_VERSION}</small>
      </div>
    </aside>
  )
}
