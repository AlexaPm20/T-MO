// Librerías
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ACTIVIDAD } from '../api'

// Componentes
import { Panel } from '../../componentes/Modal'

// Utilidades
import { ESTADOS_ACTIVIDAD, ESTADOS_REUNION, MODALIDADES, PRIORIDADES, deIso, fechaLarga, hora } from '../../utilidades/formato'

// Eventos de un día
export default function DetalleDia({ fecha, eventos, reunionPorId, nombre, textoBoton, usuarioId, esLider,
  onCerrar, onReunion, onEditar }) {
  const [actividad, setActividad] = useState(null)
  const largo = deIso(fecha).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
  const titulo = largo[0].toUpperCase() + largo.slice(1)

  if (actividad) {
    return (
      <Panel titulo="Actividad" onCerrar={onCerrar}>
        <button className="btn ghost chico" style={{ marginTop: 12 }} onClick={() => setActividad(null)}><ChevronLeft size={14} /> Volver al {titulo}</button>
        <DetalleActividad id={actividad} nombre={nombre} />
      </Panel>
    )
  }

  return (
    <Panel titulo={titulo} onCerrar={onCerrar}>
      <div className="list" style={{ marginTop: 16 }}>
        {eventos.length ? eventos.map((e) => {
          const reunion = e.tipo === 'reunion' ? reunionPorId[e.id] : null
          const propuesta = e.tipo === 'reunion' && e.estado === 'propuesta'
          const cabecera = (
            <div className="row">
              <span className="dot" style={{ background: e.color }} />
              <b className="flex1" style={{ fontWeight: 600 }}>{e.hora && `${hora(e.hora)} `}{e.titulo}</b>
              {propuesta ? <span className="tag warn">Propuesta</span> : <span className="tag">{e.etiqueta}</span>}
            </div>
          )
          if (e.tipo === 'actividad') {
            return (
              <button key={`a${e.id}`} className="tpl" style={{ border: 0, padding: '12px 0', margin: 0 }}
                onClick={() => setActividad(e.id)} aria-label={`Ver actividad ${e.titulo}`}>
                {cabecera}
                <p className="sub" style={{ margin: '4px 0 0 20px' }}>Fecha límite · {ESTADOS_ACTIVIDAD[e.estado]}</p>
              </button>
            )
          }
          return (
            <div key={`r${e.id}`}>
              {cabecera}
              {reunion && (
                <>
                  <p className="sub" style={{ margin: '4px 0 0 20px' }}>
                    {MODALIDADES[reunion.modalidad]} · {ESTADOS_REUNION[reunion.estado]} · {reunion.participantes.map(nombre).join(', ')}
                    {reunion.notas && ` · ${reunion.notas}`}
                  </p>
                  {reunion.enlace && (
                    <a className="btn sec" href={reunion.enlace} target="_blank" rel="noreferrer"
                      style={{ display: 'inline-flex', margin: '8px 0 0 20px', textDecoration: 'none' }}>
                      Unirse a la videollamada
                    </a>
                  )}
                  {reunion.estado === 'aprobada' && (reunion.creado_por === usuarioId || esLider) && (
                    <button className="btn ghost chico" style={{ marginLeft: 8 }}
                      onClick={() => onEditar(reunion)}>
                      Editar
                    </button>
                  )}
                </>
              )}
            </div>
          )
        }) : <p className="sub">No hay eventos este día.</p>}
      </div>
      <button className="btn" style={{ marginTop: 20 }} onClick={onReunion}>{textoBoton}</button>
    </Panel>
  )
}

// Detalle de una actividad
function DetalleActividad({ id, nombre }) {
  const { data: a, isLoading, error } = useQuery({ queryKey: ['actividad', id], queryFn: () => api(ACTIVIDAD(id)) })
  if (isLoading) return <p className="sub" style={{ marginTop: 16 }}>Cargando…</p>
  if (error) return <p className="error">{error.message}</p>
  const fila = (etiqueta, valor) => (
    <div className="row"><span className="sub etq">{etiqueta}</span><span className="flex1">{valor}</span></div>
  )
  return (
    <>
      <h2 style={{ margin: '16px 0 8px', fontSize: 18 }}>{a.titulo}</h2>
      {a.descripcion && <p className="sub" style={{ marginBottom: 8 }}>{a.descripcion}</p>}
      <div className="list">
        {fila('Estado', <span className="tag p">{ESTADOS_ACTIVIDAD[a.estado]}</span>)}
        {fila('Prioridad', <><span className="dot" style={{ background: PRIORIDADES[a.prioridad].color }} />{PRIORIDADES[a.prioridad].etiqueta}</>)}
        {fila('Responsable', nombre(a.responsable))}
        {fila('Inicio', fechaLarga(a.fecha_inicio))}
        {fila('Fecha límite', fechaLarga(a.fecha_limite))}
        {fila('Entregables', a.entregables.length ? a.entregables.map((e) => (
          <a key={e.id} href={e.url} target="_blank" rel="noreferrer" style={{ display: 'block' }}>{e.nombre}</a>
        )) : 'Sin entregables')}
        {fila('Comentarios', a.comentarios)}
      </div>
      <Link className="btn sec" to={`/actividades?actividad=${a.id}`} style={{ display: 'inline-block', marginTop: 16, textDecoration: 'none' }}>
        Abrir en Actividades
      </Link>
    </>
  )
}
