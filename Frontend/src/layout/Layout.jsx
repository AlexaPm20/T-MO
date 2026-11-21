import { useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useSesion } from '../auth/contexto'
import { useLatido } from '../utilidades/latido'
import Confirmacion from '../componentes/Confirmacion'
import Toast from '../componentes/Toast'
import Cabecera from './Cabecera'
import { RanuraCabecera } from './ranuraCabecera'
import ProyectoProvider from './ProyectoProvider'
import Sidebar from './Sidebar'
import Esqueleto from '../componentes/Esqueleto'

// Estructura de la app: sidebar y contenido
export default function Layout() {
  const { usuario, cargando } = useSesion()
  // En pantallas angostas el sidebar se oculta y se abre con el botón de menú
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [ranura, setRanura] = useState(null)
  // Sección de la ruta (/actividades, /documentos…): al cambiar, el contenido entra con un desvanecido corto. Moverse
  // dentro de la misma sección no lo repite.
  const seccion = useLocation().pathname.split('/')[1]
  useLatido(Boolean(usuario))
  if (cargando) return <Esqueleto forma="pagina" />
  if (!usuario) return <Navigate to="/login" replace />
  return (
    <ProyectoProvider>
      <div className="app">
        {menuAbierto && <div className="velo" onClick={() => setMenuAbierto(false)} aria-hidden="true" />}
        <Sidebar abierto={menuAbierto} onNavegar={() => setMenuAbierto(false)} />
        <div className="contenido">
          <Cabecera menuAbierto={menuAbierto} onMenu={() => setMenuAbierto(true)} ranura={setRanura} />
          <RanuraCabecera.Provider value={ranura}>
            <main key={seccion} className="pagina-entra"><Outlet /></main>
          </RanuraCabecera.Provider>
        </div>
      </div>
      <Toast />
      <Confirmacion />
    </ProyectoProvider>
  )
}
