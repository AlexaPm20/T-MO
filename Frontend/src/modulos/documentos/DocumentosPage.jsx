// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { CalendarDays, Clock, Download, Eye, FileText, LayoutGrid, LayoutTemplate, List, LoaderCircle, MessageCircle, Plus, Trash2 } from 'lucide-react'
import { IconoPdf, IconoWord } from '../../componentes/IconosDocumento'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useEquipos, useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { PLANTILLAS_DE } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import BarraFiltros, { Busqueda, Interruptor } from '../../componentes/BarraFiltros'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import EstadoContenido from '../../componentes/EstadoContenido'

// Utilidades
import { fechaCorta, fechaHora, fechaLarga } from '../../utilidades/formato'
import { useSombraDesplazamiento } from '../../utilidades/sombraDesplazamiento'

// Archivos del módulo
import EditorDocumento from './EditorDocumento'
import Plantillas from './Plantillas'
import { TIPOS } from './tipos'
import { nombreCortoPlantilla } from './nombres'
import VerDocumento from './VerDocumento'
import Esqueleto from '../../componentes/Esqueleto'
import { clasePresencia, useListaPresente } from '../presenciaLista'
import { descargarPdf, descargarWord } from './descargas'
import { precargarPdf } from './vistaPdf'
import { precargarWord } from '../../utilidades/word'

// Vista elegida (tarjetas o lista); se recuerda en este navegador
const leerVista = (tipo) => { try { return localStorage.getItem(`vista-${tipo}`) ?? 'tarjetas' } catch { return 'tarjetas' } }
const guardarVista = (tipo, vista) => { try { localStorage.setItem(`vista-${tipo}`, vista) } catch { /* sin almacenamiento */ } }

