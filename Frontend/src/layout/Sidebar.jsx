// Librerías
import { Folder, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'

// Sesión y proyecto activo
import { useSesion } from '../auth/contexto'
import { useProyectoActivo } from './proyectoActivo'

// Logos
import isotipo from '../assets/logos/tmo-isotipo-oscuro.svg'

// Archivos del layout
import Icono from './Icono'
import { agruparMenu, etiquetaDe, menuLateral, requiereProyecto } from './menu'
import { esMovil, useEsMovil } from './menuColapsado'
import { usePastillaMenu } from './pastillaMenu'
import { usePresencia } from '../utilidades/presencia'
import { precargarRuta } from '../rutas/paginas'

const ROLES = { lider: 'Líder', miembro: 'Miembro' }
// Iniciales del nombre
const iniciales = (u) => `${u.nombre_pila[0] ?? ''}${u.pri_ape[0] ?? ''}`

// Menú lateral: módulos por sección y, abajo, el proyecto activo (informativo; se elige en el módulo Proyectos) y la cuenta.
// Escritorio: tarjeta oscura flotante que se colapsa a solo íconos con un clic en el logo o el nombre (con globos de ayuda
// al pasar el mouse o con el foco). Teléfono: cajón que entra desde la izquierda; se cierra con la X, con Escape, con clic fuera y al navegar.
export default function Sidebar({ abierto, onCerrar, colapsado, animando, onColapsar }) {
  const { usuario } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const grupos = agruparMenu(menuLateral(rol).filter((m) => proyecto || !requiereProyecto(m)))
  const firmaMenu = grupos.map((g) => g.modulos.map((m) => m.ruta).join(',')).join('|')

  const nav = useRef(null)
  // Al terminar de colapsar o expandir se vuelve a medir (sin animarla); mientras cambia el ancho la sigue el ResizeObserver
  const { pastilla, porClic } = usePastillaMenu(nav, `${colapsado}|${animando}|${firmaMenu}`)

  // Globo con el nombre de la opción (solo en escritorio con el menú colapsado). Entra con un desvanecido; al pasar de una
  // opción a otra se desliza hasta la nueva (la salida espera un instante por si el mouse ya llegó a la siguiente) y al
  // dejar el menú se desvanece.
  const [globo, setGlobo] = useState(null)
  const esperaGlobo = useRef(null)
  useEffect(() => () => clearTimeout(esperaGlobo.current), [])
  const mostrarGlobo = (e, texto) => {
    if (!colapsado || animando || esMovil()) return
    clearTimeout(esperaGlobo.current)
    const caja = e.currentTarget.getBoundingClientRect()
    const menu = e.currentTarget.closest('aside').getBoundingClientRect()
    setGlobo({ texto, x: menu.right + 10, y: caja.top + caja.height / 2 })
  }
  const ocultarGlobo = () => {
    clearTimeout(esperaGlobo.current)
    esperaGlobo.current = setTimeout(() => setGlobo(null), 60)
  }
  const conGlobo = (texto, ruta) => ({
    onMouseEnter: (e) => { if (ruta) precargarRuta(ruta); mostrarGlobo(e, texto) }, onMouseLeave: ocultarGlobo,
    onFocus: (e) => { if (ruta) precargarRuta(ruta); mostrarGlobo(e, texto) }, onBlur: ocultarGlobo,
  })
  // Lo último que mostró el globo, para dibujarlo mientras sale
  const { montado: globoMontado, saliendo: globoSaliendo } = usePresencia(Boolean(globo))
  const [ultimoGlobo, setUltimoGlobo] = useState(globo)
  if (globo && globo !== ultimoGlobo) setUltimoGlobo(globo)
  // Al colapsar o expandir el globo se va (se vuelve a ubicar al pasar el mouse cuando termina)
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
          style={{ height: pastilla.alto, transform: `translateY(${pastilla.y}px)` }} />}
        {grupos.map((g) => (
          <div key={g.seccion} className="grupo-menu">
            <span className="rotulo-menu">{g.seccion}</span>
            {g.modulos.map((m) => {
              const texto = etiquetaDe(m, rol)
              return (
                <NavLink key={m.ruta} to={`/${m.ruta}`} onClick={() => { porClic(); if (abierto) onCerrar() }} {...conGlobo(texto, m.ruta)}>
                  <Icono nombre={m.icono} /><span className="menu-texto">{texto}</span>
                </NavLink>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="pie-lateral">
        <div className="proyecto-lateral" {...(colapsado ? { onMouseEnter: (e) => mostrarGlobo(e, textoProyecto), onMouseLeave: ocultarGlobo } : {})}>
          <span className="proyecto-icono" aria-hidden="true"><Folder size={18} /></span>
          <small className="menu-texto">Proyecto activo</small>
          <b className="proyecto-actual menu-texto" title={proyecto?.nombre}>{textoProyecto}</b>
        </div>
        <div className="usuario-lateral">
          <span className="av" style={usuario.foto ? { backgroundImage: `url(${usuario.foto})` } : undefined}>
            {usuario.foto ? '' : iniciales(usuario)}
          </span>
          <div className="menu-texto">
            <b>{usuario.nombre_completo}</b>
            <small>{proyecto ? `${ROLES[rol]} del proyecto` : 'Sin proyectos'}</small>
          </div>
        </div>
        <small className="version-app menu-texto">T&apos;MO v{import.meta.env.VITE_VERSION}</small>
      </div>

      {globoMontado && ultimoGlobo && (
        <span className={`menu-globo${globoSaliendo ? ' saliendo' : ''}`} aria-hidden="true"
          style={{ transform: `translate(${ultimoGlobo.x}px, ${ultimoGlobo.y}px) translateY(-50%)` }}>{ultimoGlobo.texto}</span>
      )}
    </aside>
  )
}
