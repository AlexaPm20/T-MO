// Librerías
import { Suspense, useCallback, useEffect, useRef, useState, ViewTransition } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ArrowLeft, BookOpenText, ChartColumn, Lightbulb, ListChecks, LockKeyhole, Menu, MessagesSquare, Mic, X } from 'lucide-react'

// Sesión
import { useSesion } from '../auth/contexto'

// Componentes
import Confirmacion from '../componentes/Confirmacion'
import Toast from '../componentes/Toast'
import AvisoConexion from '../componentes/AvisoConexion'
import Avatar from '../componentes/Avatar'
import { RanuraCabecera } from '../layout/ranuraCabecera'
import MenuPerfil from '../layout/MenuPerfil'

// Recursos
import isotipo from '../assets/logos/tmo-isotipo-oscuro.svg'
import Esqueleto from '../componentes/Esqueleto'
import EstadoContenido from '../componentes/EstadoContenido'

// Estilos propios de la consola
import './consola.css'

// Utilidades
import { CONSULTA_MOVIL } from '../layout/menuColapsado'
import { CLASES_PAGINA, claseEntradaPagina } from '../layout/transicionPagina'

const SECCIONES = [
  { ruta: '', etiqueta: 'Inicio', icono: ChartColumn },
  { ruta: 'chat', etiqueta: 'Chat', icono: MessagesSquare },
  { ruta: 'guias', etiqueta: 'Guías', icono: BookOpenText },
  { ruta: 'voz', etiqueta: 'Voz', icono: Mic },
  { ruta: 'registro', etiqueta: 'Registro de preguntas', icono: ListChecks, sub: [
    { ruta: 'banco', etiqueta: 'Respuestas fijas' },
    { ruta: 'aprendizaje', etiqueta: 'Enseñanzas' },
  ] },
  { ruta: 'conocimiento', etiqueta: 'Conocimiento', icono: Lightbulb },
]

