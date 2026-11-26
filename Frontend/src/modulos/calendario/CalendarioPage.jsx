// Librerías
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, CircleHelp, Plus } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useEquipos, useFunciones, useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { ACTIVIDADES_DEL_PROYECTO, PROYECTO_CALENDARIO, REUNIONES_DEL_PROYECTO } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import BarraFiltros from '../../componentes/BarraFiltros'
import Encabezado from '../../componentes/Encabezado'
import EstadoContenido from '../../componentes/EstadoContenido'
import Selector from '../../componentes/Selector'
import { useAparece } from '../../componentes/cargaSuave'
import { useCruce } from '../presenciaLista'

// Utilidades
import { aIso, deIso, hora, hoyIso } from '../../utilidades/formato'

// Archivos del módulo
import DetalleDia from './DetalleDia'
import FormReunion from './FormReunion'
import Propuestas from './Propuestas'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
// Nombre del mes con mayúscula inicial
// Nombres de los meses («Enero»…) y años elegibles: cinco atrás y cinco adelante del actual, más el que se esté viendo
const MESES = Array.from({ length: 12 }, (_, i) => { const t = new Date(2026, i, 1).toLocaleDateString('es-MX', { month: 'long' }); return t[0].toUpperCase() + t.slice(1) })
const anios = (visto) => {
  const actual = new Date().getFullYear()
  const lista = new Set(Array.from({ length: 11 }, (_, i) => actual - 5 + i))
  lista.add(visto)
  return [...lista].sort((a, b) => a - b)
}

