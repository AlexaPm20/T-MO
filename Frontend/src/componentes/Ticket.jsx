// Librerías
import { Download, ExternalLink, Eye, Link2, X } from 'lucide-react'
import { useState } from 'react'
import { createPortal } from 'react-dom'

// Componentes
import { useCerrarConEscape } from './Modal'
import VistaPrevia, { IconoArchivo, tipoArchivo } from './VistaPrevia'

// Detalle con forma de ticket: encabezado con folio, partes separadas por un corte perforado y pie con código de
// barras. lado="derecha" lo despliega pegado a la derecha de la pantalla (en teléfono, centrado).
export default function Ticket({ marca, icono: Icono, folio, titulo, etiquetas, destacado, pie, leyenda, lado = 'centro', onCerrar, children }) {
  useCerrarConEscape(onCerrar)
  return createPortal(
    <div className={`modal${lado === 'derecha' ? ' ticket-derecha' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <article className="ticket" role="dialog" aria-modal="true" aria-label={`${marca} ${folio}: ${titulo}`}>
        <header className="ticket-parte ticket-cab">
          <div className="row entre">
            <span className="ticket-marca">{Icono && <Icono size={16} />} {marca}</span>
            <button className="ticket-cerrar" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
          </div>
          <span className="ticket-folio">#{folio}</span>
          <h2>{titulo}</h2>
          {destacado && <b className="ticket-destacado">{destacado}</b>}
          {etiquetas && <div className="row envuelve" style={{ gap: 6 }}>{etiquetas}</div>}
        </header>
        {children}
        <footer className="ticket-parte ticket-pie">
          {pie}
          <div className="ticket-codigo" aria-hidden="true" />
          <span className="ticket-folio-pie">{leyenda ?? folio}</span>
        </footer>
      </article>
    </div>,
    document.body,
  )
}

// Una parte del ticket (entre dos cortes), con título opcional
export function TicketParte({ titulo, children }) {
  return (
    <section className="ticket-parte ticket-medio">
      {titulo && <h3 className="ticket-sub">{titulo}</h3>}
      {children}
    </section>
  )
}

// Renglones de recibo: etiqueta ····· valor
export function Renglones({ filas }) {
  return (
    <dl className="ticket-renglones">
      {filas.map(([etiqueta, valor]) => (
        <div key={etiqueta}><dt>{etiqueta}</dt><i aria-hidden="true" /><dd>{valor}</dd></div>
      ))}
    </dl>
  )
}

// Nombre legible del archivo o la página a partir de su URL
function nombreDeUrl(url) {
  try {
    const u = new URL(url)
    const ultimo = decodeURIComponent(u.pathname.split('/').filter(Boolean).at(-1) ?? '')
    return { dominio: u.hostname.replace(/^www\./, ''), nombre: ultimo || u.hostname }
  } catch { return { dominio: '', nombre: url } }
}

// Evidencia: una imagen se ve en miniatura; PDF y Word con vista previa; un enlace, con su sitio
export function Evidencia({ url }) {
  const [viendo, setViendo] = useState(false)
  const tipo = tipoArchivo({ url })
  const { dominio, nombre } = nombreDeUrl(url)
  const archivo = { nombre: tipo === 'otro' || tipo === 'hoja' ? nombre : `Evidencia (${tipo === 'imagen' ? 'imagen' : tipo === 'pdf' ? 'PDF' : 'Word'})`, url }
  const vista = viendo && <VistaPrevia archivo={archivo} onCerrar={() => setViendo(false)} />

  if (tipo === 'imagen') {
    return (
      <>
        <button type="button" className="evidencia-miniatura" onClick={() => setViendo(true)} aria-label="Ver la imagen de evidencia">
          <img src={url} alt="Evidencia" loading="lazy" />
          <span><Eye size={15} /> Ver completa</span>
        </button>
        {vista}
      </>
    )
  }
  const esArchivo = tipo === 'pdf' || tipo === 'word'
  const subido = /\/(media|evidencias)\//.test(url) || dominio.endsWith('cloudinary.com')
  return (
    <div className="evidencia-tarjeta">
      {esArchivo || subido ? <IconoArchivo archivo={{ url }} size={20} /> : <span className="icono-archivo enlace"><Link2 size={20} /></span>}
      <span className="flex1 archivo-texto">
        <b className="archivo-nombre">{esArchivo ? archivo.nombre : subido ? nombre : dominio || 'Enlace'}</b>
        <small title={url}>{esArchivo || subido ? `Archivo adjunto${dominio ? ` · ${dominio}` : ''}` : url}</small>
      </span>
      {esArchivo && <button className="btn sec chico" onClick={() => setViendo(true)}><Eye size={14} /> Ver</button>}
      <a className="btn ghost chico" href={url} target="_blank" rel="noreferrer">
        {esArchivo || subido ? <><Download size={14} /> Descargar</> : <><ExternalLink size={14} /> Abrir enlace</>}
      </a>
      {vista}
    </div>
  )
}
