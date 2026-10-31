import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './auth/Login'
import { useSesion } from './auth/contexto'
import Layout from './layout/Layout'
import SoloRoles from './layout/SoloRoles'
import { MODULOS, inicioDe } from './layout/menu'
import ActividadesPage from './modulos/actividades/ActividadesPage'
import AgentePage from './modulos/agente/AgentePage'
import AnaliticaPage from './modulos/analitica/AnaliticaPage'
import CalendarioPage from './modulos/calendario/CalendarioPage'
import DashboardPage from './modulos/dashboard/DashboardPage'
import IncidentesPage from './modulos/incidentes/IncidentesPage'
import MinutasPage from './modulos/minutas/MinutasPage'
import NotificacionesPage from './modulos/notificaciones/NotificacionesPage'
import PerfilPage from './modulos/perfil/PerfilPage'
import PresupuestoPage from './modulos/presupuesto/PresupuestoPage'
import ProyectosPage from './modulos/proyectos/ProyectosPage'
import ReportesPage from './modulos/reportes/ReportesPage'
import UsuariosEquiposPage from './modulos/usuarios-equipos/UsuariosEquiposPage'

const PAGINAS = {
  dashboard: DashboardPage,
  proyectos: ProyectosPage,
  actividades: ActividadesPage,
  calendario: CalendarioPage,
  'usuarios-equipos': UsuariosEquiposPage,
  reportes: ReportesPage,
  minutas: MinutasPage,
  incidentes: IncidentesPage,
  presupuesto: PresupuestoPage,
  analitica: AnaliticaPage,
  agente: AgentePage,
  perfil: PerfilPage,
}

// Redirige a la pantalla inicial según el rol
function Inicio() {
  const { usuario } = useSesion()
  return <Navigate to={inicioDe(usuario.rol)} replace />
}

// Rutas de la aplicación
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        {MODULOS.map(({ ruta, roles }) => {
          const Pagina = PAGINAS[ruta]
          return <Route key={ruta} path={ruta} element={<SoloRoles roles={roles}><Pagina /></SoloRoles>} />
        })}
        <Route path="notificaciones" element={<NotificacionesPage />} />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  )
}
