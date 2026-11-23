// Librerías
import { CircleAlert, FolderOpen, LoaderCircle } from 'lucide-react'

// Estado vacío, de carga o de error de una sección.
// icono: ícono propio para el estado vacío. compacto: versión chica para columnas, paneles y listas cortas (sin
// alto mínimo ni tarjeta). children: botones bajo el texto. pie: nota corta al final.
export default function EstadoContenido({ cargando = false, error = false, titulo, descripcion, icono, compacto = false,
  className = '', pie, children }) {
  const Icono = cargando ? LoaderCircle : error ? CircleAlert : icono || FolderOpen
  return <section className={`estado-contenido${compacto ? ' compacto' : ' llena'}${className ? ` ${className}` : ''}`}
    role={error ? 'alert' : 'status'} aria-live="polite" aria-busy={cargando}>
    <div className={`estado-contenido-icono${cargando ? ' girando' : ''}${error ? ' fallo' : ''}`}><Icono size={compacto ? 18 : 28} aria-hidden="true" /></div>
    {cargando ? <span className="oculto">{titulo || 'Cargando…'}</span> : <>
      {compacto ? <p className="estado-contenido-titulo">{titulo}</p> : <h2>{titulo}</h2>}
      {descripcion && <p className="sub">{descripcion}</p>}
      {children && <div className="row envuelve">{children}</div>}
      {pie && <p className="sub estado-contenido-pie">{pie}</p>}
    </>}
  </section>
}
