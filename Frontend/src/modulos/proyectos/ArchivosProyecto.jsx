// Librerías
import { Link, Plus, Trash2, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

// Componentes
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import { iconoDe } from '../../componentes/VistaPrevia'
import { clasePresencia, useListaPresente } from '../presenciaLista'

// URL con protocolo http o https
function urlWeb(valor) {
  try { return ['http:', 'https:'].includes(new URL(valor).protocol) } catch { return false }
}

// Pestaña «Archivos y enlaces» del formulario; los cambios se aplican al guardar el proyecto

// Ícono suelto (sin caja) según el tipo: PDF y Word con su sigla, como en el resto de la app
function IconoFila({ archivo }) {
  const Icono = iconoDe(archivo)
  return <Icono size={20} />
}
export default function ArchivosProyecto({ existentes, pendientes, enlaces, onEnlacesChange, eliminados, onAgregar, onQuitar, onQuitarEnlace, onAlternarExistente, errorConsulta, cargando, disabled }) {
  const [error, setError] = useState('')
  const [arrastrando, setArrastrando] = useState(false)
  const selector = useRef(null)
  useEffect(() => { if (errorConsulta) aviso(`No se pudieron consultar los archivos: ${errorConsulta.message}`) }, [errorConsulta])
  const fallar = (mensaje) => { setError(mensaje); aviso(mensaje) }
  // Los archivos llegan del selector o al soltarlos sobre la zona
  const seleccionar = (archivos) => {
    if (!archivos.length) return
    if (archivos.some((archivo) => archivo.size > 10 * 1024 * 1024)) {
      fallar('Cada archivo debe pesar como máximo 10 MB.')
      return
    }
    onAgregar(archivos.map((archivo) => ({ id: crypto.randomUUID(), nombre: archivo.name, archivo })))
    setError('')
  }
  const agregarFila = () => {
    const id = crypto.randomUUID()
    onEnlacesChange((prev) => [...prev, { id, nombre: '', url: '' }])
    requestAnimationFrame(() => document.getElementById(`${id}-nombre`)?.focus())
  }
  // Lo que ya está en el servidor se borra al guardar: pide confirmación. Lo que aún no se guarda se quita sin preguntar
  const confirmarQuitar = (nombre) => confirmar({ titulo: 'Quitar del proyecto', aceptar: 'Quitar', peligro: true,
    mensaje: `«${nombre || 'Este enlace'}» se eliminará del proyecto al guardar.` })
  const quitarEnlace = async (enlace) => {
    if (enlace.referenciaId && !await confirmarQuitar(enlace.nombre)) return
    onQuitarEnlace(enlace.id, enlace.referenciaId)
  }
  const quitarPendiente = async (archivo) => {
    if (archivo.referenciaId && !await confirmarQuitar(archivo.nombre)) return
    onQuitar(archivo.id, archivo.referenciaId)
  }
  const alternarExistente = async (archivo) => {
    if (!eliminados.includes(archivo.id) && !await confirmarQuitar(archivo.nombre)) return
    onAlternarExistente(archivo.id)
  }
  const filasEnlace = useListaPresente(enlaces)
  const archivos = useListaPresente([...existentes.map((a) => ({ ...a, existente: true })), ...pendientes],
    (a) => (a.existente ? `existente-${a.id}` : a.id))
  const cambiarEnlace = (id, campo, valor) => onEnlacesChange((prev) => prev.map((e) => e.id === id ? { ...e, [campo]: valor } : e))
  return <section className="proyecto-archivos" aria-label="Archivos y enlaces del proyecto">
    {/* Zona punteada de una línea (como en Plantillas) para que la pestaña quepa sin desplazarse */}
    <button type="button" className={`evidencia-soltar${arrastrando ? ' arrastrando' : ''}`} disabled={disabled} onClick={() => selector.current?.click()}
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setArrastrando(true) }} onDragLeave={() => setArrastrando(false)}
      onDrop={(e) => { e.preventDefault(); setArrastrando(false); if (!disabled) seleccionar([...(e.dataTransfer.files ?? [])]) }}>
      <Upload size={18} aria-hidden="true" /><span><b>Seleccionar archivos</b><small>Documentos de referencia para tu equipo. Puedes elegir varios, máximo 10 MB cada uno, o arrastrarlos aquí.</small></span>
    </button>
    <input ref={selector} type="file" multiple hidden aria-label="Seleccionar archivos del proyecto" disabled={disabled}
      onChange={(e) => { seleccionar([...e.target.files]); e.target.value = '' }} />
    <div className="proyecto-enlaces-form">
      <div className="proyecto-enlaces-cab"><h4><Link size={15} /> Enlaces externos</h4><span className="ayuda-campo">Se guardan al guardar el proyecto</span></div>
      <div className="proyecto-enlaces-filas">{filasEnlace.map(({ item: enlace, clave, ...presencia }, i) => <div className={`proyecto-enlace-fila${clasePresencia(presencia)}`} key={clave}>
        <div className="frm">
          <label htmlFor={`${enlace.id}-nombre`}><span className="oculto">Nombre del enlace {i + 1}</span><input id={`${enlace.id}-nombre`} value={enlace.nombre} maxLength={200} disabled={disabled || Boolean(enlace.referenciaId)} onChange={(e) => cambiarEnlace(enlace.id, 'nombre', e.target.value)} placeholder={enlace.referenciaId ? 'Guardado' : 'Nombre, ej. Carpeta compartida'} /></label>
          <label htmlFor={`${enlace.id}-url`}><span className="oculto">URL del enlace {i + 1}</span><input id={`${enlace.id}-url`} type="url" value={enlace.url} maxLength={500} disabled={disabled || Boolean(enlace.referenciaId)} onChange={(e) => cambiarEnlace(enlace.id, 'url', e.target.value)} placeholder="https://…" /></label>
          <button type="button" className="btn ghost chico" disabled={disabled} aria-label={`Quitar enlace ${i + 1}`} onClick={() => quitarEnlace(enlace)}>{enlace.referenciaId ? <Trash2 size={16} /> : <X size={16} />}</button>
        </div>
      </div>)}</div>
      <button className="btn ghost chico" type="button" disabled={disabled} onClick={agregarFila}><Plus size={16} /> Agregar otro enlace</button>
    </div>
    {error && <p className="error mensaje-entra">{error}</p>}
    {cargando && <Esqueleto forma="lista" filas={2} etiqueta="Cargando archivos guardados" />}
    {errorConsulta && <EstadoContenido error compacto titulo="No se pudieron cargar los archivos"
      descripcion="Revisa tu conexión y vuelve a intentarlo." />}
    <div className="lista-archivos-proyecto">
      {archivos.map(({ item: archivo, clave, ...presencia }) => archivo.existente ? <div className={`archivo-proyecto-item${eliminados.includes(archivo.id) ? ' por-eliminar' : ''}${clasePresencia(presencia)}`} key={clave}>
        <IconoFila archivo={archivo} /><div>{urlWeb(archivo.url) ? <a href={archivo.url} target="_blank" rel="noopener noreferrer">{archivo.nombre}</a> : <b>{archivo.nombre}</b>}<small>{eliminados.includes(archivo.id) ? 'Se quitará al guardar' : archivo.tipo === 'archivo' ? 'Archivo guardado' : 'Enlace externo guardado'}</small></div>
        <button type="button" className="btn ghost chico" disabled={disabled} onClick={() => alternarExistente(archivo)} aria-label={`${eliminados.includes(archivo.id) ? 'Conservar' : 'Quitar'} ${archivo.nombre}`}>{eliminados.includes(archivo.id) ? 'Deshacer' : <Trash2 size={16} />}</button>
      </div> : <div className={`archivo-proyecto-item${clasePresencia(presencia)}`} key={clave}>
        <IconoFila archivo={{ nombre: archivo.nombre, tipo: archivo.archivo ? 'archivo' : 'enlace' }} /><div><b>{archivo.nombre}</b><small>{archivo.archivo ? `${Math.max(1, Math.round(archivo.archivo.size / 1024))} KB` : 'Enlace externo'}, {archivo.referenciaId ? 'guardado' : 'pendiente de guardar'}</small></div>
        <button type="button" className="btn ghost chico" aria-label={`Quitar ${archivo.nombre}`} disabled={disabled} onClick={() => quitarPendiente(archivo)}>{archivo.referenciaId ? <Trash2 size={16} /> : <X size={16} />}</button>
      </div>)}
    </div>
    {(pendientes.length > 0 || eliminados.length > 0) && <p className="ayuda-campo aparece">Los cambios en archivos se aplicarán al guardar el proyecto.</p>}
  </section>
}
