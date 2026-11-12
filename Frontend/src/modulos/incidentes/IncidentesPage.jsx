// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Download, ExternalLink, Eye, Link2, Pencil, Trash2, X } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useEquipos, useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { ACTIVIDADES_DEL_PROYECTO, INCIDENTE, INCIDENTE_ESTADO, INCIDENTES, INCIDENTES_DEL_PROYECTO } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import ErrorCampo from '../../componentes/ErrorCampo'
import CampoEvidencia from '../../componentes/CampoEvidencia'
import Modal, { useCerrarConEscape } from '../../componentes/Modal'
import VistaPrevia, { IconoArchivo, tipoArchivo } from '../../componentes/VistaPrevia'

// Utilidades
import { fechaHora, fechaLarga, PRIORIDADES } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import Selector from '../../componentes/Selector'

const ESTADOS = { abierto: 'Abierto', en_atencion: 'En atención', resuelto: 'Resuelto' }
const CLASE_ESTADO = { abierto: 'bad', en_atencion: 'warn', resuelto: 'ok' }
const URL_VALIDA = /^https?:\/\/\S+$/i

// Incidentes del proyecto activo: cualquiera los reporta; solo el líder los edita, los elimina y cambia su estado
export default function IncidentesPage() {
  const { proyecto, rol } = useProyectoActivo()
  const miembros = useMiembros(proyecto?.id)
  const equipos = useEquipos(proyecto?.id)
  const [filtro, setFiltro] = useState('')
  const [reportando, setReportando] = useState(false) // true = nuevo · incidente = editar
  const [viendo, setViendo] = useState(null) // id del incidente

  const { data: actividades = [] } = useQuery({
    queryKey: ['actividades', proyecto?.id],
    queryFn: () => api(ACTIVIDADES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })
  const { data: incidentes = [], isLoading, error } = useQuery({
    queryKey: ['incidentes', proyecto?.id],
    queryFn: () => api(INCIDENTES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })

  if (!proyecto) {
    return <><Encabezado titulo="Incidentes" /><div className="card vacio">Aún no participas en ningún proyecto.</div></>
  }

  const tituloActividad = (id) => actividades.find((a) => a.id === id)?.titulo ?? `Actividad #${id}`
  const nombreEquipo = (id) => equipos.find((e) => e.id === id)?.nombre ?? ''
  const visibles = incidentes.filter((i) => !filtro || i.estado === filtro)
  const seleccionado = incidentes.find((i) => i.id === viendo)

  return (
    <>
      <Encabezado titulo="Incidentes" sub={`Problemas reportados durante el proyecto · ${proyecto.nombre}`}>
        <button className="btn" onClick={() => setReportando(true)}>Reportar incidente</button>
      </Encabezado>

      <div className="chips">
        {[['', 'Todos'], ...Object.entries(ESTADOS)].map(([clave, etiqueta]) => (
          <button key={clave || 'todos'} className="chip" aria-pressed={filtro === clave} onClick={() => setFiltro(clave)}>
            {etiqueta}{clave && ` · ${incidentes.filter((i) => i.estado === clave).length}`}
          </button>
        ))}
      </div>

      <div className="card columna llena">
        {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : visibles.length ? (
          <div className="tabla desplaza">
            <table className="tabla-media">
              <thead><tr><th>Incidente</th><th>Actividad</th><th>Reportó</th><th>Fecha</th><th>Estado</th></tr></thead>
              <tbody>
                {visibles.map((i) => (
                  <tr key={i.id} className="clic" tabIndex={0} onClick={() => setViendo(i.id)} onKeyDown={(e) => e.key === 'Enter' && setViendo(i.id)}>
                    <td><b>{i.nombre}</b><br /><EtiquetaPrioridad prioridad={i.prioridad} /></td>
                    <td>{tituloActividad(i.actividad)}</td>
                    <td><div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><Avatar nombre={miembros.nombre(i.reportado_por)} />{miembros.nombre(i.reportado_por)}</div></td>
                    <td>{fechaLarga(i.fecha_registro)}</td>
                    <td><span className={`tag ${CLASE_ESTADO[i.estado]}`}>{ESTADOS[i.estado]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="vacio" style={{ margin: 'auto' }}>
            {filtro ? `No hay incidentes con estado «${ESTADOS[filtro].toLowerCase()}».` : 'No hay incidentes reportados en este proyecto.'}
            {!filtro && <><br /><br /><button className="btn" onClick={() => setReportando(true)}>Reportar el primero</button></>}
          </div>
        )}
      </div>

      {reportando && (
        <FormIncidente incidente={reportando === true ? null : reportando} proyectoId={proyecto.id} equipos={equipos} actividades={actividades}
          onCerrar={() => setReportando(false)} />
      )}
      {seleccionado && !reportando && (
        <DetalleIncidente incidente={seleccionado} proyectoId={proyecto.id} esLider={rol === 'lider'} actividad={tituloActividad(seleccionado.actividad)}
          equipo={nombreEquipo(seleccionado.equipo)} reporto={miembros.nombre(seleccionado.reportado_por)} onCerrar={() => setViendo(null)}
          onEditar={() => setReportando(seleccionado)} />
      )}
    </>
  )
}

// Prioridad con su color
function EtiquetaPrioridad({ prioridad }) {
  const p = PRIORIDADES[prioridad]
  return <span className="tag" style={{ color: p?.color }}>Prioridad {p?.etiqueta.toLowerCase()}</span>
}

// Detalle de un incidente; el líder cambia su estado, lo edita o lo elimina
function DetalleIncidente({ incidente, proyectoId, esLider, actividad, equipo, reporto, onCerrar, onEditar }) {
  const cliente = useQueryClient()
  const eliminar = useMutation({
    mutationFn: () => api(INCIDENTE(incidente.id), { metodo: 'DELETE' }),
    onSuccess: () => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso('Incidente eliminado')
      onCerrar()
    },
    onError: (e) => aviso(e.message),
  })
  const borrar = async () => {
    if (await confirmar({ titulo: 'Eliminar incidente', mensaje: `¿Eliminar «${incidente.nombre}»? Esta acción no se puede deshacer.`, aceptar: 'Eliminar', peligro: true })) {
      eliminar.mutate()
    }
  }
  const cambiar = useMutation({
    mutationFn: (estado) => api(INCIDENTE_ESTADO(incidente.id), { metodo: 'POST', datos: { estado } }),
    onSuccess: (i) => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(`Incidente marcado como ${ESTADOS[i.estado].toLowerCase()}`)
    },
    onError: (e) => aviso(e.message),
  })

  useCerrarConEscape(onCerrar)
  const folio = `INC-${String(incidente.id).padStart(4, '0')}`
  const renglones = [['Actividad', actividad], ['Equipo', equipo || '—'], ['Reportó', reporto], ['Fecha', fechaHora(incidente.fecha_registro)]]

  // Ticket: encabezado con folio y estado, corte perforado, renglones con líneas punteadas, evidencia y pie con código
  return createPortal(
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <article className="ticket" role="dialog" aria-modal="true" aria-label={`Incidente ${folio}: ${incidente.nombre}`}>
        <header className="ticket-parte ticket-cab">
          <div className="row entre">
            <span className="ticket-marca"><AlertTriangle size={16} /> Incidente</span>
            <button className="ticket-cerrar" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
          </div>
          <span className="ticket-folio">#{folio}</span>
          <h2>{incidente.nombre}</h2>
          <div className="row envuelve" style={{ gap: 6 }}>
            <span className={`tag ${CLASE_ESTADO[incidente.estado]}`}>{ESTADOS[incidente.estado]}</span>
            <EtiquetaPrioridad prioridad={incidente.prioridad} />
          </div>
        </header>

        <section className="ticket-parte ticket-medio">
          <h3 className="ticket-sub">Descripción</h3>
          <p className="ticket-texto">{incidente.descripcion}</p>
          <dl className="ticket-renglones">
            {renglones.map(([etiqueta, valor]) => (
              <div key={etiqueta}><dt>{etiqueta}</dt><i aria-hidden="true" /><dd>{valor}</dd></div>
            ))}
          </dl>
          {incidente.contenido && (
            <>
              <h3 className="ticket-sub">Información adicional</h3>
              <p className="ticket-texto">{incidente.contenido}</p>
            </>
          )}
        </section>

        <section className="ticket-parte ticket-medio">
          <h3 className="ticket-sub">Evidencia</h3>
          {incidente.evidencia ? <Evidencia url={incidente.evidencia} /> : <p className="sub" style={{ margin: 0 }}>No se adjuntó evidencia.</p>}
        </section>

        <footer className="ticket-parte ticket-pie">
          {esLider ? (
            <div className="row entre envuelve" style={{ gap: 10 }}>
              <label className="row" style={{ gap: 8, fontWeight: 600 }}>Estado
                <Selector className="campo chico" value={incidente.estado} disabled={cambiar.isPending} onChange={(e) => cambiar.mutate(e.target.value)}>
                  {Object.entries(ESTADOS).map(([clave, etiqueta]) => <option key={clave} value={clave}>{etiqueta}</option>)}
                </Selector>
              </label>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn ghost chico" onClick={onEditar}><Pencil size={14} /> Editar</button>
                <button className="btn ghost chico peligro-suave" onClick={borrar} disabled={eliminar.isPending}><Trash2 size={14} /> Eliminar</button>
              </div>
            </div>
          ) : <p className="sub" style={{ margin: 0 }}>El líder del proyecto actualiza el estado.</p>}
          <div className="ticket-codigo" aria-hidden="true" />
          <span className="ticket-folio-pie">{folio} · {fechaLarga(incidente.fecha_registro)}</span>
        </footer>
      </article>
    </div>,
    document.body,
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

// Evidencia del incidente: una imagen se ve en miniatura; PDF y Word con vista previa; un enlace, con su sitio
function Evidencia({ url }) {
  const [viendo, setViendo] = useState(false)
  const tipo = tipoArchivo({ url })
  const { dominio, nombre } = nombreDeUrl(url)
  const archivo = { nombre: tipo === 'otro' || tipo === 'hoja' ? nombre : `Evidencia (${tipo === 'imagen' ? 'imagen' : tipo === 'pdf' ? 'PDF' : 'Word'})`, url }
  const vista = viendo && <VistaPrevia archivo={archivo} onCerrar={() => setViendo(false)} />

  if (tipo === 'imagen') {
    return (
      <>
        <button type="button" className="evidencia-miniatura" onClick={() => setViendo(true)} aria-label="Ver la imagen de evidencia">
          <img src={url} alt="Evidencia del incidente" loading="lazy" />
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

// Equipo al que pertenece un usuario (el primero, si está en varios)
const equipoDe = (equipos, usuario) => equipos.find((e) => e.integrantes.some((i) => i.usuario === usuario))?.id

// Reporta (o, el líder, edita) un incidente ligado a una actividad. Al reportar solo se eligen mis actividades sin
// terminar, y al elegirla el equipo se toma del responsable de la actividad.
function FormIncidente({ incidente, proyectoId, equipos, actividades, onCerrar }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const miEquipo = equipoDe(equipos, usuario.id) ?? equipos[0]?.id ?? ''
  const [v, setV] = useState(() => incidente
    ? { nombre: incidente.nombre, descripcion: incidente.descripcion, contenido: incidente.contenido ?? '', equipo: incidente.equipo,
        actividad: incidente.actividad, prioridad: incidente.prioridad, evidencia: incidente.evidencia ?? '' }
    : { nombre: '', descripcion: '', contenido: '', equipo: miEquipo, actividad: '', prioridad: 'media', evidencia: '' })
  const { errores, validar, limpiar, deApi } = useErrores()
  const cambiar = (campo) => (e) => { setV({ ...v, [campo]: e.target.value }); limpiar(campo) }
  const [subiendo, setSubiendo] = useState(false)
  // Al reportar: solo las actividades asignadas a mí que no están terminadas; al editar, también la que ya tenía
  const elegibles = actividades.filter((a) => (incidente ? a.id === incidente.actividad || a.estado !== 'terminada'
    : a.responsable === usuario.id && a.estado !== 'terminada'))
  const elegirActividad = (e) => {
    const actividad = actividades.find((a) => a.id === Number(e.target.value))
    const equipo = actividad && equipoDe(equipos, actividad.responsable)
    setV({ ...v, actividad: e.target.value, ...(equipo ? { equipo } : {}) })
    limpiar('actividad'); if (equipo) limpiar('equipo')
  }

  const guardar = useMutation({
    mutationFn: () => api(incidente ? INCIDENTE(incidente.id) : INCIDENTES, { metodo: incidente ? 'PATCH' : 'POST', datos: {
      nombre: v.nombre.trim(), descripcion: v.descripcion.trim(), contenido: v.contenido.trim() || null, prioridad: v.prioridad,
      equipo: Number(v.equipo), actividad: Number(v.actividad), evidencia: v.evidencia.trim() || null,
    } }),
    onSuccess: () => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(incidente ? 'Incidente actualizado' : 'Incidente reportado; el líder recibirá una notificación')
      onCerrar()
    },
    onError: (e) => deApi(e, { nombre: 'nombre', descripcion: 'descripcion', equipo: 'equipo', actividad: 'actividad', evidencia: 'evidencia' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar({
      nombre: !v.nombre.trim() ? 'Escribe el nombre del incidente.' : '',
      descripcion: !v.descripcion.trim() ? 'Describe qué está pasando.' : '',
      equipo: !v.equipo ? 'Elige el equipo.' : '',
      actividad: !v.actividad ? 'Elige la actividad afectada.' : '',
      evidencia: v.evidencia.trim() && !URL_VALIDA.test(v.evidencia.trim()) ? 'Escribe un enlace que empiece con http:// o https://.' : '',
    })) return
    guardar.mutate()
  }

  if (!equipos.length || !elegibles.length) {
    return (
      <Modal titulo="Reportar incidente" ancho={480} onCerrar={onCerrar}>
        <p className="nota">{!equipos.length ? 'Para reportar un incidente el proyecto necesita al menos un equipo. Pide al líder que lo cree.'
          : 'Solo se reportan incidentes de actividades asignadas a ti que aún no están terminadas, y no tienes ninguna.'}</p>
        <div className="acciones"><button className="btn ghost" onClick={onCerrar}>Cerrar</button></div>
      </Modal>
    )
  }

  return (
    <Modal titulo={incidente ? 'Editar incidente' : 'Reportar incidente'} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <div className="frm">
          <label className="w">Nombre del incidente *<input value={v.nombre} maxLength={200} placeholder="Ej. Error al subir archivos" autoFocus
            onChange={cambiar('nombre')} {...invalido(errores, 'nombre')} />
            <ErrorCampo campo="nombre" errores={errores} /></label>
          <label className="w">Descripción *<textarea rows={3} value={v.descripcion} placeholder="¿Qué está pasando?" onChange={cambiar('descripcion')}
            {...invalido(errores, 'descripcion')} />
            <ErrorCampo campo="descripcion" errores={errores} /></label>
          <label>Actividad afectada *
            <Selector value={v.actividad} onChange={elegirActividad} {...invalido(errores, 'actividad')}>
              <option value="" disabled>{incidente ? 'Elige una actividad…' : 'Elige una de tus actividades…'}</option>
              {elegibles.map((a) => <option key={a.id} value={a.id}>{a.titulo}</option>)}
            </Selector>
            <ErrorCampo campo="actividad" errores={errores} /></label>
          <label>Equipo * <span className="sub-campo">se toma de la actividad</span>
            <Selector value={v.equipo} onChange={cambiar('equipo')} {...invalido(errores, 'equipo')}>
              <option value="" disabled>Elige un equipo…</option>
              {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </Selector>
            <ErrorCampo campo="equipo" errores={errores} /></label>
          <label>Prioridad
            <Selector value={v.prioridad} onChange={cambiar('prioridad')}>
              {Object.entries(PRIORIDADES).map(([clave, p]) => <option key={clave} value={clave} data-color={p.color}>{p.etiqueta}</option>)}
            </Selector>
          </label>
          <div className="w lbl">Evidencia (opcional)
            <CampoEvidencia valor={v.evidencia} onCambio={(url) => { setV((previo) => ({ ...previo, evidencia: url })); limpiar('evidencia') }}
              onSubiendo={setSubiendo} texto="Elige una captura, foto o documento" invalido={invalido(errores, 'evidencia')} />
            <ErrorCampo campo="evidencia" errores={errores} /></div>
          <label className="w">Información adicional<textarea rows={2} value={v.contenido} placeholder="Pasos para reproducirlo, mensajes de error… (opcional)"
            onChange={cambiar('contenido')} /></label>
        </div>
        <p className="error" role="alert">{errores.general}</p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending || subiendo}>{subiendo ? 'Subiendo evidencia…' : guardar.isPending ? 'Guardando…' : incidente ? 'Guardar cambios' : 'Reportar incidente'}</button>
        </div>
      </form>
    </Modal>
  )
}
