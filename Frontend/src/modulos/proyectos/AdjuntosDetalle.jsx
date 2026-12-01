// Librerías
import { useMutation, useQuery } from '@tanstack/react-query'
import { Download, ExternalLink, Eye, FileText, Link, LoaderCircle, Paperclip } from 'lucide-react'
import { useEffect, useState } from 'react'

// Conexión con el backend (API)
import { api, descargar } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ARCHIVOS_DEL_PROYECTO, DESCARGAR_ARCHIVO_PROYECTO } from '../api'

// Componentes
import { aviso } from '../../componentes/aviso'
import Esqueleto from '../../componentes/Esqueleto'
import VistaPrevia, { tieneVistaPrevia } from '../../componentes/VistaPrevia'
import { useAparece } from '../../componentes/cargaSuave'

// URL con protocolo http o https
function urlWeb(valor) {
  try { return ['http:', 'https:'].includes(new URL(valor).protocol) } catch { return false }
}

// Archivos y enlaces en el detalle del proyecto
export default function AdjuntosDetalle({ proyectoId }) {
  const consulta = useQuery({ queryKey: ['archivos-proyecto', proyectoId], queryFn: () => api(ARCHIVOS_DEL_PROYECTO(proyectoId)), retry: false })
  const descarga = useMutation({ mutationFn: (archivo) => descargar(DESCARGAR_ARCHIVO_PROYECTO(archivo.id), archivo.nombre), onError: (e) => aviso(`No se pudo descargar el archivo: ${e.message}`) })
  const [viendo, setViendo] = useState(null)
  useEffect(() => { if (consulta.error) aviso(`No se pudieron consultar los adjuntos: ${consulta.error.message}`) }, [consulta.error])
  const entrada = useAparece(consulta.isPending)
  // Mientras consulta: la misma sección con su título y renglones grises en lugar de la lista
  if (consulta.isPending) return <section className="proyecto-detalle-seccion pd-adjuntos" aria-busy="true"><h3><Paperclip size={18} /> Archivos y enlaces</h3><Esqueleto forma="lista" filas={2} etiqueta="Consultando archivos y enlaces" /></section>
  if (consulta.isError) return <section className="proyecto-detalle-seccion pd-adjuntos"><h3><Paperclip size={18} /> Archivos y enlaces</h3><p className="sub">No se pudieron cargar los adjuntos.</p><button className="btn ghost chico" onClick={() => consulta.refetch()}>Reintentar</button></section>
  const adjuntos = consulta.data || []
  return <section className="proyecto-detalle-seccion pd-adjuntos" aria-label="Archivos y enlaces">
    <h3><Paperclip size={18} /> Archivos y enlaces <span className="adjuntos-detalle-total">{adjuntos.length}</span></h3>
    {!adjuntos.length && <p className="sub">Este proyecto todavía no tiene archivos ni enlaces.</p>}
    <div className={`adjuntos-detalle-lista escalonada ${entrada}`}>{adjuntos.map((archivo) => <div className="adjunto-detalle" key={archivo.id}>
      <div className={`adjunto-detalle-icono ${archivo.tipo === 'archivo' ? '' : 'es-enlace'}`}>{archivo.tipo === 'archivo' ? <FileText size={21} /> : <Link size={21} />}</div>
      <div className="adjunto-detalle-texto"><b>{archivo.nombre}</b><small>{archivo.tipo === 'archivo' ? 'Archivo adjunto' : 'Enlace externo'}</small></div>
      {archivo.tipo === 'archivo' ? <div className="adjunto-detalle-acciones">
        {tieneVistaPrevia(archivo) && <button type="button" className="btn sec chico" onClick={() => setViendo(archivo)} aria-label={`Ver ${archivo.nombre}`}><Eye size={16} /> Ver</button>}
        <button type="button" className="btn ghost chico" disabled={descarga.isPending} aria-busy={descarga.isPending} onClick={() => descarga.mutate(archivo)} aria-label={`Descargar ${archivo.nombre}`}>
          {descarga.isPending && descarga.variables?.id === archivo.id ? <LoaderCircle className="giro" size={16} /> : <Download size={16} />} Descargar
        </button>
      </div> : urlWeb(archivo.url) ? <a className="btn ghost chico" href={archivo.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir enlace ${archivo.nombre}`}><ExternalLink size={16} /> Abrir enlace</a> : <small className="error">Enlace no válido</small>}
    </div>)}</div>
    {viendo && <VistaPrevia archivo={viendo} onCerrar={() => setViendo(null)} />}
  </section>
}
