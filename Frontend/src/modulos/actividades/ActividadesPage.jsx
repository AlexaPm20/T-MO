// Librerías
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays, CalendarX2, CheckCircle2, ChartGantt, Columns3, List, ListTodo, MessageSquare, Paperclip, Plus, Search, Timer,
  Users } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useFunciones, useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { ACTIVIDADES_DEL_PROYECTO } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import Encabezado from '../../componentes/Encabezado'
import DetalleActividad from './DetalleActividad'
import FormActividad from './FormActividad'
import { CLASE_PRIORIDAD, vencida } from './comun'
import { VistaCronograma, VistaLista, VistaResponsables } from './Vistas'

// Utilidades
import { ESTADOS_ACTIVIDAD, fechaCorta, PRIORIDADES } from '../../utilidades/formato'

const ICONO_ESTADO = { pendiente: ListTodo, en_proceso: Timer, terminada: CheckCircle2 }

// Formas de ver las actividades; la elegida se recuerda en este navegador
const VISTAS = [['kanban', 'Tablero', Columns3], ['lista', 'Lista', List], ['responsables', 'Por responsable', Users],
  ['cronograma', 'Cronograma', ChartGantt]]
const CLAVE_VISTA = 'tmo-vista-actividades'
function leerVista() {
  try {
    const guardada = localStorage.getItem(CLAVE_VISTA)
    return VISTAS.some(([clave]) => clave === guardada) ? guardada : 'kanban'
  } catch { return 'kanban' }
}

// Tablero de actividades del proyecto activo: el líder las crea y asigna; el responsable avanza su estado
export default function ActividadesPage() {
  const { usuario } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const esLider = rol === 'lider'
  const miembros = useMiembros(proyecto?.id)
  const funciones = useFunciones(proyecto?.id)
  const [filtro, setFiltro] = useState('todas')
  const [busqueda, setBusqueda] = useState('')
  const [vista, setVista] = useState(leerVista)
  const elegirVista = (clave) => {
    setVista(clave)
    try { localStorage.setItem(CLAVE_VISTA, clave) } catch { /* sin almacenamiento: solo dura esta visita */ }
  }
  const [editando, setEditando] = useState(null) // {} = nueva · actividad = editar
  // La actividad abierta va en la URL (?actividad=id): así la abren el calendario y el dashboard
  const [params, setParams] = useSearchParams()
  const abierta = Number(params.get('actividad')) || null
  const abrir = (id) => setParams(id ? { actividad: String(id) } : {}, { replace: !id })

  const { data: actividades = [], isLoading, error } = useQuery({
    queryKey: ['actividades', proyecto?.id],
    queryFn: () => api(ACTIVIDADES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })

  const area = (id) => funciones.find((f) => f.id === id)
  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLowerCase()
    return actividades.filter((a) => {
      if (filtro === 'mias' && a.responsable !== usuario.id) return false
      if (filtro === 'vencidas' && !vencida(a)) return false
      if (PRIORIDADES[filtro] && a.prioridad !== filtro) return false
      return !texto || `${a.titulo} ${a.descripcion ?? ''} ${miembros.nombre(a.responsable)}`.toLowerCase().includes(texto)
    })
  }, [actividades, filtro, busqueda, usuario.id, miembros])

  if (!proyecto) {
    return <><Encabezado titulo="Actividades" /><div className="card vacio">Aún no participas en ningún proyecto.</div></>
  }

  const cuenta = (estado) => actividades.filter((a) => a.estado === estado).length
  const vencidas = actividades.filter(vencida).length
  const filtros = [['todas', 'Todas'], ['mias', 'Mis actividades'], ['vencidas', `Vencidas · ${vencidas}`],
    ...Object.entries(PRIORIDADES).map(([clave, p]) => [clave, p.etiqueta])]

  return (
    <>
      <Encabezado titulo="Actividades" sub={`Tablero de trabajo · ${proyecto.nombre}`}>
        {esLider && <button className="btn" onClick={() => setEditando({})}><Plus size={16} /> Nueva actividad</button>}
      </Encabezado>

      {/* Con una actividad abierta, su detalle ocupa el lugar de los indicadores, los filtros y el tablero */}
      <div className={`op-pagina${abierta ? ' con-actividad' : ''}`}>
        {abierta ? (
          <DetalleActividad id={abierta} proyectoId={proyecto.id} esLider={esLider} nombre={miembros.nombre} area={area}
            onCerrar={() => abrir(null)} onEditar={(a) => setEditando(a)} />
        ) : (<>
        <div className="bento op-kpis kpis-compactas">
          <div className="card kpi b-3"><span className="kpi-tit"><i className="kpi-ico"><ListTodo size={20} /></i>Pendientes</span><b>{cuenta('pendiente')}</b></div>
          <div className="card kpi b-3"><span className="kpi-tit"><i className="kpi-ico"><Timer size={20} /></i>En proceso</span><b>{cuenta('en_proceso')}</b></div>
          <div className="card kpi b-3"><span className="kpi-tit"><i className="kpi-ico"><CheckCircle2 size={20} /></i>Terminadas</span><b className="pill-ok">{cuenta('terminada')}<small>/{actividades.length}</small></b></div>
          <div className={`card kpi b-3${vencidas ? ' sobregiro' : ''}`}><span className="kpi-tit"><i className="kpi-ico"><CalendarX2 size={20} /></i>Vencidas</span><b>{vencidas}</b></div>
        </div>

        <div className="card chips op-barra">
          {filtros.map(([clave, etiqueta]) => (
            <button key={clave} className="chip" aria-pressed={filtro === clave} onClick={() => setFiltro(clave)}>{etiqueta}</button>
          ))}
          <span className="flex1" />
          <label className="filtro buscar"><Search size={16} aria-hidden="true" />
            <input type="search" aria-label="Buscar actividades" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar actividad o responsable…" />
          </label>
          <div className="selector-vista" role="group" aria-label="Vista">
            {VISTAS.map(([clave, etiqueta, Icono]) => (
              <button key={clave} className="chip chip-icono" aria-pressed={vista === clave} onClick={() => elegirVista(clave)}
                title={etiqueta} aria-label={etiqueta}><Icono size={16} aria-hidden="true" /></button>
            ))}
          </div>
        </div>

        {error && <p className="error" role="alert">{error.message}</p>}
        {isLoading ? <div className="card vacio">Cargando actividades…</div> : vista === 'lista' ? (
          <VistaLista actividades={visibles} nombre={miembros.nombre} area={area} onAbrir={abrir} />
        ) : vista === 'responsables' ? (
          <VistaResponsables actividades={visibles} miembros={miembros} onAbrir={abrir} />
        ) : vista === 'cronograma' ? (
          <VistaCronograma actividades={visibles} nombre={miembros.nombre} area={area} onAbrir={abrir} />
        ) : (
          <div className="tablero-actividades">
            {Object.entries(ESTADOS_ACTIVIDAD).map(([estado, etiqueta]) => {
              const columna = visibles.filter((a) => a.estado === estado)
              const Icono = ICONO_ESTADO[estado] ?? ListTodo
              return (
                <section className="card columna-actividades" key={estado} aria-label={etiqueta}>
                  <div className="row entre columna-cab">
                    <h2 className="op-tit"><Icono size={16} aria-hidden="true" />{etiqueta}</h2><span className="tag p">{columna.length}</span>
                  </div>
                  {/* Cada columna se desplaza por dentro: el tablero llena el alto de la pantalla */}
                  <div className="columna-lista">
                    {columna.map((a) => (
                      <TarjetaActividad key={a.id} actividad={a} area={area(a.funcion)} responsable={miembros.nombre(a.responsable)}
                        onAbrir={() => abrir(a.id)} />
                    ))}
                    {!columna.length && <p className="vacio columna-vacia">{actividades.length ? 'Nada aquí con este filtro' : 'Sin actividades'}</p>}
                  </div>
                </section>
              )
            })}
          </div>
        )}
        </>)}
      </div>

      {editando && (
        <FormActividad actividad={editando.id ? editando : null} proyectoId={proyecto.id} miembros={miembros.lista} funciones={funciones}
          onCerrar={() => setEditando(null)} onGuardada={(a) => { setEditando(null); abrir(a.id) }} />
      )}
    </>
  )
}

