import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, LoaderCircle, Paperclip } from 'lucide-react'
import { useRef, useState } from 'react'
import CampoMoneda from '../../componentes/CampoMoneda'
import EditorTiny from '../../componentes/EditorTiny'
import Modal from '../../componentes/Modal'
import { aviso } from '../../componentes/aviso'
import { api } from '../../conexion/cliente'
import { hoyIso } from '../../utilidades/formato'
import { textoDe } from '../../utilidades/html'
import { ARCHIVOS_DEL_PROYECTO, ARCHIVOS_PROYECTO, ARCHIVO_PROYECTO, PROYECTO, PROYECTOS } from '../api'
import ArchivosProyecto from './ArchivosProyecto'
import { htmlProyecto } from './texto'

const ESTADOS = { pendiente: 'Pendiente', en_proceso: 'En proceso', en_pausa: 'En pausa', completado: 'Completado', cancelado: 'Cancelado' }
const PRIORIDADES = { baja: 'Baja', media: 'Media', alta: 'Alta', urgente: 'Urgente' }

export default function FormProyecto({ proyecto, onCerrar, onGuardado }) {
  const cliente = useQueryClient()
  const [v, setV] = useState({ nombre: '', archivado: false, prioridad: 'media', estado: 'pendiente', presupuesto: '0.00', fecha_fin: '', ...proyecto,
    objetivos: htmlProyecto(proyecto.objetivos), descripcion: htmlProyecto(proyecto.descripcion) })
  const [tab, setTab] = useState('informacion')
  const [pendientes, setPendientes] = useState([])
  const [enlaces, setEnlaces] = useState(() => [{ id: crypto.randomUUID(), nombre: '', url: '' }])
  const [eliminados, setEliminados] = useState([])
  const [disponibles, setDisponibles] = useState({ objetivos: false, descripcion: false })
  const [error, setError] = useState('')
  const [reintentarGuardado, setReintentarGuardado] = useState(false)
  const [paso, setPaso] = useState('')
  const idGuardado = useRef(proyecto.id)
  const infoGuardada = useRef(false)
  const progreso = useRef({ subidas: new Map(), registradas: new Set(), borradas: new Set() })
  const archivos = useQuery({ queryKey: ['archivos-proyecto', proyecto.id], queryFn: () => api(ARCHIVOS_DEL_PROYECTO(proyecto.id)), enabled: Boolean(proyecto.id), retry: false })
  const cambiar = (campo) => (e) => setV((prev) => ({ ...prev, [campo]: e.target.value }))
  const actualizarCache = (p) => cliente.setQueryData(['proyectos'], (anteriores = []) => [...anteriores.filter((item) => item.id !== p.id), p].sort((a, b) => a.id - b.id))
  const guardar = useMutation({
    mutationFn: async ({ adjuntos }) => {
      infoGuardada.current = false
      setPaso('Guardando información del proyecto…')
      const p = await api(idGuardado.current ? PROYECTO(idGuardado.current) : PROYECTOS, {
        metodo: idGuardado.current ? 'PATCH' : 'POST',
        datos: { nombre: v.nombre.trim(), objetivos: v.objetivos, descripcion: v.descripcion, prioridad: v.prioridad, presupuesto: v.presupuesto, fecha_fin: v.fecha_fin || null,
          ...(proyecto.id ? { estado: v.estado, archivado: v.archivado } : {}) },
      })
      idGuardado.current = p.id
      infoGuardada.current = true
      actualizarCache(p)
      for (let i = 0; i < adjuntos.length; i++) {
        const adjunto = adjuntos[i]
        if (progreso.current.registradas.has(adjunto.id)) continue
        setPaso(`Guardando adjunto ${i + 1} de ${adjuntos.length}…`)
        let url = progreso.current.subidas.get(adjunto.id) || adjunto.url
        if (adjunto.archivo && !url) {
          const datos = new FormData()
          datos.append('archivo', adjunto.archivo); datos.append('carpeta', 'proyectos')
          url = (await api('archivos/', { metodo: 'POST', datos })).url
          progreso.current.subidas.set(adjunto.id, url)
        }
        const referencia = await api(ARCHIVOS_PROYECTO, { metodo: 'POST', datos: { nombre: adjunto.nombre, tipo: adjunto.archivo ? 'archivo' : 'enlace', url, proyecto: p.id } })
        progreso.current.registradas.add(adjunto.id)
        setPendientes((prev) => prev.map((item) => item.id === adjunto.id ? { ...item, referenciaId: referencia.id } : item))
        setEnlaces((prev) => prev.map((item) => item.id === adjunto.id ? { ...item, referenciaId: referencia.id } : item))
      }
      for (const id of eliminados) {
        if (progreso.current.borradas.has(id)) continue
        setPaso('Actualizando archivos del proyecto…')
        await api(ARCHIVO_PROYECTO(id), { metodo: 'DELETE' })
        progreso.current.borradas.add(id)
      }
      cliente.invalidateQueries({ queryKey: ['archivos-proyecto', p.id] })
      return p
    },
    onSuccess: (p) => { aviso.success(proyecto.id ? 'Proyecto actualizado correctamente.' : 'Proyecto creado correctamente.'); onGuardado(p) },
    onError: (e) => {
      const mensaje = infoGuardada.current ? `La información del proyecto se guardó, pero no se completaron los archivos: ${e.message}. Puedes volver a guardar para continuar.` : e.message
      setReintentarGuardado(infoGuardada.current); setError(mensaje); aviso.error(mensaje)
      setTab(infoGuardada.current ? 'archivos' : 'informacion')
    },
    onSettled: () => setPaso(''),
  })
  const cerrar = () => {
    if (guardar.isPending) return
    if (idGuardado.current && !proyecto.id && guardar.isError && !window.confirm('El proyecto ya fue creado. ¿Cerrar y continuar con los archivos al editarlo?')) return
    onCerrar()
  }
  const enviar = (e) => {
    e.preventDefault(); setError('')
    const fallar = (mensaje, foco) => {
      setError(mensaje); aviso.error(mensaje); setTab('informacion')
      requestAnimationFrame(() => {
        if (foco === 'objetivos') window.tinymce?.get('proyecto-objetivos')?.focus()
        else document.getElementById(foco)?.focus()
      })
    }
    const faltantes = []
    if (!v.nombre.trim()) faltantes.push('nombre del proyecto')
    if (!textoDe(v.objetivos).replace(/\u00a0/g, ' ').trim()) faltantes.push('objetivos')
    if (faltantes.length) return fallar(`Falta completar: ${faltantes.join(' y ')}.`, !v.nombre.trim() ? 'proyecto-nombre' : 'objetivos')
    if (!disponibles.objetivos || !disponibles.descripcion) return fallar('Espera a que estén disponibles los editores.', 'objetivos')
    if (!/^\d+(\.\d{1,2})?$/.test(v.presupuesto)) return fallar('Escribe un presupuesto válido con hasta dos decimales.', 'proyecto-presupuesto')
    if (v.fecha_fin && v.fecha_fin < (proyecto.fecha_inicio || hoyIso())) return fallar('El fin estimado no puede ser anterior a la fecha de creación.', 'proyecto-fin')
    const nuevosEnlaces = []
    for (let i = 0; i < enlaces.length; i++) {
      const enlace = enlaces[i]
      if (!enlace.nombre.trim() && !enlace.url.trim()) continue
      let mensaje = ''
      if (!enlace.nombre.trim()) mensaje = `Enlace ${i + 1}: agrega un nombre.`
      else {
        try { if (!['http:', 'https:'].includes(new URL(enlace.url).protocol)) throw new Error() }
        catch { mensaje = `Enlace ${i + 1}: escribe una URL válida que empiece con http:// o https://.` }
      }
      if (mensaje) {
        setError(mensaje); aviso.error(mensaje); setTab('archivos')
        requestAnimationFrame(() => document.getElementById(`${enlace.id}-${!enlace.nombre.trim() ? 'nombre' : 'url'}`)?.focus())
        return
      }
      nuevosEnlaces.push({ ...enlace, nombre: enlace.nombre.trim(), url: enlace.url.trim() })
    }
    guardar.mutate({ adjuntos: [...pendientes, ...nuevosEnlaces] })
  }
  const cantidad = (archivos.data || []).filter((archivo) => !eliminados.includes(archivo.id)).length + pendientes.length + enlaces.filter((e) => e.nombre.trim() || e.url.trim()).length
  return <Modal titulo={proyecto.id ? 'Editar proyecto' : 'Crear proyecto'} ancho={960} className="proyecto-modal" onCerrar={cerrar}>
    <div className="proyecto-form-sub">{proyecto.id ? 'Actualiza la información y los recursos de tu proyecto.' : 'Define los objetivos y agrega los recursos que necesitará tu equipo.'}</div>
    <form className="proyecto-form" onSubmit={enviar} noValidate>
      <div className="proyecto-tabs" role="tablist" aria-label="Secciones del proyecto">
        <button type="button" id="tab-informacion" role="tab" aria-selected={tab === 'informacion'} aria-controls="panel-informacion" onClick={() => setTab('informacion')}><FileText size={17} /> Información general</button>
        <button type="button" id="tab-archivos" role="tab" aria-selected={tab === 'archivos'} aria-controls="panel-archivos" onClick={() => setTab('archivos')}><Paperclip size={17} /> Archivos y enlaces <span>{cantidad}</span></button>
      </div>
      <div className="proyecto-modal-cuerpo">
        {error && <p className="proyecto-form-error">{error}</p>}
        <div role="tabpanel" id="panel-informacion" aria-labelledby="tab-informacion" hidden={tab !== 'informacion'}>
          <fieldset disabled={guardar.isPending} className="proyecto-fieldset"><div className="frm proyecto-form-campos">
            <label className="w">Nombre del proyecto *<input id="proyecto-nombre" required maxLength={150} value={v.nombre} onChange={cambiar('nombre')} placeholder="Ej. Plataforma de colaboración" autoFocus /></label>
            <div className="w"><EditorTiny id="proyecto-objetivos" etiqueta="Objetivos *" valor={v.objetivos} onChange={(valor) => setV((prev) => ({ ...prev, objetivos: valor }))} onDisponible={(listo) => setDisponibles((prev) => ({ ...prev, objetivos: listo }))} disabled={guardar.isPending} /></div>
            <div className="w"><EditorTiny id="proyecto-descripcion" etiqueta="Descripción" valor={v.descripcion} onChange={(valor) => setV((prev) => ({ ...prev, descripcion: valor }))} onDisponible={(listo) => setDisponibles((prev) => ({ ...prev, descripcion: listo }))} disabled={guardar.isPending} /></div>
            <label>Fin estimado<input id="proyecto-fin" type="date" min={proyecto.fecha_inicio || hoyIso()} value={v.fecha_fin ?? ''} onChange={cambiar('fecha_fin')} /></label>
            <label>Prioridad<select value={v.prioridad} onChange={cambiar('prioridad')}>{Object.entries(PRIORIDADES).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}</select></label>
            <label htmlFor="proyecto-presupuesto">Presupuesto (MXN)<CampoMoneda id="proyecto-presupuesto" valor={v.presupuesto} onChange={(valor) => setV((prev) => ({ ...prev, presupuesto: valor }))} /></label>
            {proyecto.id && <label>Estado<select value={v.estado} onChange={cambiar('estado')}>{Object.entries(ESTADOS).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}</select></label>}
            {proyecto.id && <label className="w control-check"><input type="checkbox" checked={v.archivado} onChange={(e) => setV((prev) => ({ ...prev, archivado: e.target.checked }))} /> Archivar proyecto (conservar su historial)</label>}
          </div></fieldset>
          {!proyecto.id && <p className="proyecto-form-nota">La fecha de creación se registra automáticamente. El proyecto iniciará en estado Pendiente.</p>}
        </div>
        <div role="tabpanel" id="panel-archivos" aria-labelledby="tab-archivos" hidden={tab !== 'archivos'}>
          <ArchivosProyecto existentes={archivos.data || []} pendientes={pendientes} enlaces={enlaces} onEnlacesChange={setEnlaces} eliminados={eliminados} cargando={archivos.isLoading} errorConsulta={archivos.error} disabled={guardar.isPending}
            onAgregar={(nuevos) => setPendientes((prev) => [...prev, ...nuevos])} onQuitar={(id, referenciaId) => { setPendientes((prev) => prev.filter((a) => a.id !== id)); if (referenciaId) setEliminados((prev) => [...prev, referenciaId]) }}
            onQuitarEnlace={(id, referenciaId) => { setEnlaces((prev) => prev.filter((e) => e.id !== id)); if (referenciaId) setEliminados((prev) => [...prev, referenciaId]) }}
            onAlternarExistente={(id) => setEliminados((prev) => prev.includes(id) ? prev.filter((actual) => actual !== id) : [...prev, id])} />
        </div>
      </div>
      <div className="proyecto-modal-pie"><span className="proyecto-guardando" role="status">{guardar.isPending && <><LoaderCircle className="giro" size={17} /> {paso}</>}</span><button type="button" className="btn ghost" disabled={guardar.isPending} onClick={cerrar}>Cancelar</button><button type="submit" className="btn" disabled={guardar.isPending}>{guardar.isPending ? 'Guardando…' : reintentarGuardado ? 'Reintentar guardado' : proyecto.id ? 'Guardar cambios' : 'Crear proyecto'}</button></div>
    </form>
  </Modal>
}
