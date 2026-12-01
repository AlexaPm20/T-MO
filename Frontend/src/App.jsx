import { lazy, Suspense } from 'react'
import { useSesion } from './auth/contexto'
import { Navigate, Route, Routes } from 'react-router-dom'
import Login from './auth/Login'
import Recuperar from './auth/Recuperar'
import Registro from './auth/Registro'
import Restablecer from './auth/Restablecer'
import Verificar from './auth/Verificar'
import Esqueleto from './componentes/Esqueleto'
import EstadoContenido from './componentes/EstadoContenido'
import Layout from './layout/Layout'
import SoloRoles from './layout/SoloRoles'
import { MODULOS, inicioDe, requiereProyecto } from './layout/menu'
import { useProyectoActivo } from './layout/proyectoActivo'
import { cargadores } from './rutas/paginas'

const ConsolaLayout = lazy(cargadores.consolaLayout)
const InicioConsola = lazy(cargadores.consolaInicio)
const ChatConsola = lazy(cargadores.consolaChat)
const BancoConsola = lazy(cargadores.consolaBanco)
const RegistroConsola = lazy(cargadores.consolaRegistro)
const AprendizajeConsola = lazy(cargadores.consolaAprendizaje)
const DetalleConocimiento = lazy(cargadores.consolaConocimiento)
const HistorialAgentePage = lazy(cargadores['agente/historial'])
const NotificacionesPage = lazy(cargadores.notificaciones)
const InvitacionesPage = lazy(cargadores.invitaciones)

const PAGINAS = {
  dashboard: lazy(cargadores.dashboard),
  proyectos: lazy(cargadores.proyectos),
  actividades: lazy(cargadores.actividades),
  calendario: lazy(cargadores.calendario),
  'usuarios-equipos': lazy(cargadores['usuarios-equipos']),
  reportes: lazy(cargadores.reportes),
  minutas: lazy(cargadores.minutas),
  archivos: lazy(cargadores.archivos),
  incidentes: lazy(cargadores.incidentes),
  presupuesto: lazy(cargadores.presupuesto),
  agente: lazy(cargadores.agente),
  perfil: lazy(cargadores.perfil),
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
function ErrorProyectos({ error, reintentar }) {
  return <EstadoContenido error className="card" titulo="No pudimos cargar tus proyectos"
    descripcion={error?.message || 'Revisa tu conexión y vuelve a intentarlo.'}>
    <button type="button" className="btn" onClick={() => reintentar?.()}>Reintentar</button>
  </EstadoContenido>
}

function EsperaProyectos({ ruta, children }) {
  const { proyectos = [], cargando, error, reintentar } = useProyectoActivo()
  if (error && !proyectos.length) return <ErrorProyectos error={error} reintentar={reintentar} />
  if (!cargando) return children
  const { forma = 'tabla', className = 'card' } = ESQUELETOS[ruta] ?? {}
  return <Esqueleto forma={forma} className={className} />
}

// Pantalla inicial según mi rol en el proyecto activo; sin proyectos, a Proyectos para crear uno o aceptar invitaciones
function Inicio() {
  const { proyectos, rol, cargando, error, reintentar } = useProyectoActivo()
  if (cargando) return <Esqueleto forma="tabla" className="card" />
  if (error && !proyectos.length) return <ErrorProyectos error={error} reintentar={reintentar} />
  return <Navigate to={proyectos.length ? inicioDe(rol) : '/proyectos'} replace />
}

function PestanaBloqueada() {
  return <div className="pantalla-bloqueada">
    <div className="card bloqueo-pestana">
      <h1>Esta sesión está abierta en otra pestaña</h1>
      <p>Para seguir trabajando, usa la pestaña más reciente. Si ya la cerraste, recarga esta página para recuperar la sesión.</p>
    </div>
  </div>
}

// Rutas de la aplicación
export default function App() {
  const { pestanaBloqueada } = useSesion()
  if (pestanaBloqueada) return <PestanaBloqueada />
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/recuperar" element={<Recuperar />} />
      <Route path="/restablecer" element={<Restablecer />} />
      <Route path="/registro" element={<Registro />} />
      <Route path="/verificar" element={<Verificar />} />
      {/* Consola de Tmo-T AI: solo para quien administra el agente */}
      <Route path="/consola" element={
        <Suspense fallback={<Esqueleto forma="pagina" />}><ConsolaLayout /></Suspense>
      }>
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
