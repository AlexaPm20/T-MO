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

// Agente en bento: el chat como mosaico principal y, a un lado, los accesos y el panel que turna el historial, los
// dispositivos y lo que espera aprobación. Lo cotidiano se ejecuta solo; lo de alto riesgo espera a que un líder lo acepte.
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
  const alternar = (panel) => setAbierto(abierto === panel ? null : panel)

  return (
    <>
      <Encabezado titulo={esLider ? 'Agente inteligente' : 'Mi agente'}>
        {usuario.admin_agente && <Link className="btn ghost" to="/consola" title="Dashboard, banco de respuestas y registro de preguntas"><Gauge size={16} /> Consola</Link>}
      </Encabezado>

      {/* El historial, los dispositivos y las peticiones por aprobar se turnan el mismo panel, bajo sus accesos */}
      <div className={`agente-bento${abierto ? ' con-cajon' : ''}`}>
        <Conversacion nombre={usuario.nombre_pila ?? usuario.nombre} />
        <div className="agente-lateral">
          <div className="agente-accesos">
            <button className="agente-acceso" aria-pressed={abierto === 'historial'} onClick={() => alternar('historial')}>
              <i className="kpi-ico"><History size={20} /></i><b>Historial</b><small>Tus peticiones más recientes</small>
            </button>
            <button className="agente-acceso" aria-pressed={abierto === 'dispositivos'} onClick={() => alternar('dispositivos')}>
              <i className="kpi-ico"><Cpu size={20} /></i><b>Mis dispositivos</b><small>El M5Stack con el que le hablas a Tmo-T AI</small>
            </button>
            {esLider && (
              <button className={`agente-acceso${porAprobar.length ? ' con-pendientes' : ''}`} aria-pressed={abierto === 'pendientes'} onClick={() => alternar('pendientes')}>
                <i className="kpi-ico"><ShieldAlert size={20} /></i>
                <b>Por aprobar{porAprobar.length > 0 && <span className="contador-boton">{porAprobar.length}</span>}</b>
                <small>Acciones de alto riesgo de tu equipo</small>
              </button>
            )}
          </div>
          {abierto === 'historial' && <PanelHistorial esLider={esLider} usuarioId={usuario.id} onCerrar={cerrar} />}
          {abierto === 'dispositivos' && <PanelDispositivos esLider={esLider} onCerrar={cerrar} />}
          {abierto === 'pendientes' && <PanelPorAprobar peticiones={porAprobar} onCerrar={cerrar} />}
        </div>
      </div>
    </>
  )
}

// Panel lateral (dentro del contenido) con las peticiones más recientes y el enlace al historial completo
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

// Panel lateral (el mismo lugar que el historial) con el M5Stack vinculado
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

// Panel lateral (el mismo lugar que el historial) con las acciones de alto riesgo que esperan a un líder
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
