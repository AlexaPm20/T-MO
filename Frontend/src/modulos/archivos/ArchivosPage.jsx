// Librerías
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Download, Eye, ExternalLink, LayoutGrid, List, ListChecks } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ENTREGABLES_DEL_PROYECTO } from '../api'

// Sesión y proyecto activo
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import BarraFiltros, { Busqueda, Interruptor } from '../../componentes/BarraFiltros'
import Encabezado from '../../componentes/Encabezado'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import Selector from '../../componentes/Selector'
import VistaPrevia, { IconoArchivo, tieneVistaPrevia, tipoArchivo } from '../../componentes/VistaPrevia'

// Utilidades
import { fechaCorta } from '../../utilidades/formato'

// Nombre visible del dominio de un enlace
function dominioDe(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// Vista elegida (tarjetas o lista), como en Reportes y Minutas; se recuerda en este navegador
const CLAVE_VISTA = 'vista-archivos'
const leerVista = () => { try { return localStorage.getItem(CLAVE_VISTA) ?? 'lista' } catch { return 'lista' } }
const guardarVista = (vista) => { try { localStorage.setItem(CLAVE_VISTA, vista) } catch { /* sin almacenamiento */ } }

// Descarga un entregable; si el navegador no puede bajarlo, lo abre en otra pestaña
function descargar(entregable) {
  const enlace = document.createElement('a')
  enlace.href = entregable.url
  enlace.download = entregable.nombre
  enlace.target = '_blank'
  enlace.rel = 'noreferrer'
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
}

// Archivos: todos los entregables de las actividades del proyecto activo, sin salir de una sola pantalla.
// Nombre del tipo de entregable para la etiqueta de su tarjeta
const TIPOS_ARCHIVO = { pdf: 'PDF', word: 'Word', hoja: 'Hoja de cálculo', imagen: 'Imagen', enlace: 'Enlace', otro: 'Archivo' }

export default function ArchivosPage() {
  const { proyecto } = useProyectoActivo()
  const [tipo, setTipo] = useState('archivo')
  const [persona, setPersona] = useState('')
  const [actividad, setActividad] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [viendo, setViendo] = useState(null)
  const [vista, setVista] = useState(leerVista)

  const { data: entregables = [], isLoading, error } = useQuery({
    queryKey: ['entregables', proyecto?.id],
    queryFn: () => api(ENTREGABLES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })

  const archivos = useMemo(() => entregables.filter((e) => e.tipo === 'archivo'), [entregables])
  const enlaces = useMemo(() => entregables.filter((e) => e.tipo === 'enlace'), [entregables])
  const listaBase = tipo === 'archivo' ? archivos : enlaces
  const personas = useMemo(() => {
    const mapa = new Map()
    for (const e of entregables) mapa.set(e.usuario.id, e.usuario)
    return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre))
  }, [entregables])
  const actividades = useMemo(() => {
    const mapa = new Map()
    for (const e of entregables) mapa.set(e.actividad.id, e.actividad)
    return [...mapa.values()].sort((a, b) => a.titulo.localeCompare(b.titulo))
  }, [entregables])

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase()
    const lista = tipo === 'archivo' ? archivos : enlaces
    return lista.filter((e) => (!persona || String(e.usuario.id) === persona)
      && (!actividad || String(e.actividad.id) === actividad)
      && (!texto || `${e.nombre} ${e.actividad.titulo} ${e.usuario.nombre}`.toLowerCase().includes(texto)))
  }, [tipo, archivos, enlaces, persona, actividad, busqueda])

  if (!proyecto) {
    return (
      <>
        <Encabezado titulo="Archivos" />
        <EstadoContenido titulo="Aún no participas en ningún proyecto."
          descripcion="Cuando te inviten a uno, sus entregables aparecerán aquí." />
      </>
    )
  }

  const abrirEntregable = (entregable) => {
    if (tieneVistaPrevia(entregable)) setViendo(entregable)
    else descargar(entregable)
  }

  return (
    <>
      <Encabezado titulo="Archivos" sub={`Entregables de las actividades de ${proyecto.nombre}.`} />

      <BarraFiltros etiqueta="Filtros de archivos" derecha={<>
        <Busqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar archivo…"
          etiqueta="Buscar archivos" />
        <Interruptor etiqueta="Vista" soloIcono valor={vista} onCambio={(clave) => { setVista(clave); guardarVista(clave) }}
          opciones={[{ valor: 'tarjetas', etiqueta: 'Ver como tarjetas', icono: LayoutGrid }, { valor: 'lista', etiqueta: 'Ver como lista', icono: List }]} />
      </>}>
        <Interruptor etiqueta="Tipo de entregable" valor={tipo} onCambio={setTipo}
          opciones={[
            { valor: 'archivo', etiqueta: 'Archivos', cuenta: archivos.length },
            { valor: 'enlace', etiqueta: 'Enlaces', cuenta: enlaces.length },
          ]} />
        <Selector className="chico" value={persona} onChange={(e) => setPersona(e.target.value)} aria-label="Quién lo subió">
          <option value="">Todas las personas</option>
          {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </Selector>
        <Selector className="chico" value={actividad} onChange={(e) => setActividad(e.target.value)} aria-label="Actividad">
          <option value="">Todas las actividades</option>
          {actividades.map((a) => <option key={a.id} value={a.id}>{a.titulo}</option>)}
        </Selector>
      </BarraFiltros>

      {isLoading ? (vista === 'lista' ? <Esqueleto forma="tabla" etiqueta="Cargando los archivos del proyecto" className="card llena" />
        : <Esqueleto forma="tarjetas" etiqueta="Cargando los archivos del proyecto" />)
        : error ? <EstadoContenido error titulo="No se pudieron cargar los archivos" descripcion={error.message} />
          : !listaBase.length ? (
            <EstadoContenido titulo={tipo === 'archivo' ? 'Aún no hay archivos en este proyecto' : 'Aún no hay enlaces en este proyecto'}
              descripcion="Se agregan desde la sección Tu trabajo al abrir una actividad." />
          ) : !filtrados.length ? (
            <div className="card">
              <EstadoContenido compacto titulo="No hay resultados con estos filtros."
                descripcion="Prueba otra persona, otra actividad o cambia la búsqueda." />
            </div>
          ) : vista === 'tarjetas' ? (
            <div className="doc-tarjetas llena desplaza archivos-tarjetas">
              {filtrados.map((e) => (
                <article className="card doc-ficha archivo-ficha" key={e.id}>
                  <div className="doc-ficha-cab">
                    <i className="doc-ficha-ico"><IconoArchivo archivo={e} size={20} /></i>
                    <span className="tag p">{TIPOS_ARCHIVO[tipoArchivo(e)] ?? 'Archivo'}</span>
                    {e.tipo === 'enlace' && <span className="tag doc-ficha-word">{dominioDe(e.url)}</span>}
                  </div>
                  <div className="doc-ficha-titulo">
                    <h2>
                      {e.tipo === 'enlace' ? (
                        <a className="archivo-nombre" href={e.url} target="_blank" rel="noopener noreferrer">{e.nombre}</a>
                      ) : (
                        <button type="button" className="archivo-nombre enlace-boton" onClick={() => abrirEntregable(e)}>{e.nombre}</button>
                      )}
                    </h2>
                  </div>
                  {/* Actividad a la que pertenece y fecha en que se subió, en dos columnas */}
                  <dl className="doc-ficha-fechas">
                    <div>
                      <ListChecks size={16} aria-hidden="true" />
                      <span>
                        <dt>Actividad</dt>
                        <dd><Link className="enlace-fila" to={`/actividades?actividad=${e.actividad.id}`}>{e.actividad.titulo}</Link></dd>
                      </span>
                    </div>
                    <div>
                      <CalendarDays size={16} aria-hidden="true" />
                      <span>
                        <dt>Subido</dt>
                        <dd>{fechaCorta(e.fecha_registro)}</dd>
                      </span>
                    </div>
                  </dl>
                  <div className="doc-ficha-autor">
                    <Avatar nombre={e.usuario.nombre} foto={e.usuario.foto} />
                    <span className="doc-ficha-persona">
                      <b>{e.usuario.nombre}</b>
                      <small>Lo subió</small>
                    </span>
                  </div>
                  <div className="doc-ficha-acciones">
                    {e.tipo === 'enlace' ? (
                      <a className="btn doc-ficha-ver" href={e.url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink size={16} aria-hidden="true" /> Abrir enlace
                      </a>
                    ) : tieneVistaPrevia(e) ? <>
                      <button type="button" className="btn doc-ficha-ver" onClick={() => setViendo(e)}>Ver archivo</button>
                      <button type="button" className="btn ghost doc-ficha-icono" onClick={() => descargar(e)}
                        aria-label={`Descargar ${e.nombre}`} title="Descargar"><Download size={16} aria-hidden="true" /></button>
                    </> : (
                      <button type="button" className="btn doc-ficha-ver" onClick={() => descargar(e)}>
                        <Download size={16} aria-hidden="true" /> Descargar
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="card llena columna archivos-card">
              <div className="tabla desplaza archivos-tabla">
                <table>
                  <thead>
                    <tr>
                      <th>{tipo === 'archivo' ? 'Archivo' : 'Enlace'}</th>
                      <th>Actividad</th>
                      <th>Subido por</th>
                      <th>Fecha</th>
                      <th aria-label="Acciones" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.map((e) => (
                      <tr key={e.id}>
                        <td>
                          <span className="archivos-nombre">
                            <IconoArchivo archivo={e} />
                            <span className="archivos-nombre-texto">
                              {e.tipo === 'enlace' ? (
                                <a className="archivo-nombre" href={e.url} target="_blank" rel="noopener noreferrer">{e.nombre}</a>
                              ) : (
                                <button type="button" className="archivo-nombre enlace-boton" onClick={() => abrirEntregable(e)}>
                                  {e.nombre}
                                </button>
                              )}
                              {e.tipo === 'enlace' && <small className="archivos-dominio">{dominioDe(e.url)}</small>}
                            </span>
                          </span>
                        </td>
                        <td><Link className="enlace-fila" to={`/actividades?actividad=${e.actividad.id}`}>{e.actividad.titulo}</Link></td>
                        <td>
                          <span className="row archivos-persona">
                            <Avatar nombre={e.usuario.nombre} foto={e.usuario.foto} />{e.usuario.nombre}
                          </span>
                        </td>
                        <td className="archivos-fecha">{fechaCorta(e.fecha_registro)}</td>
                        <td className="archivos-accion">
                          {/* En la lista solo íconos; las tarjetas conservan el texto */}
                          <span className="fila-doc acciones-doc">
                            {e.tipo === 'enlace' ? (
                              <a className="btn ghost chico doc-accion" href={e.url} target="_blank" rel="noopener noreferrer"
                                aria-label={`Abrir ${e.nombre}`} title="Abrir enlace"><ExternalLink size={16} aria-hidden="true" /></a>
                            ) : <>
                              {tieneVistaPrevia(e) && (
                                <button type="button" className="btn sec chico doc-accion" onClick={() => setViendo(e)}
                                  aria-label={`Ver ${e.nombre}`} title="Ver"><Eye size={16} aria-hidden="true" /></button>
                              )}
                              <button type="button" className="btn ghost chico doc-accion" onClick={() => descargar(e)}
                                aria-label={`Descargar ${e.nombre}`} title="Descargar"><Download size={16} aria-hidden="true" /></button>
                            </>}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

      {viendo && <VistaPrevia archivo={viendo} onCerrar={() => setViendo(null)} />}
    </>
  )
}
