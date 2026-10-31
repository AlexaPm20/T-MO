// Librerías
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Eye, MessageSquare } from 'lucide-react'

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
import Encabezado from '../../componentes/Encabezado'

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

// Reportes o minutas del proyecto activo
export default function DocumentosPage({ tipo }) {
  const t = TIPOS[tipo]
  const { usuario } = useSesion()
  const { proyecto } = useProyectoActivo()
  const cliente = useQueryClient()
  const [mios, setMios] = useState(false)
  const [editando, setEditando] = useState(null) // null = lista; {} = nuevo; documento = editar
  const [viendo, setViendo] = useState(null)
  const [plantillasAbiertas, setPlantillasAbiertas] = useState(false)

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

  const nuevo = () => {
    if (!plantillas.length) return aviso(usuario.rol === 'lider' ? t.sinPlantilla : 'No hay plantillas disponibles')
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
        {usuario.rol === 'lider' && <button className="btn sec" onClick={() => setPlantillasAbiertas(true)}>Plantillas</button>}
        <button className="btn" onClick={nuevo}>{t.nuevo}</button>
      </Encabezado>

      <div className="chips">
        <button className="chip" aria-pressed={!mios} onClick={() => setMios(false)}>Todo el equipo</button>
        <button className="chip" aria-pressed={mios} onClick={() => setMios(true)}>{t.mios}</button>
      </div>

      {error ? <div className="card error">{error.message}</div>
        : isLoading ? <div className="card vacio">Cargando…</div>
          : documentos.length ? (
            <div className="grid g3 llena desplaza">
              {documentos.map((d) => (
                <div className="card" key={d.id}>
                  <span className="tag p">{plantillaDe(d.plantilla_documento)?.nombre ?? 'Plantilla'}</span>
                  {d.archivo && <> <span className="tag">Word</span></>}
                  <h2 style={{ margin: '12px 0 4px' }}>{d.nombre}</h2>
                  <p className="sub" style={{ marginBottom: 10 }}>
                    {d.fecha_inicio && <>Reunión: {fechaHora(d.fecha_inicio)}<br /></>}
                    {d.descripcion || 'Sin descripción'}
                  </p>
                  <div className="row" style={{ gap: 8 }}>
                    <Avatar nombre={miembros.nombre(d.creado_por)} />
                    <span className="sub">
                      {miembros.nombre(d.creado_por)} · {fechaCorta(d.fecha_registro)} ·{' '}
                      <span title="Visto por"><Eye size={14} /> {d.vistos_por.length}</span> · <span title="Comentarios"><MessageSquare size={14} /> {d.comentarios}</span>
                    </span>
                  </div>
                  <div className="row" style={{ gap: 8, marginTop: 16 }}>
                    <button className="btn sec" onClick={() => setViendo(d.id)}>Ver y comentar</button>
                    <button className="btn ghost" onClick={() => pdf(d)}>PDF</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="card vacio">
              {mios ? t.vacioMios : t.vacio}
              <br /><br /><button className="btn" onClick={nuevo}>Crear el primero</button>
            </div>
          )}

      {viendo && (
        <VerDocumento tipo={tipo} id={viendo} plantillaDe={plantillaDe} meta={meta} nombre={miembros.nombre} onPdf={pdf}
          onEditar={(d) => { setViendo(null); setEditando(d) }} onCambio={refrescar} onCerrar={() => setViendo(null)} />
      )}
      {plantillasAbiertas && (
        <Plantillas tipo={tipo} plantillas={plantillas} equipos={equipos} onCerrar={() => setPlantillasAbiertas(false)} />
      )}
    </>
  )
}
