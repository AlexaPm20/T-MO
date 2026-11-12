// Librerías
import { LoaderCircle, Paperclip, X } from 'lucide-react'
import { useRef, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'
import { ARCHIVOS } from '../modulos/api'

// Componentes
import { IconoArchivo } from './VistaPrevia'

const TAMANO_MAXIMO = 10 * 1024 * 1024

// Evidencia como archivo (foto, PDF…; se sube al elegirlo y se guarda su URL) o como enlace. Llama onCambio(url) y
// onSubiendo(bool) para que el formulario espere a que termine la subida.
export default function CampoEvidencia({ valor, onCambio, onSubiendo, carpeta = 'evidencias', texto = 'Elige el ticket o la factura',
  invalido: marcas = {} }) {
  const [modo, setModo] = useState(valor && !valor.includes('/evidencias/') ? 'enlace' : 'archivo')
  const [archivo, setArchivo] = useState(null) // { nombre, estado: subiendo | listo | error, error }
  const [arrastrando, setArrastrando] = useState(false)
  const selector = useRef(null)

  const subir = (f) => {
    if (!f) return
    if (f.size > TAMANO_MAXIMO) { setArchivo({ nombre: f.name, estado: 'error', error: 'Pesa más de 10 MB' }); onCambio(''); return }
    setArchivo({ nombre: f.name, estado: 'subiendo' }); onSubiendo?.(true)
    const datos = new FormData()
    datos.append('archivo', f); datos.append('carpeta', carpeta)
    api(ARCHIVOS, { metodo: 'POST', datos })
      .then((r) => { setArchivo({ nombre: f.name, estado: 'listo' }); onCambio(r.url) })
      .catch((e) => { setArchivo({ nombre: f.name, estado: 'error', error: e.message }); onCambio('') })
      .finally(() => onSubiendo?.(false))
  }
  const quitar = () => { setArchivo(null); onCambio('') }
  const cambiarModo = (m) => { if (m !== modo) { setModo(m); quitar() } }

  return (
    <div className="evidencia">
      <div className="chips evidencia-modo" role="group" aria-label="Tipo de evidencia">
        <button type="button" className="chip chico" aria-pressed={modo === 'archivo'} onClick={() => cambiarModo('archivo')}>Archivo o foto</button>
        <button type="button" className="chip chico" aria-pressed={modo === 'enlace'} onClick={() => cambiarModo('enlace')}>Enlace</button>
      </div>
      {modo === 'enlace' ? (
        <input type="url" value={valor} placeholder="https://…" onChange={(e) => onCambio(e.target.value)} {...marcas} />
      ) : archivo ? (
        <div className={`evidencia-archivo ${archivo.estado}`}>
          {archivo.estado === 'subiendo' ? <span className="icono-archivo"><LoaderCircle className="gira" size={18} /></span>
            : <IconoArchivo archivo={{ nombre: archivo.nombre }} />}
          <span className="flex1 archivo-texto">
            <span className="archivo-nombre">{archivo.nombre}</span>
            <small>{archivo.estado === 'subiendo' ? 'Subiendo…' : archivo.estado === 'error' ? archivo.error : 'Listo'}</small>
          </span>
          <button type="button" className="btn-icono" aria-label={`Quitar ${archivo.nombre}`} onClick={quitar}><X size={16} /></button>
        </div>
      ) : (
        <button type="button" className={`evidencia-soltar${arrastrando ? ' arrastrando' : ''}`} onClick={() => selector.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setArrastrando(true) }} onDragLeave={() => setArrastrando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastrando(false); subir(e.dataTransfer.files?.[0]) }} aria-invalid={marcas['aria-invalid']}>
          <Paperclip size={18} /><span><b>{texto}</b><small>Foto, PDF o documento · máximo 10 MB · o arrástralo aquí</small></span>
        </button>
      )}
      <input ref={selector} type="file" hidden accept="image/*,.pdf,.doc,.docx,.xlsx,.xls" onChange={(e) => { subir(e.target.files[0]); e.target.value = '' }} />
    </div>
  )
}
