// Librerías
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CalendarOff, CalendarPlus, ExternalLink, Pencil, Video } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ACTIVIDAD } from '../api'

// Componentes
import { Panel } from '../../componentes/Modal'

// Utilidades
import { ESTADOS_ACTIVIDAD, ESTADOS_REUNION, MODALIDADES, PRIORIDADES, deIso, fechaLarga, hora } from '../../utilidades/formato'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import { useCruce } from '../presenciaLista'

// Eventos de un día
export default function DetalleDia({ fecha, eventos, reunionPorId, nombre, textoBoton, usuarioId, esLider,
  onCerrar, onReunion, onEditar }) {
  const [actividad, setActividad] = useState(null)
  const cruceVista = useCruce(actividad) // al volver de una actividad, la lista del día entra de nuevo
  const largo = deIso(fecha).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
  const titulo = largo[0].toUpperCase() + largo.slice(1)

  if (actividad) {
    return (
      <Panel titulo="Actividad" onCerrar={onCerrar}>
        <button className="btn ghost chico op-volver aparece" onClick={() => setActividad(null)}><ArrowLeft size={16} /> Volver al {titulo}</button>
        <DetalleActividad id={actividad} nombre={nombre} />
      </Panel>
    )
  }

  return (
    <Panel titulo={titulo} onCerrar={onCerrar}>
      <div className={`op-dia-lista ${cruceVista}`}>
        {eventos.length ? eventos.map((e) => {
          const reunion = e.tipo === 'reunion' ? reunionPorId[e.id] : null
          const propuesta = e.tipo === 'reunion' && e.estado === 'propuesta'
          const cabecera = (
            <div className="row">
              <span className="dot punto-color" style={{ '--color': e.color }} />
              <b className="flex1 op-evento-titulo">{e.hora && `${hora(e.hora)} `}{e.titulo}</b>
              {propuesta ? <span className="tag warn">Propuesta</span>
                : reunion?.terminada_en ? <span className="tag ok">Terminada</span> : <span className="tag">{e.etiqueta}</span>}
            </div>
          )
          if (e.tipo === 'actividad') {
            return (
              <button key={`a${e.id}`} className="op-evento op-evento-btn"
                onClick={() => setActividad(e.id)} aria-label={`Ver actividad ${e.titulo}`}>
                {cabecera}
                <p className="sub op-evento-sub">Fecha límite: {ESTADOS_ACTIVIDAD[e.estado]}</p>
              </button>
            )
          }
          return (
            <div key={`r${e.id}`} className="op-evento">
              {cabecera}
              {reunion && (
                <>
                  <p className="sub op-evento-sub">
                    {MODALIDADES[reunion.modalidad]}, {ESTADOS_REUNION[reunion.estado]}, {reunion.participantes.map(nombre).join(', ')}
                    {reunion.notas && `, ${reunion.notas}`}
                  </p>
                  <div className="op-evento-acciones">
                    {reunion.enlace && (
                      <a className="btn sec chico" href={reunion.enlace} target="_blank" rel="noreferrer">
                        <Video size={14} aria-hidden="true" /> Unirse a la videollamada
                      </a>
                    )}
                    {reunion.estado === 'aprobada' && (reunion.creado_por === usuarioId || esLider) && (
                      <button className="btn ghost chico" onClick={() => onEditar(reunion)}>
                        <Pencil size={16} aria-hidden="true" /> Editar
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )
        }) : <EstadoContenido compacto icono={CalendarOff} titulo="No hay eventos este día." />}
      </div>
      <button className="btn op-dia-accion" onClick={onReunion}><CalendarPlus size={16} aria-hidden="true" /> {textoBoton}</button>
    </Panel>
  )
}

// Detalle de una actividad
function DetalleActividad({ id, nombre }) {
  const { data: a, isLoading, error } = useQuery({ queryKey: ['actividad', id], queryFn: () => api(ACTIVIDAD(id)) })
  const entrada = 'aparece' // se monta al llegar los datos (o desde la caché): entra con un desvanecido
  if (isLoading) return <Esqueleto forma="detalle" filas={7} etiqueta="Cargando actividad" />
  if (error) return <EstadoContenido error compacto titulo="No se pudo cargar la actividad"
    descripcion="Revisa tu conexión y vuelve a intentarlo." />
  const fila = (etiqueta, valor) => (
    <div className="row"><span className="sub etq">{etiqueta}</span><span className="flex1">{valor}</span></div>
  )
  return (
    <>
      <h2 className={`op-dia-titulo ${entrada}`}>{a.titulo}</h2>
      {a.descripcion && <p className={`sub op-dia-texto ${entrada}`}>{a.descripcion}</p>}
      <div className={`list op-filas ${entrada}`}>
        {fila('Estado', <span className="tag p">{ESTADOS_ACTIVIDAD[a.estado]}</span>)}
        {fila('Prioridad', <><span className="dot punto-color" style={{ '--color': PRIORIDADES[a.prioridad].color }} />{PRIORIDADES[a.prioridad].etiqueta}</>)}
        {fila('Responsable', nombre(a.responsable))}
        {fila('Inicio', fechaLarga(a.fecha_inicio))}
        {fila('Fecha límite', fechaLarga(a.fecha_limite))}
        {fila('Entregables', a.entregables.length ? a.entregables.map((e) => (
          <a key={e.id} className="op-dia-enlace" href={e.url} target="_blank" rel="noreferrer">{e.nombre}</a>
        )) : 'Sin entregables')}
        {fila('Comentarios', a.comentarios)}
      </div>
      <Link className="btn sec op-dia-accion" to={`/actividades?actividad=${a.id}`}>
        <ExternalLink size={16} aria-hidden="true" /> Abrir en Actividades
      </Link>
    </>
  )
}
