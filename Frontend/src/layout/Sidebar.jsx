// Librerías
import { TriangleAlert } from 'lucide-react'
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
import { etiquetaDe, menuLateral, requiereProyecto } from './menu'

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

// Menú lateral; el proyecto activo se elige en el módulo Proyectos
export default function Sidebar({ abierto, onNavegar }) {
  const { usuario, salir } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const aviso = avisoFin(proyecto)

  return (
    <aside className={abierto ? 'abierto' : ''}>
      <div className="brand">
        <div className="marca"><img src={isotipo} alt="T'MO" />Teammates Multi Organizational</div>
      </div>

      <nav aria-label="Menú principal">
        {menuLateral(rol).filter((m) => proyecto || !requiereProyecto(m)).map((m) => (
          <NavLink key={m.ruta} to={`/${m.ruta}`} onClick={onNavegar}>
            <Icono nombre={m.icono} />{etiquetaDe(m, rol)}
          </NavLink>
        ))}
      </nav>

      <div className="pie-lateral">
        <div className="who">
          <small>Proyecto activo</small>
          <b className="proyecto-actual" title={proyecto?.nombre}>{proyecto?.nombre ?? 'Sin proyectos'}</b>
          {aviso && <p className="aviso-fin" role="status"><TriangleAlert size={15} />{aviso}</p>}
        </div>
        <div className="who">
          <div className="row">
            <span className="av" style={usuario.foto ? { backgroundImage: `url(${usuario.foto})` } : undefined}>
              {usuario.foto ? '' : iniciales(usuario)}
            </span>
            <div>
              <b>{usuario.nombre_completo}</b>
              <small>{proyecto ? `${ROLES[rol]} del proyecto` : 'Sin proyectos'}</small>
            </div>
          </div>
          <button className="btn ghost" onClick={salir}>Cerrar sesión</button>
        </div>
        <small className="version-app">T'MO v{import.meta.env.VITE_VERSION}</small>
      </div>
    </aside>
  )
}