// Consola de Tmo-T AI (/consola): menú propio y contenido; solo para quien administra el agente
export default function ConsolaLayout() {
  const { usuario, cargando } = useSesion()
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [ranura, setRanura] = useState(null)
  // Cajón del teléfono, con el mismo trato que el menú de la app (layout/Layout.jsx): el velo se desvanece al cerrar, el
  // cajón sale deslizándose, Escape lo cierra, el foco va a la primera opción y vuelve al botón de menú, y el resto queda inerte
  const botonMenu = useRef(null)
  const nav = useRef(null)
  const cerrarMenu = useCallback(() => {
    setMenuAbierto((abierto) => {
      if (abierto) requestAnimationFrame(() => botonMenu.current?.focus())
      return false
    })
  }, [])
  useEffect(() => {
    if (!menuAbierto) return undefined
    const cuadro = requestAnimationFrame(() => nav.current?.querySelector('a')?.focus())
    const alTeclear = (e) => { if (e.key === 'Escape') cerrarMenu() }
    document.addEventListener('keydown', alTeclear)
    return () => { cancelAnimationFrame(cuadro); document.removeEventListener('keydown', alTeclear) }
  }, [menuAbierto, cerrarMenu])
  // Se cierra al navegar y si la ventana pasa a escritorio
  const { pathname } = useLocation()
  const [rutaPrevia, setRutaPrevia] = useState(pathname)
  if (rutaPrevia !== pathname) {
    setRutaPrevia(pathname)
    if (menuAbierto) setMenuAbierto(false)
  }
  useEffect(() => {
    const consulta = window.matchMedia(CONSULTA_MOVIL)
    const alCambiar = () => { if (!consulta.matches) setMenuAbierto(false) }
    consulta.addEventListener('change', alCambiar)
    return () => consulta.removeEventListener('change', alCambiar)
  }, [])
  if (cargando) return <Esqueleto forma="pagina" />
  if (!usuario) return <Navigate to="/login" replace />

  // Regresa a la página de la app desde donde se entró a la consola (por ejemplo, Agente); si no hay, al inicio
  const rutaDeRegreso = (() => {
    try { return sessionStorage.getItem('tmo-antes-de-consola') || '/' } catch { return '/' }
  })()

  return (
    <div className="app consola">
      <div className={`velo${menuAbierto ? ' visible' : ''}`} onClick={cerrarMenu} aria-hidden="true" />
      <aside id="menu-consola" aria-label="Menú de la consola" className={menuAbierto ? 'abierto' : ''}>
        <div className="brand">
          <div className="marca"><img src={isotipo} alt="T'MO" />Consola de Tmo-T AI</div>
          <button type="button" className="menu-cerrar" onClick={cerrarMenu} aria-label="Cerrar menú">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <Link className="consola-volver" to={rutaDeRegreso}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span className="consola-volver-texto">
            <small>Estás en la consola</small>
            <b>Volver a T&apos;MO</b>
          </span>
        </Link>
        <nav ref={nav} aria-label="Secciones de la consola">
          <div className="grupo-menu">
            <span className="rotulo-menu">Tmo-T AI</span>
            {SECCIONES.map(({ ruta, etiqueta, icono: Icono, sub }) => (
              <div className="menu-con-sub" key={ruta || 'inicio'}>
                <NavLink to={`/consola${ruta ? `/${ruta}` : ''}`} end={!ruta} onClick={cerrarMenu}>
                  <Icono aria-hidden="true" /><span>{etiqueta}</span>
                </NavLink>
                {sub && (
                  <div className="submenu-consola">
                    {sub.map((hijo) => (
                      <NavLink key={hijo.ruta} to={`/consola/${hijo.ruta}`} onClick={cerrarMenu}>
                        <span>{hijo.etiqueta}</span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </nav>
        <div className="pie-lateral">
          <div className="usuario-lateral">
            <Avatar nombre={usuario.nombre_completo} foto={usuario.foto} />
            <div>
              <b>{usuario.nombre_completo}</b>
              <small>Administra el agente</small>
            </div>
          </div>
          <small className="version-app">T&apos;MO v{import.meta.env.VITE_VERSION}</small>
        </div>
      </aside>
      {/* Con el cajón abierto (teléfono) el resto de la pantalla queda inerte */}
      <div className="contenido" inert={menuAbierto || undefined}>
        <header className="cabecera">
          <button ref={botonMenu} type="button" className="btn ghost menu-movil" aria-label="Abrir menú" aria-expanded={menuAbierto}
            aria-controls="menu-consola" onClick={() => setMenuAbierto(true)}>
            <Menu size={20} aria-hidden="true" />
          </button>
          <b className="titulo-movil"><img src={isotipo} alt="" />Consola de Tmo-T AI</b>
          <div className="ranura-cab" ref={setRanura} />
          {/* En la consola solo va el menú de la cuenta (perfil, tema y cerrar sesión) */}
          <nav className="acciones-cabecera" aria-label="Mi cuenta"><MenuPerfil /></nav>
        </header>
        <RanuraCabecera.Provider value={ranura}>
          {/* Al cambiar de sección la página se cruza con la anterior, como en la app (layout/transicionPagina.js) */}
          <ViewTransition key={pathname.split('/')[2] ?? ''} {...CLASES_PAGINA}>
            <main className={claseEntradaPagina}>
              <Suspense fallback={<Esqueleto forma="detalle" etiqueta="Cargando consola" />}>
                {usuario.admin_agente ? <Outlet /> : (
                  <EstadoContenido icono={LockKeyhole} className="card consola-sin-acceso" titulo="Sin acceso a la consola"
                    descripcion="La consola del agente es solo para quien lo administra. Pídele acceso a quien administra T'MO.">
                    <Link className="btn" to="/">Volver a T&apos;MO</Link>
                  </EstadoContenido>
                )}
              </Suspense>
            </main>
          </ViewTransition>
        </RanuraCabecera.Provider>
      </div>
      <Toast />
      <Confirmacion />
      <AvisoConexion />
    </div>
  )
}
