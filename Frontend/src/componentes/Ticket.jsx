// Librerías
import { Archive, ArchiveRestore, Download, ExternalLink, Eye, Link2, X } from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'

// Componentes
import { useCerrarConEscape } from './Modal'
import { useEstable, useSalida } from './salida'
import VistaPrevia, { IconoArchivo, tipoArchivo } from './VistaPrevia'
import { rutaDe } from '../utilidades/word'
import { useArchivoLocal } from '../utilidades/cacheArchivos'
import Esqueleto from './Esqueleto'

// El visor de Word pesa: solo se carga cuando la evidencia es un .docx
const EditorWord = lazy(() => import('./EditorWord'))

// Detalle en forma de ticket que se abre a la derecha de la tabla, dentro del contenido (la tabla se hace a un lado):
// encabezado con el título y partes separadas por líneas punteadas. En teléfono ocupa la pantalla.
// Entra desde la derecha (en teléfono sube desde abajo); al cerrarse, su copia sale encima mientras la tabla se acomoda.
export default function Ticket({ marca, icono: Icono, titulo, etiquetas, destacado, pie, onCerrar, children }) {
  const cerrar = useEstable(onCerrar)
  const capa = useRef(null)
  useSalida(capa, { tipo: 'ticket', fijar: true })
  useCerrarConEscape(cerrar)
  const conMarca = Boolean(marca)
  return (
    <section className="ticket" aria-label={conMarca ? `${marca}: ${titulo}` : titulo} ref={capa}>
      <header className={`ticket-parte ticket-cab${conMarca ? '' : ' sin-marca'}`}>
        {conMarca && (
          <div className="row entre">
            <span className="ticket-marca">{Icono && <Icono size={16} />} {marca}</span>
            <button className="ticket-cerrar" onClick={cerrar} aria-label="Cerrar"><X size={18} /></button>
          </div>
        )}
        {!conMarca && <button className="ticket-cerrar" onClick={cerrar} aria-label="Cerrar"><X size={18} /></button>}
        <h2>{titulo}</h2>
        {destacado && <b className="ticket-destacado">{destacado}</b>}
        {etiquetas && <div className="ticket-etiquetas">{etiquetas}</div>}
      </header>
      <div className="ticket-cuerpo">
        {children}
        {pie && <footer className="ticket-parte ticket-pie">{pie}</footer>}
      </div>
    </section>
  )
}

// Botón de solo ícono para archivar (o desarchivar) lo que muestra el ticket
export function BotonArchivar({ archivado, cargando, onClick }) {
  const texto = archivado ? 'Desarchivar' : 'Archivar'
  return (
    <button type="button" className="btn-icono-ticket" onClick={onClick} disabled={cargando} aria-label={texto} title={texto}>
      {archivado ? <ArchiveRestore size={18} /> : <Archive size={18} />}
    </button>
  )
}

// Una parte del ticket (separada por una línea punteada), con título opcional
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
export function Evidencia({ url, grande = false }) {
  const [viendo, setViendo] = useState(false)
  const tipo = tipoArchivo({ url })
  const urlLocal = useArchivoLocal(url)
  const { dominio, nombre } = nombreDeUrl(url)
  const archivo = { nombre: tipo === 'otro' || tipo === 'hoja' ? nombre : `Evidencia (${tipo === 'imagen' ? 'imagen' : tipo === 'pdf' ? 'PDF' : 'Word'})`, url }
  const vista = viendo && <VistaPrevia archivo={archivo} onCerrar={() => setViendo(false)} />

  if (tipo === 'imagen') {
    return (
      <>
        <button type="button" className={`evidencia-miniatura${grande ? ' grande' : ''}`} onClick={() => setViendo(true)} aria-label="Ver la imagen de evidencia">
          <img src={urlLocal} alt="Evidencia" loading="lazy" onError={(e) => { e.currentTarget.parentElement.classList.add('rota') }} />
          <span><Eye size={15} /> Ver completa</span>
        </button>
        {vista}
      </>
    )
  }
  const esArchivo = ['pdf', 'word', 'hoja'].includes(tipo)
  // PDF y Word: vista previa dentro del ticket, como las imágenes, con su botón «Ver completo»
  if ((tipo === 'pdf' || tipo === 'word') && grande) {
    return (
      <>
        <div className="evidencia-documento">
          <div className="evidencia-hoja" aria-hidden="true">
            {tipo === 'pdf' ? <iframe src={`${rutaDe(urlLocal)}#toolbar=0&navpanes=0&view=FitH`} title="Vista previa de la evidencia" tabIndex={-1} />
              : <Suspense fallback={<Esqueleto forma="detalle" className="esq-en-panel" etiqueta="Cargando vista previa" />}><EditorWord documento={urlLocal} soloLectura /></Suspense>}
          </div>
          <button type="button" className="evidencia-documento-capa" onClick={() => setViendo(true)} aria-label="Ver la evidencia completa">
            <span><Eye size={15} /> Ver completo</span>
          </button>
        </div>
        <div className="evidencia-documento-pie">
          <IconoArchivo archivo={{ url }} size={16} /><b className="flex1">{archivo.nombre}</b>
          <a className="btn ghost chico" href={url} target="_blank" rel="noreferrer"><Download size={16} /> Descargar</a>
        </div>
        {vista}
      </>
    )
  }
  const subido = /\/(media|evidencias)\//.test(url) || dominio.endsWith('cloudinary.com')
  return (
    <div className="evidencia-tarjeta">
      {esArchivo || subido ? <IconoArchivo archivo={{ url }} size={20} /> : <span className="icono-archivo enlace"><Link2 size={20} /></span>}
      <span className="flex1 archivo-texto">
        <b className="archivo-nombre">{esArchivo ? archivo.nombre : subido ? nombre : dominio || 'Enlace'}</b>
        <small title={url}>{esArchivo || subido ? `Archivo adjunto${dominio ? `, ${dominio}` : ''}` : url}</small>
      </span>
      {esArchivo && <button className="btn sec chico" onClick={() => setViendo(true)}><Eye size={16} /> Ver</button>}
      <a className="btn ghost chico" href={url} target="_blank" rel="noreferrer">
        {esArchivo || subido ? <><Download size={16} /> Descargar</> : <><ExternalLink size={14} /> Abrir enlace</>}
      </a>
      {vista}
    </div>
  )
}
