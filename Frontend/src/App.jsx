import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './auth/Login'
import Recuperar from './auth/Recuperar'
import Registro from './auth/Registro'
import Restablecer from './auth/Restablecer'
import Verificar from './auth/Verificar'
import Esqueleto from './componentes/Esqueleto'
import AprendizajeConsola from './consola/AprendizajeConsola'
import BancoConsola from './consola/BancoConsola'
import ChatConsola from './consola/ChatConsola'
import ConsolaLayout from './consola/ConsolaLayout'
import DetalleConocimiento from './consola/conocimiento/DetalleConocimiento'
import InicioConsola from './consola/InicioConsola'
import RegistroConsola from './consola/RegistroConsola'
import Layout from './layout/Layout'
import SoloRoles from './layout/SoloRoles'
import { MODULOS, inicioDe, requiereProyecto } from './layout/menu'
import { useProyectoActivo } from './layout/proyectoActivo'
import ActividadesPage from './modulos/actividades/ActividadesPage'
import AgentePage from './modulos/agente/AgentePage'
import ArchivosPage from './modulos/archivos/ArchivosPage'
import HistorialAgentePage from './modulos/agente/HistorialAgentePage'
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
  archivos: ArchivosPage,
  incidentes: IncidentesPage,
  presupuesto: PresupuestoPage,
  agente: AgentePage,
  perfil: PerfilPage,
}

// Mientras llegan mis proyectos (de ellos sale el rol), cada pantalla muestra el boceto de su contenido
const ESQUELETOS = {
  dashboard: { forma: 'dashboard' },
  proyectos: { forma: 'tarjetas' },
  actividades: { forma: 'tablero' },
  calendario: { forma: 'calendario', className: 'card llena' },
  reportes: { forma: 'tarjetas' },
  minutas: { forma: 'tarjetas' },
  agente: { forma: 'conversacion', className: 'card llena' },
  perfil: { forma: 'detalle', className: 'card' },
}
function EsperaProyectos({ ruta, children }) {
  const { cargando } = useProyectoActivo()
  if (!cargando) return children
  const { forma = 'tabla', className = 'card' } = ESQUELETOS[ruta] ?? {}
  return <Esqueleto forma={forma} className={className} />
}

// Pantalla inicial según mi rol en el proyecto activo; sin proyectos, a Proyectos para crear uno o aceptar invitaciones
function Inicio() {
  const { proyectos, rol, cargando } = useProyectoActivo()
  if (cargando) return <Esqueleto forma="tabla" className="card" />
  return <Navigate to={proyectos.length ? inicioDe(rol) : '/proyectos'} replace />
}

// Rutas de la aplicación
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/recuperar" element={<Recuperar />} />
      <Route path="/restablecer" element={<Restablecer />} />
      <Route path="/registro" element={<Registro />} />
      <Route path="/verificar" element={<Verificar />} />
      {/* Consola de Tmo-T AI: solo para quien administra el agente */}
      <Route path="/consola" element={<ConsolaLayout />}>
        <Route index element={<InicioConsola />} />
        <Route path="chat" element={<ChatConsola />} />
        <Route path="banco" element={<BancoConsola />} />
        <Route path="registro" element={<RegistroConsola />} />
        <Route path="aprendizaje" element={<AprendizajeConsola />} />
        <Route path="conocimiento" element={<DetalleConocimiento />} />
        <Route path="conocimiento/:id" element={<DetalleConocimiento />} />
      </Route>
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        {MODULOS.map((modulo) => {
          const Pagina = PAGINAS[modulo.ruta]
          return (
            <Route key={modulo.ruta} path={modulo.ruta}
              element={<EsperaProyectos ruta={modulo.ruta}><SoloRoles roles={modulo.roles} requiereProyecto={requiereProyecto(modulo)}><Pagina /></SoloRoles></EsperaProyectos>} />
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