// Calendario mensual de actividades y reuniones
export default function CalendarioPage() {
  const { usuario } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const esLider = rol === 'lider'
  const [mes, setMesBase] = useState(() => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth(), 1) })
  // Al cambiar de mes la cuadrícula entra desde el lado hacia el que se avanzó
  const [direccion, setDireccion] = useState('mes-adelante')
  const setMes = (nuevo) => {
    setDireccion((actual) => (nuevo > mes ? 'mes-adelante' : nuevo < mes ? 'mes-atras' : actual))
    setMesBase(nuevo)
  }
  const cruceMes = useCruce(mes.getTime())
  const [filtro, setFiltro] = useState(null) // id del área de trabajo; null muestra todo
  const [filtroEquipo, setFiltroEquipo] = useState(null) // id del equipo; null muestra todo
  const [dia, setDia] = useState(null)
  const [nueva, setNueva] = useState(null) // fecha inicial del formulario de reunión
  const [editando, setEditando] = useState(null) // reunión que se está editando
  const [parametros, setParametros] = useSearchParams()

  const areas = useFunciones(proyecto?.id)
  const miembros = useMiembros(proyecto?.id)
  const equipos = useEquipos(proyecto?.id) // misma consulta (queryKey) que Usuarios y equipos

  // La cuadrícula empieza en lunes e incluye los días visibles del mes anterior y el siguiente
  const celdas = useMemo(() => {
    const desfase = (mes.getDay() + 6) % 7
    const diasMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate()
    const total = Math.ceil((desfase + diasMes) / 7) * 7
    return Array.from({ length: total }, (_, i) => new Date(mes.getFullYear(), mes.getMonth(), 1 - desfase + i))
  }, [mes])
  const desde = aIso(celdas[0])
  const hasta = aIso(celdas.at(-1))

  const { data: eventos = [], error, isLoading: cargandoEventos } = useQuery({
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
  const entrada = useAparece(cargandoEventos)
  const cruceFiltro = useCruce(`${filtro}-${filtroEquipo}`) // al filtrar, los eventos del mes vuelven a aparecer
  const reunionPorId = useMemo(() => Object.fromEntries(reuniones.map((r) => [r.id, r])), [reuniones])
  const funcionDe = useMemo(() => Object.fromEntries(actividades.map((a) => [a.id, a.funcion])), [actividades])
  const responsableDe = useMemo(() => Object.fromEntries(actividades.map((a) => [a.id, a.responsable])), [actividades])

  // Desde una notificación se llega con ?reunion=<id>: abre el detalle del día de esa reunión
  useEffect(() => {
    const id = Number(parametros.get('reunion'))
    const reunion = id && reunionPorId[id]
    if (reunion) {
      const f = deIso(reunion.fecha)
      setMesBase(new Date(f.getFullYear(), f.getMonth(), 1))
      setDia(reunion.fecha)
      setParametros({}, { replace: true })
    }
  }, [parametros, reunionPorId, setParametros])

  // Por área de trabajo: sus actividades y las reuniones donde participa alguien de esa área; sin áreas no hay filtros.
  // Por equipo: actividades cuyo responsable está en el equipo y reuniones donde participa alguien del equipo. Se combinan.
  const personasDelArea = new Set(miembros.lista.filter((m) => m.funcionId === filtro).map((m) => m.id))
  const equipo = equipos.find((e) => e.id === filtroEquipo)
  const personasDelEquipo = new Set(equipo?.integrantes.map((i) => i.usuario))
  const visibles = eventos.filter((e) => (!filtro || (e.tipo === 'actividad'
    ? funcionDe[e.id] === filtro
    : reunionPorId[e.id]?.participantes?.some((u) => personasDelArea.has(u))))
    && (!equipo || (e.tipo === 'actividad'
      ? personasDelEquipo.has(responsableDe[e.id])
      : reunionPorId[e.id]?.participantes?.some((u) => personasDelEquipo.has(u)))))
  const porDia = useMemo(() => {
    const mapa = {}
    for (const e of visibles) (mapa[e.fecha] ??= []).push(e)
    return mapa
  }, [visibles])

  if (!proyecto) {
    return <><Encabezado titulo="Calendario" /><EstadoContenido titulo="Aún no participas en ningún proyecto."
      descripcion="Cuando te inviten a uno, sus fechas y reuniones aparecerán aquí." /></>
  }

  const hoy = hoyIso()
  const cambiarMes = (paso) => setMes(paso ? new Date(mes.getFullYear(), mes.getMonth() + paso, 1)
    : new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const textoBoton = esLider ? 'Agendar reunión' : 'Proponer reunión'

  return (
    <>
      <Encabezado titulo="Calendario" sub="Fechas límite y reuniones. Haz clic en un día para ver el detalle.">
        <button className="btn" onClick={() => setNueva(hoy)}><Plus size={16} /> {textoBoton}</button>
        <Propuestas esLider={esLider} reuniones={reuniones} usuarioId={usuario.id} nombre={miembros.nombre} proyectoId={proyecto.id} />
      </Encabezado>

      <div className="op-pagina op-pagina-cal">
      <section className="card op-cal">
      {/* Izquierda: navegación de fecha; derecha: filtros de área y equipo */}
      <BarraFiltros className="barra-filtros-interna" etiqueta="Mes y filtros del calendario" derecha={(areas.length > 0 || equipos.length > 0) && (
        <>
          {/* Selector devuelve strings: se convierten al id numérico; «Todas» vuelve a null */}
          {areas.length > 0 && (
            <Selector className="chico cal-filtro" aria-label="Filtrar por área de trabajo" value={filtro ?? ''}
              onChange={(e) => setFiltro(Number(e.target.value) || null)}>
              <option value="">Todas las áreas</option>
              {areas.map((f) => <option key={f.id} value={f.id} data-color={f.color}>{f.nombre}</option>)}
            </Selector>
          )}
          {equipos.length > 0 && (
            <Selector className="chico cal-filtro" aria-label="Filtrar por equipo" value={filtroEquipo ?? ''}
              onChange={(e) => setFiltroEquipo(Number(e.target.value) || null)}>
              <option value="">Todos los equipos</option>
              {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </Selector>
          )}
        </>
      )}>
        <button className="chip chip-icono" onClick={() => cambiarMes(-1)} aria-label="Mes anterior"><ChevronLeft size={16} /></button>
        {/* Mes y año directos, para no avanzar de uno en uno */}
        <Selector className="chico cal-mes" aria-label="Mes" value={mes.getMonth()}
          onChange={(e) => setMes(new Date(mes.getFullYear(), Number(e.target.value), 1))}>
          {MESES.map((nombre, i) => <option key={nombre} value={i}>{nombre}</option>)}
        </Selector>
        <Selector className="chico cal-anio" aria-label="Año" value={mes.getFullYear()}
          onChange={(e) => setMes(new Date(Number(e.target.value), mes.getMonth(), 1))}>
          {anios(mes.getFullYear()).map((a) => <option key={a} value={a}>{a}</option>)}
        </Selector>
        <button className="chip chip-icono" onClick={() => cambiarMes(1)} aria-label="Mes siguiente"><ChevronRight size={16} /></button>
        <button className="chip" onClick={() => cambiarMes(0)}>Hoy</button>
      </BarraFiltros>

      {error && <EstadoContenido error compacto titulo="No se pudo cargar el calendario"
        descripcion="Revisa tu conexión y vuelve a intentarlo." />}

      <div className={`cal llena ${direccion} ${cruceMes}`} aria-label="Calendario del mes" aria-busy={cargandoEventos || undefined}>
        {DIAS.map((d) => <div key={d} className="h" aria-hidden="true">{d}</div>)}
        {celdas.map((fecha) => {
          const iso = aIso(fecha)
          const del = porDia[iso] ?? []
          const clases = ['dia', fecha.getMonth() !== mes.getMonth() && 'off', iso === hoy && 'today'].filter(Boolean).join(' ')
          return (
            <button key={iso} className={clases} onClick={() => setDia(iso)}
              aria-label={`${fecha.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}, ${del.length} eventos`}>
              <b>{fecha.getDate()}</b>
              {/* Mientras llegan los eventos del mes, renglones grises del alto de un evento (esqueleto) */}
              {cargandoEventos && <BocetoDia dia={fecha.getDate()} />}
              {del.slice(0, 3).map((e) => <Evento key={`${e.tipo}${e.id}`} evento={e} className={cruceFiltro || entrada} />)}
              {del.length > 3 && <span className={`sub ${cruceFiltro}`}>+{del.length - 3} más</span>}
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

// Esqueleto de los eventos de un día: algunos días con uno o dos renglones, siempre los mismos (no al azar)
function BocetoDia({ dia }) {
  return <>
    {dia % 4 === 1 && <i className="esq-barra esq-ev" aria-hidden="true" />}
    {dia % 9 === 3 && <i className="esq-barra esq-ev esq-ev-corto" aria-hidden="true" />}
  </>
}

// Evento dentro de un día del calendario
function Evento({ evento: e, className = '' }) {
  const propuesta = e.tipo === 'reunion' && e.estado === 'propuesta'
  return (
    <span className={`ev ${className}`} title={propuesta ? 'Propuesta pendiente de aprobación' : e.titulo}
      style={{ background: `${e.color}1f`, borderLeft: `3px ${propuesta ? 'dashed' : 'solid'} ${e.color}`,
        textDecoration: e.estado === 'terminada' ? 'line-through' : undefined }}>
      {propuesta && <><CircleHelp size={12} /> </>}{e.hora && `${hora(e.hora)} `}{e.titulo}
    </span>
  )
}