// Reportes o minutas del proyecto activo
export default function DocumentosPage({ tipo }) {
  const t = TIPOS[tipo]
  const { usuario } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const cliente = useQueryClient()
  const [mios, setMios] = useState(false)
  const [editando, setEditando] = useState(null) // null = lista; {} = nuevo; documento = editar
  const [viendo, setViendo] = useState(null)
  const [plantillasAbiertas, setPlantillasAbiertas] = useState(false)
  const [vista, setVista] = useState(() => leerVista(tipo))
  const [busqueda, setBusqueda] = useState('')
  // La tabla avisa con una sombra que se desplaza mientras quede contenido a la derecha
  const [refTabla, sombraTabla] = useSombraDesplazamiento()

  const miembros = useMiembros(proyecto?.id)
  const equipos = useEquipos(proyecto?.id)
  const { data: plantillas = [] } = useQuery({
    queryKey: ['plantillas', tipo, proyecto?.id],
    queryFn: () => api(PLANTILLAS_DE(tipo, proyecto.id)),
    enabled: !!proyecto,
  })
  const { data: documentos = [], isLoading, error } = useQuery({
    queryKey: ['documentos', tipo, proyecto?.id, mios],
    queryFn: () => api(t.api.delProyecto(proyecto.id, mios)),
    enabled: !!proyecto,
  })
  // Búsqueda por nombre, autor y, en minutas, fecha de la reunión
  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase()
    if (!texto) return documentos
    return documentos.filter((d) => [d.nombre, miembros.nombre(d.creado_por), d.fecha_inicio && fechaHora(d.fecha_inicio)]
      .filter(Boolean).join(' ').toLowerCase().includes(texto))
  }, [documentos, busqueda, miembros])
  // Lo que se publica o se elimina entra y sale de la lista o del mosaico
  const presentes = useListaPresente(filtrados)

  // Eliminar un reporte o minuta; la lista y el calendario de minutas se vuelven a pedir
  const eliminar = useMutation({
    mutationFn: (d) => api(t.api.detalle(d.id), { metodo: 'DELETE' }),
    onSuccess: (_, d) => {
      cliente.invalidateQueries({ queryKey: ['documentos', tipo] })
      cliente.removeQueries({ queryKey: ['documento', tipo, d.id] })
      if (viendo === d.id) setViendo(null)
      aviso(tipo === 'minuta' ? 'Minuta eliminada; su reunión quedó libre' : 'Reporte eliminado')
    },
    onError: (e) => aviso(e.message),
  })

  // Descargas directas: el navegador guarda el archivo, sin ventanas de impresión. Mientras baja una, su botón queda
  // ocupado para que no se pida dos veces.
  const descargaPdf = useMutation({
    mutationFn: ({ doc, contexto }) => descargarPdf(tipo, doc, contexto),
    onError: (e) => aviso(e.message),
  })
  const descargaWord = useMutation({ mutationFn: (doc) => descargarWord(tipo, doc), onError: (e) => aviso(e.message) })

  if (!proyecto) {
    return <><Encabezado titulo={t.titulo} /><EstadoContenido titulo="Aún no participas en ningún proyecto."
      descripcion="Cuando te inviten a uno, sus documentos aparecerán aquí." /></>
  }

  const plantillaDe = (id) => plantillas.find((p) => p.id === id)
  const equipoDe = (id) => equipos.find((e) => e.id === id)?.nombre ?? ''
  const meta = (d) => [proyecto.nombre, equipoDe(d.equipo), fechaLarga(d.fecha_registro), miembros.nombre(d.creado_por),
    d.fecha_inicio && `Reunión: ${fechaHora(d.fecha_inicio)}`].filter(Boolean).join(', ')
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['documentos', tipo, proyecto.id] })
  const guardado = () => {
    refrescar()
    cliente.invalidateQueries({ queryKey: ['documento', tipo] })
    setEditando(null)
  }

  // Eliminar: su autor o un líder. Una minuta libera su reunión para que se le pueda hacer otra.
  const puedeEliminar = (d) => d.creado_por === usuario.id || rol === 'lider'
  const pedirEliminar = async (d) => {
    const reunion = tipo === 'minuta' && d.fecha_inicio
      ? ` La reunión del ${fechaHora(d.fecha_inicio)} quedará sin minuta y podrás hacerle una nueva.` : ''
    if (await confirmar({ titulo: `Eliminar ${t.uno}`, aceptar: 'Eliminar', peligro: true,
      mensaje: `¿Eliminar «${d.nombre}»? También se borran sus comentarios y vistas; no se puede deshacer.${reunion}` })) eliminar.mutate(d)
  }

  const nuevo = () => {
    if (!plantillas.length) return aviso(rol === 'lider' ? t.sinPlantilla : 'No hay plantillas disponibles')
    if (!equipos.length) return aviso('Este proyecto aún no tiene equipos')
    setEditando({})
  }
  // Las descargas devuelven su promesa para que la vista del documento sepa cuándo terminaron
  const pdf = (d) => descargaPdf.mutateAsync({ doc: d, contexto: {
    meta: meta(d), campos: plantillaDe(d.plantilla_documento)?.campos, cliente } }).catch(() => undefined)
  const word = (d) => descargaWord.mutateAsync(d).catch(() => undefined)
  const bajaPdf = (d) => descargaPdf.isPending && descargaPdf.variables?.doc.id === d.id
  const bajaWord = (d) => descargaWord.isPending && descargaWord.variables?.id === d.id
  // Al pasar el mouse o enfocar «Nuevo…», si hay plantillas Word ya empieza a bajar lo necesario para abrirlas
  const adelantarWord = () => {
    const words = plantillas.filter((p) => p.archivo).map((p) => p.archivo)
    if (words.length) precargarWord(words)
  }
  const precargarNuevo = { onMouseEnter: adelantarWord, onFocus: adelantarWord }
  // Al pasar el mouse o enfocar «Ver y comentar» de un documento con Word se adelanta su PDF; SuperDoc solo se carga al editar
  const precargar = (d) => ({ onMouseEnter: () => precargarPdf(cliente, tipo, d), onFocus: () => precargarPdf(cliente, tipo, d) })

  if (editando) {
    return (
      <EditorDocumento tipo={tipo} documento={editando.id ? editando : null} plantillas={plantillas} equipos={equipos}
        proyecto={proyecto} autor={editando.id ? miembros.nombre(editando.creado_por) : usuario.nombre_completo}
        onSalir={() => setEditando(null)} onGuardado={guardado} />
    )
  }

  return (
    <>
      <Encabezado titulo={t.titulo} sub={`Documentos compartidos con el equipo de ${proyecto.nombre}.`}>
        {rol === 'lider' && <button className="btn sec" onClick={() => setPlantillasAbiertas(true)}><LayoutTemplate size={16} /> Plantillas</button>}
        <button className="btn" onClick={nuevo} {...precargarNuevo}><Plus size={16} /> {t.nuevo}</button>
      </Encabezado>


      <BarraFiltros etiqueta={`Filtros de ${t.titulo.toLowerCase()}`} derecha={<>
        <Busqueda valor={busqueda} onCambio={setBusqueda} etiqueta={`Buscar ${t.titulo.toLowerCase()}`}
          placeholder={tipo === 'minuta' ? 'Buscar minuta, autor o reunión…' : 'Buscar reporte o autor…'} />
        <Interruptor etiqueta="Vista" soloIcono valor={vista} onCambio={(clave) => { setVista(clave); guardarVista(tipo, clave) }}
          opciones={[{ valor: 'tarjetas', etiqueta: 'Ver como tarjetas', icono: LayoutGrid }, { valor: 'lista', etiqueta: 'Ver como lista', icono: List }]} />
      </>}>
        <Interruptor etiqueta="De quién" valor={mios} onCambio={setMios}
          opciones={[{ valor: false, etiqueta: 'Todo el equipo' }, { valor: true, etiqueta: t.mios }]} />
      </BarraFiltros>

      {error ? <EstadoContenido error titulo="No se pudieron cargar los documentos"
        descripcion="Revisa tu conexión y vuelve a intentarlo." />
        : isLoading ? (vista === 'lista' ? <Esqueleto forma="tabla" columnas={tipo === 'minuta' ? 7 : 6} avatar className="card llena" /> : <Esqueleto forma="tarjetas" />)
          : presentes.length ? vista === 'lista' ? (
            <div className="card llena columna">
              <div ref={refTabla} className={`tabla desplaza mod-lista-docs${sombraTabla ? ' con-sombra' : ''}`}>
                <table>
                  <thead>
                    <tr>
                      <th>Nombre</th><th>Autor</th>{tipo === 'minuta' && <th>Reunión</th>}
                      <th>Última actualización</th>
                      <th className="centro">Vistas</th><th className="centro">Comentarios</th><th aria-label="Acciones" />
                    </tr>
                  </thead>
                  <tbody>
                    {presentes.map(({ item: d, clave, ...p }) => (
                      <tr key={clave} className={clasePresencia(p).trim() || undefined}>
                        <td>
                          <div className="doc-nombre">
                            <b>{d.nombre}</b>
                            <span className="doc-etiquetas">
                              <span className="tag p">{nombreCortoPlantilla(plantillaDe(d.plantilla_documento)?.nombre)}</span>
                              {d.archivo && <span className="tag">Word</span>}
                            </span>
                          </div>
                        </td>
                        <td className="doc-autor">
                          <div className="fila-doc"><Avatar nombre={miembros.nombre(d.creado_por)} />{miembros.nombre(d.creado_por)}</div>
                        </td>
                        {tipo === 'minuta' && <td className="doc-reunion">{d.fecha_inicio ? fechaHora(d.fecha_inicio) : '—'}</td>}
                        <td className="doc-fecha">{fechaCorta(d.fecha_actualizacion ?? d.fecha_registro)}</td>
                        <td className="centro">{d.vistos_por.length}</td>
                        <td className="centro">{d.comentarios}</td>
                        <td className="num">
                          <div className="fila-doc acciones-doc">
                            {/* Ver y descargar en PDF, igual que en Archivos; Word y eliminar están dentro del documento */}
                            <button className="btn sec chico doc-accion" onClick={() => setViendo(d.id)} {...precargar(d)}
                              aria-label={`Ver y comentar ${d.nombre}`} title="Ver y comentar"><Eye size={16} /></button>
                            <button className="btn ghost chico doc-accion" aria-label={`Descargar PDF de ${d.nombre}`} title="Descargar PDF"
                              disabled={descargaPdf.isPending} aria-busy={bajaPdf(d)} onClick={() => pdf(d)}>
                              {bajaPdf(d) ? <LoaderCircle className="giro" size={16} /> : <Download size={16} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="doc-tarjetas llena desplaza">
              {presentes.map(({ item: d, clave, ...p }) => (
                <article className={`card doc-ficha${clasePresencia(p)}`} key={clave}>
                  <div className="doc-ficha-cab">
                    <i className="doc-ficha-ico"><FileText size={20} /></i>
                    <span className="tag p">{nombreCortoPlantilla(plantillaDe(d.plantilla_documento)?.nombre)}</span>
                    {d.archivo && <span className="tag ok doc-ficha-word">Word</span>}
                  </div>
                  <div className="doc-ficha-titulo">
                    <h2>{d.nombre}</h2>
                    <p className="sub">{d.descripcion || 'Sin descripción'}</p>
                  </div>
                  {/* Fechas en dos columnas: la reunión (minutas) o la creación (reportes) y la última actualización */}
                  <dl className="doc-ficha-fechas">
                    <div>
                      <CalendarDays size={16} aria-hidden="true" />
                      <span>
                        <dt>{tipo === 'minuta' ? 'Fecha de reunión' : 'Creación'}</dt>
                        <dd>{tipo === 'minuta' ? (d.fecha_inicio ? fechaHora(d.fecha_inicio) : '—') : fechaCorta(d.fecha_registro)}</dd>
                      </span>
                    </div>
                    <div>
                      <Clock size={16} aria-hidden="true" />
                      <span>
                        <dt>Actualización</dt>
                        <dd>{fechaCorta(d.fecha_actualizacion ?? d.fecha_registro)}</dd>
                      </span>
                    </div>
                  </dl>
                  <div className="doc-ficha-autor">
                    <Avatar nombre={miembros.nombre(d.creado_por)} />
                    <span className="doc-ficha-persona">
                      <b>{miembros.nombre(d.creado_por)}</b>
                      <small>Responsable</small>
                    </span>
                    <span className="doc-ficha-cuentas">
                      <span title={`${d.vistos_por.length} ${d.vistos_por.length === 1 ? 'vista' : 'vistas'}`}><Eye size={15} aria-hidden="true" /> {d.vistos_por.length}</span>
                      <span title={`${d.comentarios} ${d.comentarios === 1 ? 'comentario' : 'comentarios'}`}><MessageCircle size={15} aria-hidden="true" /> {d.comentarios}</span>
                    </span>
                  </div>
                  <div className="doc-ficha-acciones">
                    <button className="btn doc-ficha-ver" onClick={() => setViendo(d.id)} {...precargar(d)}>Ver {t.uno}</button>
                    <button className="btn ghost doc-ficha-icono" aria-label={`Descargar PDF de ${d.nombre}`} title="Descargar PDF"
                      disabled={descargaPdf.isPending} aria-busy={bajaPdf(d)} onClick={() => pdf(d)}>
                      {bajaPdf(d) ? <LoaderCircle className="giro" size={16} /> : <IconoPdf />}
                    </button>
                    <button className="btn ghost doc-ficha-icono" aria-label={`Descargar Word de ${d.nombre}`} title="Descargar Word"
                      disabled={descargaWord.isPending} aria-busy={bajaWord(d)} onClick={() => word(d)}>
                      {bajaWord(d) ? <LoaderCircle className="giro" size={16} /> : <IconoWord />}
                    </button>
                    {puedeEliminar(d) && (
                      <button className="btn ghost peligro-suave doc-ficha-icono doc-ficha-borrar" aria-label={`Eliminar ${d.nombre}`} title="Eliminar"
                        disabled={eliminar.isPending} aria-busy={eliminar.isPending} onClick={() => pedirEliminar(d)}><Trash2 size={16} /></button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : documentos.length ? (
            <div className="card">
              <EstadoContenido compacto titulo="No hay resultados con esta búsqueda."
                descripcion="Prueba con otro nombre, autor o fecha." />
            </div>
          ) : <EstadoContenido className="aparece" titulo={mios ? t.vacioMios : t.vacio}
            descripcion={`Crea ${t.uno === 'minuta' ? 'una' : 'uno'} con el botón ${t.nuevo}.`} />}

      {viendo && (
        <VerDocumento tipo={tipo} id={viendo} plantillaDe={plantillaDe} meta={meta} nombre={miembros.nombre} onPdf={pdf} onWord={word}
          onEditar={(d) => { setViendo(null); setEditando(d) }} onEliminar={pedirEliminar} onCambio={refrescar}
          onCerrar={() => setViendo(null)} />
      )}
      {plantillasAbiertas && (
        <Plantillas tipo={tipo} plantillas={plantillas} equipos={equipos} onCerrar={() => setPlantillasAbiertas(false)} />
      )}
    </>
  )
}
