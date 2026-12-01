// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Eye, FileText, LayoutGrid, LayoutTemplate, List, MessageSquare, Plus, Trash2 } from 'lucide-react'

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
import { cargarSuperDoc, pdfDeWord } from '../../utilidades/word'

// Archivos del módulo
import EditorDocumento from './EditorDocumento'
import Plantillas from './Plantillas'
import { TIPOS } from './tipos'
import VerDocumento from './VerDocumento'
import Esqueleto from '../../componentes/Esqueleto'
import { clasePresencia, useListaPresente } from '../presenciaLista'

// Vista elegida (tarjetas o lista); se recuerda en este navegador
const leerVista = (tipo) => { try { return localStorage.getItem(`vista-${tipo}`) ?? 'tarjetas' } catch { return 'tarjetas' } }
const guardarVista = (tipo, vista) => { try { localStorage.setItem(`vista-${tipo}`, vista) } catch { /* sin almacenamiento */ } }
let visorWordPrecargado = false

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

  // Al entrar a documentos, deja listo el visor Word si hay algún .docx. Así el primer clic no espera los 10 MB del motor.
  useEffect(() => {
    if (isLoading || !documentos.some((d) => d.archivo)) return undefined
    const conexion = navigator.connection
    if (conexion?.saveData || ['slow-2g', '2g'].includes(conexion?.effectiveType)) return undefined
    const cargar = () => {
      if (visorWordPrecargado) return
      visorWordPrecargado = true
      cargarSuperDoc().catch(() => undefined)
    }
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(cargar, { timeout: 4000 })
      return () => window.cancelIdleCallback?.(id)
    }
    const id = setTimeout(cargar, 1500)
    return () => clearTimeout(id)
  }, [documentos, isLoading])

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
  const pdf = async (d) => {
    if (d.archivo) {
      aviso('Se abrirá la ventana de impresión: elige «Guardar como PDF»')
      try {
        await pdfDeWord(d.archivo, d.nombre)
      } catch (e) {
        aviso(e.message)
      }
      return
    }
    // Con campos: el PDF se arma con los datos y se descarga directo (el módulo se carga al pulsar)
    try {
      const { descargarDocumento } = await import('./pdfDocumento')
      await descargarDocumento({ tipo: tipo === 'minuta' ? 'Minuta' : 'Reporte', nombre: d.nombre, meta: meta(d),
        campos: plantillaDe(d.plantilla_documento)?.campos, contenido: d.contenido })
    } catch (e) {
      aviso(`No se pudo generar el PDF: ${e.message}`)
    }
  }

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
        <button className="btn" onClick={nuevo}><Plus size={16} /> {t.nuevo}</button>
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
              <div className="tabla desplaza mod-lista-docs">
                <table>
                  <thead>
                    <tr>
                      <th>Nombre</th><th>Autor</th>{tipo === 'minuta' && <th>Reunión</th>}<th>Última actualización</th>
                      <th className="num">Vistas</th><th className="num">Comentarios</th><th aria-label="Acciones" />
                    </tr>
                  </thead>
                  <tbody>
                    {presentes.map(({ item: d, clave, ...p }) => (
                      <tr key={clave} className={clasePresencia(p).trim() || undefined}>
                        <td>
                          <div className="doc-nombre">
                            <b>{d.nombre}</b>
                            <span className="doc-etiquetas">
                              <span className="tag p">{plantillaDe(d.plantilla_documento)?.nombre ?? 'Plantilla'}</span>
                              {d.archivo && <span className="tag">Word</span>}
                            </span>
                          </div>
                        </td>
                        <td><div className="fila-doc"><Avatar nombre={miembros.nombre(d.creado_por)} />{miembros.nombre(d.creado_por)}</div></td>
                        {tipo === 'minuta' && <td>{d.fecha_inicio ? fechaHora(d.fecha_inicio) : '—'}</td>}
                        <td>{fechaCorta(d.fecha_actualizacion ?? d.fecha_registro)}</td>
                        <td className="num">{d.vistos_por.length}</td>
                        <td className="num">{d.comentarios}</td>
                        <td className="num">
                          <div className="fila-doc acciones-doc">
                            <button className="btn sec chico" onClick={() => setViendo(d.id)}>Ver y comentar</button>
                            <button className="btn ghost chico" onClick={() => pdf(d)}>PDF</button>
                            {puedeEliminar(d) && (
                              <button className="btn ghost chico peligro-suave" aria-label={`Eliminar ${d.nombre}`} title="Eliminar"
                                disabled={eliminar.isPending} aria-busy={eliminar.isPending} onClick={() => pedirEliminar(d)}><Trash2 size={16} /></button>
                            )}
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
                <article className={`card doc-mosaico${clasePresencia(p)}`} key={clave}>
                  <div className="doc-mosaico-cab">
                    <i className="kpi-ico"><FileText size={20} /></i>
                    <span className="doc-etiquetas">
                      <span className="tag p">{plantillaDe(d.plantilla_documento)?.nombre ?? 'Plantilla'}</span>
                      {d.archivo && <span className="tag">Word</span>}
                    </span>
                  </div>
                  <h2>{d.nombre}</h2>
                  <p className="sub doc-mosaico-desc">
                    {d.fecha_inicio && <>Reunión: {fechaHora(d.fecha_inicio)}<br /></>}
                    {d.descripcion || 'Sin descripción'}
                  </p>
                  <div className="row doc-mosaico-autor">
                    <Avatar nombre={miembros.nombre(d.creado_por)} />
                    <span className="sub">
                      {miembros.nombre(d.creado_por)}.{' '}
                      <span title="Visto por"><Eye size={14} /> {d.vistos_por.length} {d.vistos_por.length === 1 ? 'vista' : 'vistas'}</span>,{' '}
                      <span title="Comentarios"><MessageSquare size={14} /> {d.comentarios} {d.comentarios === 1 ? 'comentario' : 'comentarios'}</span>
                    </span>
                  </div>
                  <p className="sub doc-mosaico-fecha">Última actualización: {fechaCorta(d.fecha_actualizacion ?? d.fecha_registro)}</p>
                  <div className="row doc-mosaico-acciones">
                    <button className="btn sec" onClick={() => setViendo(d.id)}>Ver y comentar</button>
                    <button className="btn ghost" onClick={() => pdf(d)}>PDF</button>
                    {puedeEliminar(d) && (
                      <button className="btn ghost peligro-suave" aria-label={`Eliminar ${d.nombre}`} title="Eliminar"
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
        <VerDocumento tipo={tipo} id={viendo} plantillaDe={plantillaDe} meta={meta} nombre={miembros.nombre} onPdf={pdf}
          onEditar={(d) => { setViendo(null); setEditando(d) }} onEliminar={pedirEliminar} onCambio={refrescar}
          onCerrar={() => setViendo(null)} />
      )}
      {plantillasAbiertas && (
        <Plantillas tipo={tipo} plantillas={plantillas} equipos={equipos} onCerrar={() => setPlantillasAbiertas(false)} />
      )}
    </>
  )
}
