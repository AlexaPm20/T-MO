import { useMutation, useQuery } from '@tanstack/react-query'
import { Download, ExternalLink, FileText, Link, LoaderCircle, Paperclip } from 'lucide-react'
import { useEffect } from 'react'
import { aviso } from '../../componentes/aviso'
import { api, descargar } from '../../conexion/cliente'
import { ARCHIVOS_DEL_PROYECTO, DESCARGAR_ARCHIVO_PROYECTO } from '../api'

function urlWeb(valor) {
  try { return ['http:', 'https:'].includes(new URL(valor).protocol) } catch { return false }
}

export default function AdjuntosDetalle({ proyectoId }) {
  const consulta = useQuery({ queryKey: ['archivos-proyecto', proyectoId], queryFn: () => api(ARCHIVOS_DEL_PROYECTO(proyectoId)), retry: false })
  const descarga = useMutation({ mutationFn: (archivo) => descargar(DESCARGAR_ARCHIVO_PROYECTO(archivo.id), archivo.nombre), onError: (e) => aviso.error(`No se pudo descargar el archivo: ${e.message}`) })
  useEffect(() => { if (consulta.error) aviso.error(`No se pudieron consultar los adjuntos: ${consulta.error.message}`) }, [consulta.error])
  if (consulta.isPending) return <p className="adjuntos-detalle-cargando" role="status"><LoaderCircle className="giro" size={17} /> Consultando archivos y enlaces…</p>
  if (consulta.isError) return <section className="proyecto-detalle-seccion"><h3><Paperclip size={18} /> Archivos y enlaces</h3><p className="sub">No se pudieron cargar los adjuntos.</p><button className="btn ghost chico" onClick={() => consulta.refetch()}>Reintentar</button></section>
  const adjuntos = consulta.data || []
  if (!adjuntos.length) return null
  return <section className="proyecto-detalle-seccion" aria-label="Archivos y enlaces">
    <h3><Paperclip size={18} /> Archivos y enlaces <span className="adjuntos-detalle-total">{adjuntos.length}</span></h3>
    <div className="adjuntos-detalle-lista">{adjuntos.map((archivo) => <div className="adjunto-detalle" key={archivo.id}>
      <div className={`adjunto-detalle-icono ${archivo.tipo === 'archivo' ? '' : 'es-enlace'}`}>{archivo.tipo === 'archivo' ? <FileText size={21} /> : <Link size={21} />}</div>
      <div className="adjunto-detalle-texto"><b>{archivo.nombre}</b><small>{archivo.tipo === 'archivo' ? 'Archivo adjunto' : 'Enlace externo'}</small></div>
      {archivo.tipo === 'archivo' ? <button type="button" className="btn ghost chico" disabled={descarga.isPending} onClick={() => descarga.mutate(archivo)} aria-label={`Descargar ${archivo.nombre}`}>
        {descarga.isPending && descarga.variables?.id === archivo.id ? <LoaderCircle className="giro" size={16} /> : <Download size={16} />} Descargar
      </button> : urlWeb(archivo.url) ? <a className="btn ghost chico" href={archivo.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir enlace ${archivo.nombre}`}><ExternalLink size={16} /> Abrir enlace</a> : <small className="error">Enlace no válido</small>}
    </div>)}</div>
  </section>
}
