// Librerías
import { Folder, LogOut, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
import { esMovil, useEsMovil } from './menuColapsado'
import { usePastillaMenu } from './pastillaMenu'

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

// Menú lateral: módulos por sección y, abajo, el proyecto activo (informativo; se elige en el módulo Proyectos) y la cuenta.
// Escritorio: tarjeta oscura flotante que se colapsa a solo íconos con un clic en el logo o el nombre (con globos de ayuda
// al pasar el mouse o con el foco). Teléfono: cajón que entra desde la izquierda; se cierra con la X, con Escape, con clic fuera y al navegar.
export default function Sidebar({ abierto, onCerrar, colapsado, animando, onColapsar }) {
  const { usuario, salir } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const aviso = avisoFin(proyecto)
  const grupos = agruparMenu(menuLateral(rol).filter((m) => proyecto || !requiereProyecto(m)))
  const firmaMenu = grupos.map((g) => g.modulos.map((m) => m.ruta).join(',')).join('|')

  const nav = useRef(null)
  // Al terminar de colapsar o expandir se vuelve a medir (sin animarla); mientras cambia el ancho la sigue el ResizeObserver
  const { pastilla, porClic } = usePastillaMenu(nav, `${colapsado}|${animando}|${firmaMenu}`)

  // Globo con el nombre de la opción (solo en escritorio con el menú colapsado)
  const [globo, setGlobo] = useState(null)
  const mostrarGlobo = (e, texto) => {
    if (!colapsado || animando || esMovil()) return
    const caja = e.currentTarget.getBoundingClientRect()
    const menu = e.currentTarget.closest('aside').getBoundingClientRect()
    setGlobo({ texto, x: menu.right + 10, y: caja.top + caja.height / 2 })
  }
  const ocultarGlobo = () => setGlobo(null)
  const conGlobo = (texto) => ({
    onMouseEnter: (e) => mostrarGlobo(e, texto), onMouseLeave: ocultarGlobo,
    onFocus: (e) => mostrarGlobo(e, texto), onBlur: ocultarGlobo,
  })
  // Al colapsar o expandir el globo se quita (se vuelve a ubicar al pasar el mouse cuando termina)
  const [colapsadoPrevio, setColapsadoPrevio] = useState(colapsado)
  if (colapsadoPrevio !== colapsado) {
    setColapsadoPrevio(colapsado)
    setGlobo(null)
  }

  // Cajón del teléfono: al abrir, el foco va a la primera opción; Escape lo cierra
  useEffect(() => {
    if (!abierto) return undefined
    const cuadro = requestAnimationFrame(() => nav.current?.querySelector('a')?.focus())
    const alTeclear = (e) => { if (e.key === 'Escape') onCerrar() }
    document.addEventListener('keydown', alTeclear)
    return () => {
      cancelAnimationFrame(cuadro)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [abierto, onCerrar])

  const textoProyecto = proyecto?.nombre ?? 'Sin proyectos'
  const movil = useEsMovil()
  const leyendaColapsar = colapsado ? 'Expandir menú' : 'Colapsar menú'
  const marca = <><img src={isotipo} alt="T'MO" /><span className="menu-texto">Teammates Multi Organizational</span></>

  return (
    <aside id="menu-lateral" aria-label="Menú lateral" className={abierto ? 'abierto' : ''}>
      <div className="brand">
        {/* Escritorio: el logo y el nombre colapsan o expanden el menú. Teléfono: solo marca (el cajón se cierra con la X) */}
        {movil ? (
          <div className="marca">{marca}</div>
        ) : (
          <button type="button" className="marca" onClick={onColapsar} aria-controls="menu-lateral" aria-expanded={!colapsado}
            aria-label={leyendaColapsar} title={leyendaColapsar}>
            {marca}
          </button>
        )}
        <button type="button" className="menu-cerrar" onClick={onCerrar} aria-label="Cerrar menú">
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <nav ref={nav} aria-label="Menú principal" className={pastilla ? 'con-pastilla' : ''}>
        {pastilla && <span className={`menu-pastilla${pastilla.animar ? '' : ' quieta'}`} aria-hidden="true"
          style={{ width: pastilla.ancho, height: pastilla.alto, transform: `translate(${pastilla.x}px, ${pastilla.y}px)` }} />}
        {grupos.map((g) => (
          <div key={g.seccion} className="grupo-menu">
            <span className="rotulo-menu">{g.seccion}</span>
            {g.modulos.map((m) => {
              const texto = etiquetaDe(m, rol)
              return (
                <NavLink key={m.ruta} to={`/${m.ruta}`} onClick={() => { porClic(); if (abierto) onCerrar() }} {...conGlobo(texto)}>
                  <Icono nombre={m.icono} /><span className="menu-texto">{texto}</span>
                </NavLink>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="pie-lateral">
        <div className="proyecto-lateral" {...(colapsado ? { onMouseEnter: (e) => mostrarGlobo(e, aviso ? `${textoProyecto}. ${aviso}` : textoProyecto), onMouseLeave: ocultarGlobo } : {})}>
          <span className={`proyecto-icono${aviso ? ' con-aviso' : ''}`} aria-hidden="true">
            {aviso ? <TriangleAlert size={18} /> : <Folder size={18} />}
          </span>
          <small className="menu-texto">Proyecto activo</small>
          <b className="proyecto-actual menu-texto" title={proyecto?.nombre}>{textoProyecto}</b>
          {aviso && <p className="aviso-fin menu-texto" role="status"><TriangleAlert size={15} aria-hidden="true" />{aviso}</p>}
        </div>
        <div className="usuario-lateral">
          <span className="av" style={usuario.foto ? { backgroundImage: `url(${usuario.foto})` } : undefined}>
            {usuario.foto ? '' : iniciales(usuario)}
          </span>
          <div className="menu-texto">
            <b>{usuario.nombre_completo}</b>
            <small>{proyecto ? `${ROLES[rol]} del proyecto` : 'Sin proyectos'}</small>
          </div>
          <button type="button" className="salir-lateral" onClick={salir} aria-label="Cerrar sesión"
            {...(colapsado ? conGlobo('Cerrar sesión') : { title: 'Cerrar sesión' })}>
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
        <small className="version-app menu-texto">T&apos;MO v{import.meta.env.VITE_VERSION}</small>
      </div>

      {globo && <span className="menu-globo" aria-hidden="true" style={{ left: globo.x, top: globo.y }}>{globo.texto}</span>}
    </aside>
  )
}
