// Librerías
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarDays, ChartGantt, CheckCircle2, Columns3, Inbox, List, ListTodo, MessageSquare, Paperclip, Plus, Timer, Users } from 'lucide-react'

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
import BarraFiltros, { Busqueda, Interruptor } from '../../componentes/BarraFiltros'
import Encabezado from '../../componentes/Encabezado'
import Selector from '../../componentes/Selector'
import DetalleActividad from './DetalleActividad'
import FormActividad from './FormActividad'
import { CLASE_PRIORIDAD, vencida } from './comun'
import { VistaCronograma, VistaLista, VistaResponsables } from './Vistas'
import { clasePresencia, useListaPresente } from '../presenciaLista'

// Utilidades
import { ESTADOS_ACTIVIDAD, fechaCorta, PRIORIDADES } from '../../utilidades/formato'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'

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
  const [soloMias, setSoloMias] = useState(false)
  const [estado, setEstado] = useState('')  // '' = todos · estado · 'vencidas'
  const [prioridad, setPrioridad] = useState('')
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
  // Cada contador refleja los demás filtros: el de estado cuenta con la prioridad elegida y al revés
  const { visibles, porEstado, porPrioridad } = useMemo(() => {
    const texto = busqueda.trim().toLowerCase()
    const base = actividades.filter((a) => (!soloMias || a.responsable === usuario.id)
      && (!texto || `${a.titulo} ${a.descripcion ?? ''} ${miembros.nombre(a.responsable)}`.toLowerCase().includes(texto)))
    const cumpleEstado = (a) => !estado || (estado === 'vencidas' ? vencida(a) : a.estado === estado)
    const cumplePrioridad = (a) => !prioridad || a.prioridad === prioridad
    const conPrioridad = base.filter(cumplePrioridad)
    const conEstado = base.filter(cumpleEstado)
    return {
      visibles: conPrioridad.filter(cumpleEstado),
      porEstado: (clave) => (clave === 'vencidas' ? conPrioridad.filter(vencida) : conPrioridad.filter((a) => !clave || a.estado === clave)).length,
      porPrioridad: (clave) => conEstado.filter((a) => !clave || a.prioridad === clave).length,
    }
  }, [actividades, soloMias, estado, prioridad, busqueda, usuario.id, miembros])

  if (!proyecto) {
    return <><Encabezado titulo="Actividades" /><EstadoContenido titulo="Aún no participas en ningún proyecto." /></>
  }

  const mias = actividades.filter((a) => a.responsable === usuario.id).length
  const opcionesEstado = [['', 'Todos'], ['pendiente', 'Pendientes'], ['en_proceso', 'En proceso'], ['terminada', 'Terminadas'],
    ['vencidas', 'Vencidas']]

  return (
    <>
      <Encabezado titulo="Actividades" sub={`Tablero de trabajo de ${proyecto.nombre}.`}>
        {/* Todas o solo las mías, junto a «Nueva actividad»; con una actividad abierta no aplica */}
        {!abierta && (
          <Interruptor className="interruptor-blanco" etiqueta="Alcance" valor={soloMias} onCambio={setSoloMias} opciones={[
            { valor: false, etiqueta: 'Todas', cuenta: isLoading ? null : actividades.length },
            { valor: true, etiqueta: 'Mis actividades', cuenta: isLoading ? null : mias }]} />
        )}
        {esLider && <button className="btn" onClick={() => setEditando({})}><Plus size={16} /> Nueva actividad</button>}
      </Encabezado>

      {/* Con una actividad abierta, su detalle ocupa el lugar de los indicadores, los filtros y el tablero */}
      <div className={`op-pagina${abierta ? ' con-actividad' : ''}`}>
        {abierta ? (
          <DetalleActividad id={abierta} proyectoId={proyecto.id} esLider={esLider} nombre={miembros.nombre} area={area}
            onCerrar={() => abrir(null)} onEditar={(a) => setEditando(a)} />
        ) : (<>
        {/* Sin indicadores aparte: los contadores van en los filtros para dejarle el espacio a la vista */}
        <BarraFiltros className="barra-filtros-una-fila" etiqueta="Filtros de actividades" derecha={<>
          <Busqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar…" etiqueta="Buscar actividades" />
          <Interruptor etiqueta="Vista" soloIcono valor={vista} onCambio={elegirVista}
            opciones={VISTAS.map(([clave, etiqueta, icono]) => ({ valor: clave, etiqueta, icono }))} />
        </>}>
          <Interruptor etiqueta="Estado" valor={estado} onCambio={setEstado}
            opciones={opcionesEstado.map(([clave, etiqueta]) => {
              const n = porEstado(clave)
              return { valor: clave, etiqueta, cuenta: isLoading ? null : n, alerta: clave === 'vencidas' && n > 0 }
            })} />
          <Selector className="chico" value={prioridad} onChange={(e) => setPrioridad(e.target.value)} aria-label="Prioridad">
            <option value="" data-detalle={isLoading ? '' : `${porPrioridad('')} actividades`}>Prioridad</option>
            {Object.entries(PRIORIDADES).reverse().map(([clave, p]) => (
              <option key={clave} value={clave} data-color={p.color} data-detalle={isLoading ? '' : `${porPrioridad(clave)} actividades`}>{p.etiqueta}</option>
            ))}
          </Selector>
        </BarraFiltros>

        {error && <EstadoContenido error compacto titulo="No se pudieron cargar las actividades"
          descripcion="Revisa tu conexión y vuelve a intentarlo." />}
        {isLoading ? (vista === 'kanban' ? <Esqueleto forma="tablero" etiqueta="Cargando actividades" />
          : vista === 'responsables' ? <Esqueleto forma="tarjetas" filas={3} etiqueta="Cargando actividades" />
            : <Esqueleto forma="tabla" columnas={vista === 'lista' ? 7 : 2} className="card" etiqueta="Cargando actividades" />)
          : vista === 'lista' ? (
          <VistaLista actividades={visibles} nombre={miembros.nombre} area={area} onAbrir={abrir} />
        ) : vista === 'responsables' ? (
          <VistaResponsables actividades={visibles} miembros={miembros} onAbrir={abrir} />
        ) : vista === 'cronograma' ? (
          <VistaCronograma actividades={visibles} nombre={miembros.nombre} area={area} onAbrir={abrir} />
        ) : (
          <div className="tablero-actividades">
            {Object.entries(ESTADOS_ACTIVIDAD).map(([estado, etiqueta]) => (
              <ColumnaActividades key={estado} estado={estado} etiqueta={etiqueta} actividades={visibles.filter((a) => a.estado === estado)}
                hayActividades={actividades.length > 0} area={area} nombre={miembros.nombre} onAbrir={abrir} />
            ))}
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

// Columna del tablero: las tarjetas que llegan (nuevas o movidas desde otra columna) entran y las que se van salen
function ColumnaActividades({ estado, etiqueta, actividades, hayActividades, area, nombre, onAbrir }) {
  const Icono = ICONO_ESTADO[estado] ?? ListTodo
  const tarjetas = useListaPresente(actividades)
  return (
    <section className="card columna-actividades" aria-label={etiqueta}>
      <div className="row entre columna-cab">
        <h2 className="op-tit"><Icono size={16} aria-hidden="true" />{etiqueta}</h2>
      </div>
      {/* Cada columna se desplaza por dentro: el tablero llena el alto de la pantalla */}
      <div className="columna-lista">
        {tarjetas.map((t) => (
          <TarjetaActividad key={t.clave} actividad={t.item} area={area(t.item.funcion)} responsable={nombre(t.item.responsable)}
            onAbrir={() => onAbrir(t.item.id)} clase={clasePresencia(t)} />
        ))}
        {!tarjetas.length && <EstadoContenido compacto icono={Inbox} className="columna-vacia aparece"
          titulo={hayActividades ? 'Nada aquí con este filtro.' : 'Sin actividades.'}
          descripcion={hayActividades ? 'Prueba con otro estado o prioridad.' : 'Crea una actividad para empezar.'} />}
      </div>
    </section>
  )
}

// Tarjeta de una actividad en su columna
function TarjetaActividad({ actividad: a, area, responsable, onAbrir, clase = '' }) {
  const atrasada = vencida(a)
  return (
    <button className={`tarjeta-actividad${clase}`} onClick={onAbrir} tabIndex={clase.includes('sale') ? -1 : undefined} aria-label={`Abrir actividad ${a.titulo}`}>
      <div className="row entre">
        <span className={`tag ${CLASE_PRIORIDAD[a.prioridad]}`}>{PRIORIDADES[a.prioridad].etiqueta}</span>
        {area && <span className="area-etiqueta tarjeta-area"><i style={{ '--color': area.color }} />{area.nombre}</span>}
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
