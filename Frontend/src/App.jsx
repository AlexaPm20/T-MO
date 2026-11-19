import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './auth/Login'
import Registro from './auth/Registro'
import Verificar from './auth/Verificar'
import AprendizajeConsola from './consola/AprendizajeConsola'
import BancoConsola from './consola/BancoConsola'
import ChatConsola from './consola/ChatConsola'
import ConsolaLayout from './consola/ConsolaLayout'
import InicioConsola from './consola/InicioConsola'
import RegistroConsola from './consola/RegistroConsola'
import Layout from './layout/Layout'
import SoloRoles from './layout/SoloRoles'
import { MODULOS, inicioDe, requiereProyecto } from './layout/menu'
import { useProyectoActivo } from './layout/proyectoActivo'
import ActividadesPage from './modulos/actividades/ActividadesPage'
import AgentePage from './modulos/agente/AgentePage'
import HistorialAgentePage from './modulos/agente/HistorialAgentePage'
import AnaliticaPage from './modulos/analitica/AnaliticaPage'
import CalendarioPage from './modulos/calendario/CalendarioPage'
import DashboardPage from './modulos/dashboard/DashboardPage'
import IncidentesPage from './modulos/incidentes/IncidentesPage'
import InvitacionesPage from './modulos/invitaciones/InvitacionesPage'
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

// Pantalla inicial según mi rol en el proyecto activo; sin proyectos, a Proyectos para crear uno o aceptar invitaciones
function Inicio() {
  const { proyectos, rol, cargando } = useProyectoActivo()
  if (cargando) return null
  return <Navigate to={proyectos.length ? inicioDe(rol) : '/proyectos'} replace />
}

// Rutas de la aplicación
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/registro" element={<Registro />} />
      <Route path="/verificar" element={<Verificar />} />
      {/* Consola de Tmo-T AI: solo para quien administra el agente */}
      <Route path="/consola" element={<ConsolaLayout />}>
        <Route index element={<InicioConsola />} />
        <Route path="chat" element={<ChatConsola />} />
        <Route path="banco" element={<BancoConsola />} />
        <Route path="registro" element={<RegistroConsola />} />
        <Route path="aprendizaje" element={<AprendizajeConsola />} />
      </Route>
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        {MODULOS.map((modulo) => {
          const Pagina = PAGINAS[modulo.ruta]
          return (
            <Route key={modulo.ruta} path={modulo.ruta}
              element={<SoloRoles roles={modulo.roles} requiereProyecto={requiereProyecto(modulo)}><Pagina /></SoloRoles>} />
          )
        })}
        <Route path="agente/historial" element={<HistorialAgentePage />} />
        <Route path="notificaciones" element={<NotificacionesPage />} />
        <Route path="invitaciones" element={<InvitacionesPage />} />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  )
}
