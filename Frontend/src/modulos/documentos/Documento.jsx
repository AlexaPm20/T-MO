import { limpiarHtml } from '../../utilidades/html'

// Hoja del documento; vacio=true muestra la plantilla
export default function Documento({ plantilla, nombre, meta, contenido = {}, vacio = false }) {
  return (
    <>
      <h3>{vacio ? plantilla?.nombre : nombre || <span className="vacio-campo">Título del documento</span>}</h3>
      <p className="sub">{meta}</p>
      <hr />
      {(plantilla?.campos ?? []).map((c) => (
        <div key={c.clave} style={{ marginBottom: 12 }}>
          <p><b>{c.etiqueta}</b></p>
          {vacio ? <span className="vacio-campo">Aquí se escribirá {c.etiqueta.toLowerCase()}…</span>
            : contenido[c.clave] ? <div dangerouslySetInnerHTML={{ __html: limpiarHtml(contenido[c.clave]) }} />
              : <span className="vacio-campo">—</span>}
        </div>
      ))}
    </>
  )
}
