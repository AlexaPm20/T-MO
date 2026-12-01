// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, LoaderCircle, Paperclip } from 'lucide-react'
import { useRef, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ARCHIVOS, ARCHIVOS_DEL_PROYECTO, ARCHIVOS_PROYECTO, ARCHIVO_PROYECTO, PROYECTO, PROYECTOS } from '../api'

// Componentes
import { aviso } from '../../componentes/aviso'
import CampoMoneda from '../../componentes/CampoMoneda'
import { confirmar } from '../../componentes/confirmar'
import EditorTiny from '../../componentes/EditorTiny'
import Modal from '../../componentes/Modal'
import SelectorFecha from '../../componentes/SelectorFecha'

// Utilidades
import { ESTADOS_PROYECTO, hoyIso, PRIORIDADES } from '../../utilidades/formato'
import { textoDe } from '../../utilidades/html'

// Archivos del módulo
import ArchivosProyecto from './ArchivosProyecto'
import { htmlProyecto } from './texto'
import Selector from '../../componentes/Selector'
import { useCambio, useCruce } from '../presenciaLista'

// Crea un proyecto (quien lo crea queda como su líder) o edita uno que lidero, con sus archivos y enlaces
export default function FormProyecto({ proyecto, onCerrar, onGuardado }) {
  const cliente = useQueryClient()
  const [v, setV] = useState({ nombre: '', archivado: false, prioridad: 'media', estado: 'pendiente', presupuesto: '0.00', fecha_fin: '', ...proyecto,
    objetivos: htmlProyecto(proyecto.objetivos), descripcion: htmlProyecto(proyecto.descripcion) })
  const [tab, setTab] = useState('informacion')
  const cruceTab = useCruce(tab) // el panel de la pestaña elegida entra con un desvanecido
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
  const actualizarCache = (p) => cliente.setQueryData(['bootstrap'], (anterior) => anterior ? {
    ...anterior,
    proyectos: [...anterior.proyectos.filter((item) => item.id !== p.id), p].sort((a, b) => a.id - b.id),
  } : anterior)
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
          url = (await api(ARCHIVOS, { metodo: 'POST', datos })).url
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
    onSuccess: (p) => {
      cliente.invalidateQueries({ queryKey: ['bootstrap'] })
      aviso(proyecto.id ? 'Proyecto actualizado' : 'Proyecto creado: eres su líder')
      onGuardado(p)
    },
    onError: (e) => {
      const mensaje = infoGuardada.current ? `La información del proyecto se guardó, pero no se completaron los archivos: ${e.message}. Puedes volver a guardar para continuar.` : e.message
      setReintentarGuardado(infoGuardada.current); setError(mensaje); aviso(mensaje)
      setTab(infoGuardada.current ? 'archivos' : 'informacion')
    },
    onSettled: () => setPaso(''),
  })
  const cerrar = async () => {
    if (guardar.isPending) return
    if (idGuardado.current && !proyecto.id && guardar.isError && !await confirmar({ titulo: 'Cerrar formulario',
      mensaje: 'El proyecto ya fue creado. ¿Cerrar y continuar con los archivos al editarlo?', aceptar: 'Cerrar' })) return
    onCerrar()
  }
  const enviar = (e) => {
    e.preventDefault(); setError('')
    const fallar = (mensaje, foco) => {
      setError(mensaje); aviso(mensaje); setTab('informacion')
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
        setError(mensaje); aviso(mensaje); setTab('archivos')
        requestAnimationFrame(() => document.getElementById(`${enlace.id}-${!enlace.nombre.trim() ? 'nombre' : 'url'}`)?.focus())
        return
      }
      nuevosEnlaces.push({ ...enlace, nombre: enlace.nombre.trim(), url: enlace.url.trim() })
    }
    guardar.mutate({ adjuntos: [...pendientes, ...nuevosEnlaces] })
  }
  const cantidad = (archivos.data || []).filter((archivo) => !eliminados.includes(archivo.id)).length + pendientes.length + enlaces.filter((e) => e.nombre.trim() || e.url.trim()).length
  const cambioCantidad = useCambio(cantidad)
  return <Modal titulo={proyecto.id ? 'Editar proyecto' : 'Crear proyecto'} ancho={960} className="proyecto-modal" onCerrar={cerrar}>
    <div className="proyecto-form-sub">{proyecto.id ? 'Actualiza la información y los recursos de tu proyecto.' : 'Serás el líder de este proyecto y podrás invitar a tu equipo por correo.'}</div>
    <form className="proyecto-form" onSubmit={enviar} noValidate>
      <div className="proyecto-tabs" role="tablist" aria-label="Secciones del proyecto">
        <button type="button" id="tab-informacion" role="tab" aria-selected={tab === 'informacion'} aria-controls="panel-informacion" onClick={() => setTab('informacion')}><FileText size={17} /> Información general</button>
        <button type="button" id="tab-archivos" role="tab" aria-selected={tab === 'archivos'} aria-controls="panel-archivos" onClick={() => setTab('archivos')}><Paperclip size={17} /> Archivos y enlaces <span className={cambioCantidad || undefined}>{cantidad}</span></button>
      </div>
      <div className="proyecto-modal-cuerpo">
        {error && <p className="proyecto-form-error mensaje-entra">{error}</p>}
        <div role="tabpanel" id="panel-informacion" aria-labelledby="tab-informacion" className={cruceTab || undefined} hidden={tab !== 'informacion'}>
          <fieldset disabled={guardar.isPending} className="proyecto-fieldset"><div className="frm proyecto-form-campos">
            <label className="w">Nombre del proyecto *<input id="proyecto-nombre" required maxLength={150} value={v.nombre} onChange={cambiar('nombre')} placeholder="Ej. Plataforma de colaboración" autoFocus /></label>
            <div className="w"><EditorTiny id="proyecto-objetivos" etiqueta="Objetivos *" valor={v.objetivos} onChange={(valor) => setV((prev) => ({ ...prev, objetivos: valor }))} onDisponible={(listo) => setDisponibles((prev) => ({ ...prev, objetivos: listo }))} disabled={guardar.isPending} /></div>
            <div className="w"><EditorTiny id="proyecto-descripcion" etiqueta="Descripción" valor={v.descripcion} onChange={(valor) => setV((prev) => ({ ...prev, descripcion: valor }))} onDisponible={(listo) => setDisponibles((prev) => ({ ...prev, descripcion: listo }))} disabled={guardar.isPending} /></div>
            <label>Fin estimado<SelectorFecha id="proyecto-fin" opcional min={proyecto.fecha_inicio || hoyIso()} valor={v.fecha_fin ?? ''} etiqueta="Elegir fin estimado"
              onCambio={(valor) => setV((prev) => ({ ...prev, fecha_fin: valor }))} /></label>
            <label>Prioridad<Selector value={v.prioridad} onChange={cambiar('prioridad')}>{Object.entries(PRIORIDADES).map(([id, p]) => <option key={id} value={id}>{p.etiqueta}</option>)}</Selector></label>
            <label htmlFor="proyecto-presupuesto">Presupuesto (MXN)<CampoMoneda id="proyecto-presupuesto" valor={v.presupuesto} onChange={(valor) => setV((prev) => ({ ...prev, presupuesto: valor }))} /></label>
            {proyecto.id && <label>Estado<Selector value={v.estado} onChange={cambiar('estado')}>{Object.entries(ESTADOS_PROYECTO).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}</Selector></label>}
            {proyecto.id && <label className="w control-check"><input type="checkbox" checked={v.archivado} onChange={(e) => setV((prev) => ({ ...prev, archivado: e.target.checked }))} /> Archivar proyecto (conservar su historial)</label>}
          </div></fieldset>
          {!proyecto.id && <p className="proyecto-form-nota">La fecha de creación se registra automáticamente. El proyecto iniciará en estado Pendiente.</p>}
        </div>
        <div role="tabpanel" id="panel-archivos" aria-labelledby="tab-archivos" className={cruceTab || undefined} hidden={tab !== 'archivos'}>
          <ArchivosProyecto existentes={archivos.data || []} pendientes={pendientes} enlaces={enlaces} onEnlacesChange={setEnlaces} eliminados={eliminados} cargando={archivos.isLoading} errorConsulta={archivos.error} disabled={guardar.isPending}
            onAgregar={(nuevos) => setPendientes((prev) => [...prev, ...nuevos])} onQuitar={(id, referenciaId) => { setPendientes((prev) => prev.filter((a) => a.id !== id)); if (referenciaId) setEliminados((prev) => [...prev, referenciaId]) }}
            onQuitarEnlace={(id, referenciaId) => { setEnlaces((prev) => prev.filter((e) => e.id !== id)); if (referenciaId) setEliminados((prev) => [...prev, referenciaId]) }}
            onAlternarExistente={(id) => setEliminados((prev) => prev.includes(id) ? prev.filter((actual) => actual !== id) : [...prev, id])} />
        </div>
      </div>
      <div className="proyecto-modal-pie"><span className="proyecto-guardando" role="status">{guardar.isPending && <><LoaderCircle className="giro" size={17} /> {paso}</>}</span><button type="button" className="btn ghost" disabled={guardar.isPending} aria-busy={guardar.isPending} onClick={cerrar}>Cancelar</button><button type="submit" className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending}>{guardar.isPending ? 'Guardando…' : reintentarGuardado ? 'Reintentar guardado' : proyecto.id ? 'Guardar cambios' : 'Crear proyecto'}</button></div>
    </form>
  </Modal>
}
