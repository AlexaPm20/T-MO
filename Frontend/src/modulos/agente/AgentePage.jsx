// Librerías
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Cpu, Gauge, History, ShieldAlert, X } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { PETICIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import { useCerrarConEscape } from '../../componentes/Modal'
import { Peticion, PeticionPendiente, useEsLider } from './comun'
import Conversacion from './Conversacion'
import { MiDispositivo } from './Dispositivo'

const RECIENTES = 8

// Agente: un área limpia para pedirle algo y, a la izquierda, un panel que turna el historial, los dispositivos y lo
// que espera aprobación. Lo cotidiano se ejecuta solo; lo de alto riesgo espera a que un líder lo acepte.
export default function AgentePage() {
  const { usuario } = useSesion()
  const esLider = useEsLider()
  const [abierto, setAbierto] = useState(null) // 'historial' | 'dispositivos' | 'pendientes'
  const cerrar = () => setAbierto(null)

  const { data: pendientes = [] } = useQuery({
    queryKey: ['peticiones', { estado: 'pendiente' }], queryFn: () => api(PETICIONES({ estado: 'pendiente' })), enabled: esLider,
  })
  // Solo las que esperan a un líder y no son mías
  const porAprobar = pendientes.filter((p) => p.usuario !== usuario.id)

  return (
    <>
      <Encabezado titulo={esLider ? 'Agente inteligente' : 'Mi agente'}>
        {usuario.admin_agente && <Link className="btn ghost" to="/consola" title="Dashboard, banco de respuestas y registro de preguntas"><Gauge size={16} /> Consola</Link>}
        <button className="btn ghost" aria-pressed={abierto === 'historial'} onClick={() => setAbierto(abierto === 'historial' ? null : 'historial')}>
          <History size={16} /> Historial</button>
        <button className="btn ghost" aria-pressed={abierto === 'dispositivos'} onClick={() => setAbierto(abierto === 'dispositivos' ? null : 'dispositivos')}>
          <Cpu size={16} /> Mis dispositivos</button>
        {esLider && (
          <button className={`btn ${porAprobar.length ? '' : 'ghost'}`} aria-pressed={abierto === 'pendientes'}
            onClick={() => setAbierto(abierto === 'pendientes' ? null : 'pendientes')}>
            <ShieldAlert size={16} /> Por aprobar{porAprobar.length > 0 && <span className="contador-boton">{porAprobar.length}</span>}
          </button>
        )}
      </Encabezado>

      {/* El historial, los dispositivos y las peticiones por aprobar se turnan el mismo panel a la izquierda, dentro del contenido */}
      <div className={`agente-area${abierto ? ' con-historial' : ''}`}>
        {abierto === 'historial' && <PanelHistorial esLider={esLider} usuarioId={usuario.id} onCerrar={cerrar} />}
        {abierto === 'dispositivos' && <PanelDispositivos esLider={esLider} onCerrar={cerrar} />}
        {abierto === 'pendientes' && <PanelPorAprobar peticiones={porAprobar} onCerrar={cerrar} />}
        <Conversacion nombre={usuario.nombre_pila ?? usuario.nombre} />
      </div>
    </>
  )
}

// Panel izquierdo (dentro del contenido) con las peticiones más recientes y el enlace al historial completo
function PanelHistorial({ esLider, usuarioId, onCerrar }) {
  useCerrarConEscape(onCerrar)
  const { data: recientes = [], isLoading, error } = useQuery({
    queryKey: ['peticiones', { limite: RECIENTES }], queryFn: () => api(PETICIONES({ limite: RECIENTES })),
  })
  return (
    <section className="cajon" aria-label="Historial reciente">
      <div className="row entre cajon-cab">
        <div><h2 className="titulo">Historial</h2><p className="sub">Tus peticiones más recientes{esLider ? ' y las de tu equipo' : ''}</p></div>
        <button className="btn ghost" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      <div className="cajon-cuerpo">
        {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : recientes.length ? (
          <ul className="peticiones">
            {recientes.map((p) => <Peticion key={p.id} peticion={p} compacta conUsuario={p.usuario !== usuarioId} />)}
          </ul>
        ) : <p className="vacio" style={{ padding: '28px 0' }}>Aún no hay peticiones.</p>}
      </div>
      <Link className="cajon-pie" to="/agente/historial">Ver historial completo</Link>
    </section>
  )
}

// Panel izquierdo (el mismo lugar que el historial) con el M5Stack vinculado
function PanelDispositivos({ esLider, onCerrar }) {
  useCerrarConEscape(onCerrar)
  return (
    <section className="cajon" aria-label="Mis dispositivos">
      <div className="row entre cajon-cab">
        <div><h2 className="titulo">Mis dispositivos</h2><p className="sub">El M5Stack con el que le hablas a Tmo-T AI</p></div>
        <button className="btn ghost" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      <div className="cajon-cuerpo"><MiDispositivo esLider={esLider} /></div>
    </section>
  )
}

// Panel izquierdo (el mismo lugar que el historial) con las acciones de alto riesgo que esperan a un líder
function PanelPorAprobar({ peticiones, onCerrar }) {
  useCerrarConEscape(onCerrar)
  return (
    <section className="cajon" aria-label="Peticiones por aprobar">
      <div className="row entre cajon-cab">
        <div><h2 className="titulo">Por aprobar</h2><p className="sub">Acciones de alto riesgo de tu equipo; al aceptarlas se ejecutan con tus permisos</p></div>
        <button className="btn ghost" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      <div className="cajon-cuerpo">
        {peticiones.length ? (
          <ul className="peticiones">
            {peticiones.map((p) => <PeticionPendiente key={p.id} peticion={p} />)}
          </ul>
        ) : <p className="vacio" style={{ padding: '28px 0' }}>No hay peticiones esperando tu aprobación.</p>}
      </div>
    </section>
  )
}
