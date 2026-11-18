// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarCheck, CalendarPlus, ChevronLeft, ChevronRight, CircleHelp, Send } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useFunciones, useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { ACTIVIDADES_DEL_PROYECTO, PROYECTO_CALENDARIO, REUNION_DECISION, REUNIONES_DEL_PROYECTO } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'
import Encabezado from '../../componentes/Encabezado'

// Utilidades
import { aIso, deIso, hora, hoyIso } from '../../utilidades/formato'

// Archivos del módulo
import DetalleDia from './DetalleDia'
import FormReunion from './FormReunion'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
// Nombre del mes con mayúscula inicial
const nombreMes = (fecha) => { const t = fecha.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1) }

// Calendario mensual de actividades y reuniones
export default function CalendarioPage() {
  const { usuario } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const esLider = rol === 'lider'
  const [mes, setMes] = useState(() => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), 1) })
  const [filtro, setFiltro] = useState(null) // id del área de trabajo; null muestra todo
  const [dia, setDia] = useState(null)
  const [nueva, setNueva] = useState(null) // fecha inicial del formulario de reunión
  const [editando, setEditando] = useState(null) // reunión que se está editando
  const [parametros, setParametros] = useSearchParams()

  const areas = useFunciones(proyecto?.id)
  const miembros = useMiembros(proyecto?.id)

  // La cuadrícula empieza en lunes e incluye los días visibles del mes anterior y el siguiente
  const celdas = useMemo(() => {
    const desfase = (mes.getDay() + 6) % 7
    const diasMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate()
    const total = Math.ceil((desfase + diasMes) / 7) * 7
    return Array.from({ length: total }, (_, i) => new Date(mes.getFullYear(), mes.getMonth(), 1 - desfase + i))
  }, [mes])
  const desde = aIso(celdas[0])
  const hasta = aIso(celdas.at(-1))

  const { data: eventos = [], error } = useQuery({
    queryKey: ['calendario', proyecto?.id, desde, hasta],
    queryFn: () => api(PROYECTO_CALENDARIO(proyecto.id, desde, hasta)),
    enabled: !!proyecto,
  })
  const { data: reuniones = [] } = useQuery({
    queryKey: ['reuniones', proyecto?.id],
    queryFn: () => api(REUNIONES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })
  const { data: actividades = [] } = useQuery({
    queryKey: ['actividades', proyecto?.id],
    queryFn: () => api(ACTIVIDADES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })
  const reunionPorId = useMemo(() => Object.fromEntries(reuniones.map((r) => [r.id, r])), [reuniones])
  const funcionDe = useMemo(() => Object.fromEntries(actividades.map((a) => [a.id, a.funcion])), [actividades])

  // Desde una notificación se llega con ?reunion=<id>: abre el detalle del día de esa reunión
  useEffect(() => {
    const id = Number(parametros.get('reunion'))
    const reunion = id && reunionPorId[id]
    if (reunion) {
      const f = deIso(reunion.fecha)
      setMes(new Date(f.getFullYear(), f.getMonth(), 1))
      setDia(reunion.fecha)
      setParametros({}, { replace: true })
    }
  }, [parametros, reunionPorId, setParametros])

  // Por área de trabajo: sus actividades y las reuniones donde participa alguien de esa área; sin áreas no hay filtros
  const personasDelArea = new Set(miembros.lista.filter((m) => m.funcionId === filtro).map((m) => m.id))
  const visibles = eventos.filter((e) => !filtro || (e.tipo === 'actividad'
    ? funcionDe[e.id] === filtro
    : reunionPorId[e.id]?.participantes?.some((u) => personasDelArea.has(u))))
  const porDia = useMemo(() => {
    const mapa = {}
    for (const e of visibles) (mapa[e.fecha] ??= []).push(e)
    return mapa
  }, [visibles])

  if (!proyecto) {
    return <><Encabezado titulo="Calendario" /><div className="card vacio">Aún no participas en ningún proyecto.</div></>
  }

  const hoy = hoyIso()
  const cambiarMes = (paso) => setMes(paso ? new Date(mes.getFullYear(), mes.getMonth() + paso, 1)
    : new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const textoBoton = esLider ? 'Agendar reunión' : 'Proponer reunión'

  return (
    <>
      <Encabezado titulo="Calendario" sub="Fechas límite y reuniones · haz clic en un día para ver el detalle">
        <button className="btn" onClick={() => setNueva(hoy)}><CalendarPlus size={16} /> {textoBoton}</button>
      </Encabezado>

      <div className="op-pagina op-pagina-cal">
      {esLider
        ? <PorAprobar reuniones={reuniones.filter((r) => r.estado === 'propuesta')} nombre={miembros.nombre} proyectoId={proyecto.id} />
        : <MisPropuestas reuniones={reuniones.filter((r) => r.creado_por === usuario.id && r.estado !== 'aprobada')} />}

      <section className="card op-cal">
      <div className="chips">
        <button className="chip" onClick={() => cambiarMes(-1)} aria-label="Mes anterior"><ChevronLeft size={16} /></button>
        <b className="mes">{nombreMes(mes)}</b>
        <button className="chip" onClick={() => cambiarMes(1)} aria-label="Mes siguiente"><ChevronRight size={16} /></button>
        <button className="chip" onClick={() => cambiarMes(0)}>Hoy</button>
        <span className="flex1" />
        {areas.length > 0 && <button className="chip" aria-pressed={!filtro} onClick={() => setFiltro(null)}>Todo</button>}
        {areas.map((f) => (
          <button key={f.id} className="chip" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.nombre}</button>
        ))}
      </div>

      {error && <p className="error" role="alert">{error.message}</p>}

      <div className="cal llena" aria-label="Calendario del mes">
        {DIAS.map((d) => <div key={d} className="h" aria-hidden="true">{d}</div>)}
        {celdas.map((fecha) => {
          const iso = aIso(fecha)
          const del = porDia[iso] ?? []
          const clases = ['dia', fecha.getMonth() !== mes.getMonth() && 'off', iso === hoy && 'today'].filter(Boolean).join(' ')
          return (
            <button key={iso} className={clases} onClick={() => setDia(iso)}
              aria-label={`${fecha.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}, ${del.length} eventos`}>
              <b>{fecha.getDate()}</b>
              {del.slice(0, 3).map((e) => <Evento key={`${e.tipo}${e.id}`} evento={e} />)}
              {del.length > 3 && <span className="sub">+{del.length - 3} más</span>}
            </button>
          )
        })}
      </div>
      <p className="sub op-cal-nota"><CircleHelp size={14} aria-hidden="true" /> Borde punteado: reunión propuesta que el líder aún no aprueba.</p>
      </section>
      </div>

      {dia && (
        <DetalleDia fecha={dia} eventos={porDia[dia] ?? []} reunionPorId={reunionPorId} nombre={miembros.nombre}
          textoBoton={textoBoton} usuarioId={usuario.id} esLider={esLider}
          onCerrar={() => setDia(null)}
          onReunion={() => { setNueva(dia < hoy ? hoy : dia); setDia(null) }}
          onEditar={(reunion) => { setEditando(reunion); setDia(null) }} />
      )}
      {nueva && (
        <FormReunion fechaInicial={nueva} proyectoId={proyecto.id} miembros={miembros.lista} esLider={esLider}
          onCerrar={() => setNueva(null)}
          onGuardada={(fecha) => { const f = deIso(fecha); setMes(new Date(f.getFullYear(), f.getMonth(), 1)) }} />
      )}
      {editando && (
        <FormReunion fechaInicial={editando.fecha} proyectoId={proyecto.id} miembros={miembros.lista} esLider={esLider}
          reunion={editando} onCerrar={() => setEditando(null)}
          onGuardada={(fecha) => { const f = deIso(fecha); setMes(new Date(f.getFullYear(), f.getMonth(), 1)) }} />
      )}
    </>
  )
}

// Evento dentro de un día del calendario
function Evento({ evento: e }) {
  const propuesta = e.tipo === 'reunion' && e.estado === 'propuesta'
  return (
    <span className="ev" title={propuesta ? 'Propuesta pendiente de aprobación' : e.titulo}
      style={{ background: `${e.color}1f`, borderLeft: `3px ${propuesta ? 'dashed' : 'solid'} ${e.color}`,
        textDecoration: e.estado === 'terminada' ? 'line-through' : undefined }}>
      {propuesta && <><CircleHelp size={12} /> </>}{e.hora && `${hora(e.hora)} `}{e.titulo}
    </span>
  )
}

// Reuniones pendientes de aprobar
function PorAprobar({ reuniones, nombre, proyectoId }) {
  const cliente = useQueryClient()
  const decidir = useMutation({
    mutationFn: ({ id, aprobar }) => api(REUNION_DECISION(id), { metodo: 'POST', datos: { aprobar } }),
    onSuccess: (_, { aprobar }) => {
      for (const clave of ['reuniones', 'calendario', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(aprobar ? 'Reunión aprobada' : 'Reunión rechazada')
    },
  })
  if (!reuniones.length) return null
  return (
    <div className="card op-aviso">
      <h2 className="op-tit"><CalendarCheck size={18} aria-hidden="true" />Reuniones propuestas por aprobar</h2>
      <div className="list op-lista">
        {reuniones.map((r) => (
          <div className="row envuelve" key={r.id}>
            <Avatar nombre={nombre(r.creado_por)} />
            <div className="flex1">
              <b>{r.titulo}</b><br />
              <span className="sub">{nombre(r.creado_por)} · {deIso(r.fecha).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })} · {hora(r.hora)} · {r.modalidad === 'virtual' ? 'Virtual' : 'Presencial'}</span>
            </div>
            <button className="btn" disabled={decidir.isPending} onClick={() => decidir.mutate({ id: r.id, aprobar: true })}>Aprobar</button>
            <button className="btn ghost" disabled={decidir.isPending} onClick={() => decidir.mutate({ id: r.id, aprobar: false })}>Rechazar</button>
          </div>
        ))}
      </div>
      {decidir.error && <p className="error" role="alert">{decidir.error.message}</p>}
    </div>
  )
}

// Reuniones propuestas por el usuario
function MisPropuestas({ reuniones }) {
  if (!reuniones.length) return null
  return (
    <div className="card op-aviso">
      <h2 className="op-tit"><Send size={16} aria-hidden="true" />Mis propuestas</h2>
      <div className="list op-lista">
        {reuniones.map((r) => (
          <div className="row envuelve" key={r.id}>
            <b className="flex1" style={{ fontWeight: 600 }}>{r.titulo}</b>
            <span className="sub">{deIso(r.fecha).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })} · {hora(r.hora)}</span>
            <span className={`tag ${r.estado === 'propuesta' ? 'warn' : 'bad'}`}>
              {r.estado === 'propuesta' ? 'Esperando aprobación' : 'Rechazada'}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
