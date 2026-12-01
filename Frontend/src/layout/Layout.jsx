import { Suspense, useCallback, useEffect, useRef, useState, ViewTransition } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useSesion } from '../auth/contexto'
import { useLatido } from '../utilidades/latido'
import Confirmacion from '../componentes/Confirmacion'
import Toast from '../componentes/Toast'
import AvisoConexion from '../componentes/AvisoConexion'
import Cabecera from './Cabecera'
import { RanuraCabecera } from './ranuraCabecera'
import ProyectoProvider from './ProyectoProvider'
import Precalentador from './Precalentador'
import Sidebar from './Sidebar'
import Esqueleto from '../componentes/Esqueleto'
import EstadoContenido from '../componentes/EstadoContenido'
import { CONSULTA_MOVIL, useMenuColapsado } from './menuColapsado'
import { CLASES_PAGINA, claseEntradaPagina } from './transicionPagina'

// Estructura de la app: sidebar y contenido
const ESQUELETOS_RUTA = {
  dashboard: { forma: 'dashboard' },
  proyectos: { forma: 'tarjetas' },
  actividades: { forma: 'tablero' },
  calendario: { forma: 'calendario', className: 'card llena' },
  'usuarios-equipos': { forma: 'tabla' },
  reportes: { forma: 'tarjetas' },
  minutas: { forma: 'tarjetas' },
  archivos: { forma: 'tabla' },
  incidentes: { forma: 'tabla' },
  presupuesto: { forma: 'dashboard' },
  agente: { forma: 'conversacion', className: 'card llena' },
  perfil: { forma: 'detalle', className: 'card' },
  notificaciones: { forma: 'lista' },
  invitaciones: { forma: 'tarjetas' },
}

export default function Layout() {
  const { usuario, cargando, error, reintentar } = useSesion()
  // En pantallas angostas el sidebar se oculta y se abre con el botón de menú
  const [menuAbierto, setMenuAbierto] = useState(false)
  // En escritorio el menú se puede colapsar a solo íconos (se recuerda la elección)
  const [colapsado, alternarColapsado, animandoMenu, pieColapsado] = useMenuColapsado()
  const botonMenu = useRef(null)
  const [ranura, setRanura] = useState(null)
  // Sección de la ruta (/actividades, /documentos…): al cambiar, la página anterior se desvanece rápido mientras entra la
  // nueva (transicionPagina.js). Moverse dentro de la misma sección no lo repite.
  const { pathname, search } = useLocation()
  const seccion = pathname.split('/')[1]
  useLatido(Boolean(usuario))

  // Última página de la app: «Volver a T'MO» de la consola regresa aquí
  useEffect(() => {
    try { sessionStorage.setItem('tmo-antes-de-consola', pathname + search) } catch { /* sin almacenamiento */ }
  }, [pathname, search])

  // Al cerrar el cajón el foco vuelve al botón de menú
  const cerrarMenu = useCallback(() => {
    setMenuAbierto((abierto) => {
      if (abierto) requestAnimationFrame(() => botonMenu.current?.focus())
      return false
    })
  }, [])

  // El cajón se cierra al navegar (por el menú o por cualquier otro enlace) y si la ventana pasa a escritorio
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
  if (!usuario && error) return <EstadoContenido error className="card" titulo="No pudimos abrir tu sesión"
    descripcion="Revisa tu conexión y vuelve a intentarlo. Tus datos guardados siguen en este equipo.">
    <button type="button" className="btn" onClick={() => reintentar?.()}>Reintentar</button>
  </EstadoContenido>
  if (!usuario) return <Navigate to="/login" replace />
  return (
    <ProyectoProvider>
      <Precalentador />
      <div className={`app${colapsado ? ' menu-colapsado' : ''}${animandoMenu ? ' menu-anima' : ''}${pieColapsado ? ' pie-colapsado' : ''}`}>
        {/* Velo del cajón: siempre montado (transparente y sin clics cerrado), así se desvanece al cerrar y nunca sale del DOM a
            media transición de página (el navegador la cancelaría) */}
        <div className={`velo${menuAbierto ? ' visible' : ''}`} onClick={cerrarMenu} aria-hidden="true" />
        <Sidebar abierto={menuAbierto} onCerrar={cerrarMenu} colapsado={colapsado} animando={animandoMenu}
          onColapsar={alternarColapsado} />
        {/* Con el cajón abierto (teléfono) el resto de la pantalla queda inerte: ni foco ni clics llegan detrás */}
        <div className="contenido" inert={menuAbierto || undefined}>
          <Cabecera menuAbierto={menuAbierto} onMenu={() => setMenuAbierto(true)} ranura={setRanura} botonMenu={botonMenu} />
          <RanuraCabecera.Provider value={ranura}>
            <ViewTransition key={seccion} {...CLASES_PAGINA}>
              <main className={claseEntradaPagina}>
                <Suspense fallback={<Esqueleto {...(ESQUELETOS_RUTA[seccion] ?? { forma: 'detalle' })}
                  etiqueta="Cargando página" />}>
                  <Outlet />
                </Suspense>
              </main>
            </ViewTransition>
          </RanuraCabecera.Provider>
        </div>
      </div>
      <Toast />
      <Confirmacion />
      <AvisoConexion />
    </ProyectoProvider>
  )
}
