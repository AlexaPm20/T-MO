// Librerías
import { CircleAlert, FolderOpen, LoaderCircle } from 'lucide-react'

// Estado vacío, de carga o de error de una sección
export default function EstadoContenido({ cargando = false, error = false, titulo, descripcion, children }) {
  const Icono = cargando ? LoaderCircle : error ? CircleAlert : FolderOpen
  return <section className="estado-contenido llena" role={error ? 'alert' : 'status'} aria-live="polite" aria-busy={cargando}>
    <div className={`estado-contenido-icono${cargando ? ' girando' : ''}${error ? ' fallo' : ''}`}><Icono size={36} aria-hidden="true" /></div>
    {cargando ? <span className="oculto">{titulo || 'Cargando…'}</span> : <>
      <h2>{titulo}</h2>
      {descripcion && <p className="sub">{descripcion}</p>}
      {children && <div className="row envuelve">{children}</div>}
    </>}
  </section>
}
