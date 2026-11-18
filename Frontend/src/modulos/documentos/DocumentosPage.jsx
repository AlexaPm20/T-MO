// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Eye, FileText, LayoutGrid, List, MessageSquare, Trash2 } from 'lucide-react'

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
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import EstadoContenido from '../../componentes/EstadoContenido'

// Utilidades
import { fechaCorta, fechaHora, fechaLarga } from '../../utilidades/formato'
import { exportarPdf, htmlDe } from '../../utilidades/html'
import { pdfDeWord } from '../../utilidades/word'

// Archivos del módulo
import Documento from './Documento'
import EditorDocumento from './EditorDocumento'
import Plantillas from './Plantillas'
import { TIPOS } from './tipos'
import VerDocumento from './VerDocumento'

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
    return <><Encabezado titulo={t.titulo} /><div className="card vacio">Aún no participas en ningún proyecto.</div></>
  }

  const plantillaDe = (id) => plantillas.find((p) => p.id === id)
  const equipoDe = (id) => equipos.find((e) => e.id === id)?.nombre ?? ''
  const meta = (d) => [proyecto.nombre, equipoDe(d.equipo), fechaLarga(d.fecha_registro), miembros.nombre(d.creado_por),
    d.fecha_inicio && `Reunión: ${fechaHora(d.fecha_inicio)}`].filter(Boolean).join(' · ')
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
      aviso('Preparando el PDF: elige «Guardar como PDF» al imprimir')
      try {
        await pdfDeWord(d.archivo, d.nombre)
      } catch (e) {
        aviso(e.message)
      }
      return
    }
    const html = htmlDe(
      <Documento plantilla={plantillaDe(d.plantilla_documento)} nombre={d.nombre} meta={meta(d)} contenido={d.contenido} />)
    if (!exportarPdf(d.nombre, html)) aviso('Permite las ventanas emergentes para descargar el PDF')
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
      <Encabezado titulo={t.titulo} sub={`Documentos compartidos con el equipo · ${proyecto.nombre}`}>
        {rol === 'lider' && <button className="btn sec" onClick={() => setPlantillasAbiertas(true)}>Plantillas</button>}
        <button className="btn" onClick={nuevo}>{t.nuevo}</button>
      </Encabezado>

      {!isLoading && !error && documentos.length > 0 && (
        <div className="mod-indicadores">
          <div className="card"><i className="kpi-ico"><FileText size={20} /></i><span>{t.titulo}</span><b>{documentos.length}</b></div>
          <div className="card"><i className="kpi-ico"><Eye size={20} /></i><span>Vistas</span><b>{documentos.reduce((total, d) => total + d.vistos_por.length, 0)}</b></div>
          <div className="card"><i className="kpi-ico"><MessageSquare size={20} /></i><span>Comentarios</span><b>{documentos.reduce((total, d) => total + d.comentarios, 0)}</b></div>
        </div>
      )}

      <div className="chips mod-barra">
        <button className="chip" aria-pressed={!mios} onClick={() => setMios(false)}>Todo el equipo</button>
        <button className="chip" aria-pressed={mios} onClick={() => setMios(true)}>{t.mios}</button>
        <span className="flex1" />
        {[['tarjetas', LayoutGrid, 'Ver como tarjetas'], ['lista', List, 'Ver como lista']].map(([clave, Icono, texto]) => (
          <button key={clave} className="chip chip-icono" aria-pressed={vista === clave} aria-label={texto} title={texto}
            onClick={() => { setVista(clave); guardarVista(tipo, clave) }}><Icono size={16} /></button>
        ))}
      </div>

      {error ? <EstadoContenido error titulo={error.message} />
        : isLoading ? <EstadoContenido cargando titulo="Cargando…" />
          : documentos.length ? vista === 'lista' ? (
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
                    {documentos.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <b>{d.nombre}</b><br />
                          <span className="tag p">{plantillaDe(d.plantilla_documento)?.nombre ?? 'Plantilla'}</span>
                          {d.archivo && <> <span className="tag">Word</span></>}
                        </td>
                        <td><div className="row" style={{ gap: 8 }}><Avatar nombre={miembros.nombre(d.creado_por)} />{miembros.nombre(d.creado_por)}</div></td>
                        {tipo === 'minuta' && <td>{d.fecha_inicio ? fechaHora(d.fecha_inicio) : '—'}</td>}
                        <td>{fechaCorta(d.fecha_actualizacion ?? d.fecha_registro)}</td>
                        <td className="num">{d.vistos_por.length}</td>
                        <td className="num">{d.comentarios}</td>
                        <td className="num">
                          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                            <button className="btn sec chico" onClick={() => setViendo(d.id)}>Ver y comentar</button>
                            <button className="btn ghost chico" onClick={() => pdf(d)}>PDF</button>
                            {puedeEliminar(d) && (
                              <button className="btn ghost chico peligro-suave" aria-label={`Eliminar ${d.nombre}`} title="Eliminar"
                                disabled={eliminar.isPending} onClick={() => pedirEliminar(d)}><Trash2 size={14} /></button>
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
            <div className="mod-mosaicos llena desplaza">
              {documentos.map((d) => (
                <article className="card doc-mosaico" key={d.id}>
                  <div className="doc-mosaico-cab">
                    <i className="kpi-ico"><FileText size={20} /></i>
                    <span className="tag p">{plantillaDe(d.plantilla_documento)?.nombre ?? 'Plantilla'}</span>
                    {d.archivo && <span className="tag">Word</span>}
                  </div>
                  <h2>{d.nombre}</h2>
                  <p className="sub doc-mosaico-desc">
                    {d.fecha_inicio && <>Reunión: {fechaHora(d.fecha_inicio)}<br /></>}
                    {d.descripcion || 'Sin descripción'}
                  </p>
                  <div className="row doc-mosaico-autor">
                    <Avatar nombre={miembros.nombre(d.creado_por)} />
                    <span className="sub">
                      {miembros.nombre(d.creado_por)} ·{' '}
                      <span title="Visto por"><Eye size={14} /> {d.vistos_por.length}</span> · <span title="Comentarios"><MessageSquare size={14} /> {d.comentarios}</span>
                    </span>
                  </div>
                  <p className="sub doc-mosaico-fecha">Última actualización: {fechaCorta(d.fecha_actualizacion ?? d.fecha_registro)}</p>
                  <div className="row doc-mosaico-acciones">
                    <button className="btn sec" onClick={() => setViendo(d.id)}>Ver y comentar</button>
                    <button className="btn ghost" onClick={() => pdf(d)}>PDF</button>
                    {puedeEliminar(d) && (
                      <button className="btn ghost peligro-suave" aria-label={`Eliminar ${d.nombre}`} title="Eliminar"
                        disabled={eliminar.isPending} onClick={() => pedirEliminar(d)}><Trash2 size={16} /></button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : <EstadoContenido titulo={mios ? t.vacioMios : t.vacio} />}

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
