// Librerías
import { FileText, Link, Paperclip, Plus, Trash2, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'

// Componentes
import { aviso } from '../../componentes/aviso'

// URL con protocolo http o https
function urlWeb(valor) {
  try { return ['http:', 'https:'].includes(new URL(valor).protocol) } catch { return false }
}

// Pestaña «Archivos y enlaces» del formulario; los cambios se aplican al guardar el proyecto
export default function ArchivosProyecto({ existentes, pendientes, enlaces, onEnlacesChange, eliminados, onAgregar, onQuitar, onQuitarEnlace, onAlternarExistente, errorConsulta, cargando, disabled }) {
  const [error, setError] = useState('')
  useEffect(() => { if (errorConsulta) aviso(`No se pudieron consultar los archivos: ${errorConsulta.message}`) }, [errorConsulta])
  const fallar = (mensaje) => { setError(mensaje); aviso(mensaje) }
  const seleccionar = (e) => {
    const archivos = [...e.target.files]
    if (archivos.some((archivo) => archivo.size > 10 * 1024 * 1024)) {
      fallar('Cada archivo debe pesar como máximo 10 MB.')
      e.target.value = ''
      return
    }
    onAgregar(archivos.map((archivo) => ({ id: crypto.randomUUID(), nombre: archivo.name, archivo })))
    setError('')
    e.target.value = ''
  }
  const agregarFila = () => {
    const id = crypto.randomUUID()
    onEnlacesChange((prev) => [...prev, { id, nombre: '', url: '' }])
    requestAnimationFrame(() => document.getElementById(`${id}-nombre`)?.focus())
  }
  const cambiarEnlace = (id, campo, valor) => onEnlacesChange((prev) => prev.map((e) => e.id === id ? { ...e, [campo]: valor } : e))
  return <section className="proyecto-archivos" aria-label="Archivos y enlaces del proyecto">
    <div className="seccion-proyecto-cab"><Paperclip size={20} /><div><h3>Archivos y enlaces</h3><p>Documentos y enlaces de referencia para tu equipo.</p></div></div>
    <label className={`zona-archivos${disabled ? ' deshabilitada' : ''}`}>
      <Upload size={26} aria-hidden="true" /><b>Seleccionar archivos</b><span>Puedes elegir varios · Máximo 10 MB por archivo</span>
      <input className="oculto" type="file" multiple aria-label="Seleccionar archivos del proyecto" disabled={disabled} onChange={seleccionar} />
    </label>
    <div className="proyecto-enlaces-form">
      <div className="proyecto-enlaces-cab"><div><h4>Enlaces externos</h4><p className="ayuda-campo">Agrega tantos como necesites. Todos se guardan al guardar el proyecto.</p></div></div>
      <div className="proyecto-enlaces-filas">{enlaces.map((enlace, i) => <div className="proyecto-enlace-fila" key={enlace.id}>
        <div className="proyecto-enlace-numero"><Link size={16} /> Enlace {i + 1}{enlace.referenciaId && <span>Guardado</span>}</div>
        <div className="frm">
          <label htmlFor={`${enlace.id}-nombre`}>Nombre del enlace {i + 1}<input id={`${enlace.id}-nombre`} value={enlace.nombre} maxLength={200} disabled={disabled || Boolean(enlace.referenciaId)} onChange={(e) => cambiarEnlace(enlace.id, 'nombre', e.target.value)} placeholder="Ej. Carpeta compartida" /></label>
          <label htmlFor={`${enlace.id}-url`}>URL del enlace {i + 1}<input id={`${enlace.id}-url`} type="url" value={enlace.url} maxLength={500} disabled={disabled || Boolean(enlace.referenciaId)} onChange={(e) => cambiarEnlace(enlace.id, 'url', e.target.value)} placeholder="https://…" /></label>
          <button type="button" className="btn ghost chico" disabled={disabled} aria-label={`Quitar enlace ${i + 1}`} onClick={() => onQuitarEnlace(enlace.id, enlace.referenciaId)}><Trash2 size={16} /></button>
        </div>
      </div>)}</div>
      <button className="btn ghost chico" type="button" disabled={disabled} onClick={agregarFila}><Plus size={15} /> Agregar otro enlace</button>
    </div>
    {error && <p className="error">{error}</p>}
    {cargando && <p className="sub" role="status">Cargando archivos guardados…</p>}
    {errorConsulta && <p className="error">{errorConsulta.message}</p>}
    {!cargando && !errorConsulta && !existentes.length && !pendientes.length && !enlaces.some((e) => e.nombre.trim() || e.url.trim()) && <div className="archivos-vacio"><FileText size={24} /><p>Todavía no has agregado archivos.</p><small>Son opcionales. Puedes agregarlos ahora o al editar el proyecto.</small></div>}
    <div className="lista-archivos-proyecto">
      {existentes.map((archivo) => <div className={`archivo-proyecto-item${eliminados.includes(archivo.id) ? ' por-eliminar' : ''}`} key={`existente-${archivo.id}`}>
        {archivo.tipo === 'archivo' ? <FileText size={20} /> : <Link size={20} />}<div>{urlWeb(archivo.url) ? <a href={archivo.url} target="_blank" rel="noopener noreferrer">{archivo.nombre}</a> : <b>{archivo.nombre}</b>}<small>{eliminados.includes(archivo.id) ? 'Se quitará al guardar' : archivo.tipo === 'archivo' ? 'Archivo guardado' : 'Enlace externo guardado'}</small></div>
        <button type="button" className="btn ghost chico" disabled={disabled} onClick={() => onAlternarExistente(archivo.id)} aria-label={`${eliminados.includes(archivo.id) ? 'Conservar' : 'Quitar'} ${archivo.nombre}`}>{eliminados.includes(archivo.id) ? 'Deshacer' : <Trash2 size={16} />}</button>
      </div>)}
      {pendientes.map((archivo) => <div className="archivo-proyecto-item" key={archivo.id}>
        {archivo.archivo ? <FileText size={20} /> : <Link size={20} />}<div><b>{archivo.nombre}</b><small>{archivo.archivo ? `${Math.max(1, Math.round(archivo.archivo.size / 1024))} KB` : 'Enlace externo'} · {archivo.referenciaId ? 'Guardado' : 'Pendiente de guardar'}</small></div>
        <button type="button" className="btn ghost chico" aria-label={`Quitar ${archivo.nombre}`} disabled={disabled} onClick={() => onQuitar(archivo.id, archivo.referenciaId)}><Trash2 size={16} /></button>
      </div>)}
    </div>
    {(pendientes.length > 0 || eliminados.length > 0) && <p className="ayuda-campo">Los cambios en archivos se aplicarán al guardar el proyecto.</p>}
  </section>
}