// Tarjeta de una actividad en su columna
function TarjetaActividad({ actividad: a, area, responsable, onAbrir }) {
  const atrasada = vencida(a)
  return (
    <button className="tarjeta-actividad" onClick={onAbrir} aria-label={`Abrir actividad ${a.titulo}`}>
      <div className="row entre">
        <span className={`tag ${CLASE_PRIORIDAD[a.prioridad]}`}>{PRIORIDADES[a.prioridad].etiqueta}</span>
        {area && <span className="area-etiqueta tarjeta-area"><i style={{ background: area.color }} />{area.nombre}</span>}
      </div>
      <strong>{a.titulo}</strong>
      {a.descripcion && <p className="sub recorta-2">{a.descripcion}</p>}
      <div className="row entre tarjeta-pie">
        <span className="row tarjeta-responsable"><Avatar nombre={responsable} />{responsable}</span>
        <span className={`row tarjeta-meta${atrasada ? ' pill-bad' : ''}`} title={atrasada ? 'Vencida' : 'Fecha límite'}>
          <CalendarDays size={14} aria-hidden="true" />{fechaCorta(a.fecha_limite)}
        </span>
      </div>
      {(a.entregables.length > 0 || a.comentarios > 0) && (
        <div className="row tarjeta-meta">
          {a.entregables.length > 0 && <span className="row"><Paperclip size={13} aria-hidden="true" />{a.entregables.length}</span>}
          {a.comentarios > 0 && <span className="row"><MessageSquare size={13} aria-hidden="true" />{a.comentarios}</span>}
        </div>
      )}
    </button>
  )
}
