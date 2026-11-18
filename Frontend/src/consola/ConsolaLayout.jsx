// Librerías
import { useState } from 'react'
import { Link, Navigate, NavLink, Outlet } from 'react-router-dom'
import { ArrowLeft, BookOpenText, ChartColumn, ListChecks, LockKeyhole, Menu, MessagesSquare } from 'lucide-react'

// Sesión
import { useSesion } from '../auth/contexto'

// Componentes
import Confirmacion from '../componentes/Confirmacion'
import Toast from '../componentes/Toast'
import { RanuraCabecera } from '../layout/ranuraCabecera'

// Recursos
import isotipo from '../assets/logos/tmo-isotipo-oscuro.svg'

const SECCIONES = [
  { ruta: '', etiqueta: 'Inicio', icono: ChartColumn },
  { ruta: 'chat', etiqueta: 'Chat', icono: MessagesSquare },
  { ruta: 'banco', etiqueta: 'Banco de respuestas', icono: BookOpenText },
  { ruta: 'registro', etiqueta: 'Registro de preguntas', icono: ListChecks },
]

// Consola de Tmo-T AI (/consola): menú propio y contenido; solo para quien administra el agente
export default function ConsolaLayout() {
  const { usuario, cargando, salir } = useSesion()
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [ranura, setRanura] = useState(null)
  if (cargando) return <div className="cargando">Cargando…</div>
  if (!usuario) return <Navigate to="/login" replace />

  return (
    <div className="app consola">
      {menuAbierto && <div className="velo" onClick={() => setMenuAbierto(false)} aria-hidden="true" />}
      <aside className={menuAbierto ? 'abierto' : ''}>
        <div className="brand">
          <div className="marca"><img src={isotipo} alt="T'MO" />Consola de Tmo-T AI</div>
        </div>
        <nav aria-label="Menú de la consola">
          {SECCIONES.map(({ ruta, etiqueta, icono: Icono }) => (
            <NavLink key={ruta} to={`/consola${ruta ? `/${ruta}` : ''}`} end={!ruta} onClick={() => setMenuAbierto(false)}>
              <Icono aria-hidden="true" />{etiqueta}
            </NavLink>
          ))}
        </nav>
        <div className="pie-lateral">
          <Link className="btn ghost consola-volver" to="/"><ArrowLeft size={16} /> Volver a T&apos;MO</Link>
          <div className="who">
            <b>{usuario.nombre_completo}</b>
            <small>Administra el agente</small>
            <button className="btn ghost" onClick={salir}>Cerrar sesión</button>
          </div>
          <small className="version-app">T&apos;MO v{import.meta.env.VITE_VERSION}</small>
        </div>
      </aside>
      <div className="contenido">
        <header className="cabecera">
          <button className="btn ghost menu-movil" aria-label="Abrir menú" aria-expanded={menuAbierto} onClick={() => setMenuAbierto(true)}>
            <Menu size={20} />
          </button>
          <b className="titulo-movil">Consola de Tmo-T AI</b>
          <div className="ranura-cab" ref={setRanura} />
        </header>
        <RanuraCabecera.Provider value={ranura}>
          <main>
            {usuario.admin_agente ? <Outlet /> : (
              <div className="card vacio consola-sin-acceso">
                <i className="kpi-ico"><LockKeyhole size={20} aria-hidden="true" /></i>
                <h2>Sin acceso a la consola</h2>
                <p className="sub">La consola del agente es solo para quien lo administra. Pídele acceso a quien administra T&apos;MO.</p>
                <Link className="btn" to="/" style={{ marginTop: 12 }}>Volver a T&apos;MO</Link>
              </div>
            )}
          </main>
        </RanuraCabecera.Provider>
      </div>
      <Toast />
      <Confirmacion />
    </div>
  )
}
