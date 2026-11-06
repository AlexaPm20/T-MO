// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useEquipos, useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { ACTIVIDADES_DEL_PROYECTO, INCIDENTE_ESTADO, INCIDENTES, INCIDENTES_DEL_PROYECTO } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'
import Encabezado from '../../componentes/Encabezado'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'

// Utilidades
import { fechaHora, fechaLarga, PRIORIDADES } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

const ESTADOS = { abierto: 'Abierto', en_atencion: 'En atención', resuelto: 'Resuelto' }
const CLASE_ESTADO = { abierto: 'bad', en_atencion: 'warn', resuelto: 'ok' }
const URL_VALIDA = /^https?:\/\/\S+$/i

// Incidentes del proyecto activo: cualquiera los reporta; el líder cambia su estado
export default function IncidentesPage() {
  const { proyecto, rol } = useProyectoActivo()
  const miembros = useMiembros(proyecto?.id)
  const equipos = useEquipos(proyecto?.id)
  const [filtro, setFiltro] = useState('')
  const [reportando, setReportando] = useState(false)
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
              <thead><tr><th>Incidente</th><th>Actividad</th><th>Equipo</th><th>Reportó</th><th>Fecha</th><th>Estado</th></tr></thead>
              <tbody>
                {visibles.map((i) => (
                  <tr key={i.id} className="clic" tabIndex={0} onClick={() => setViendo(i.id)} onKeyDown={(e) => e.key === 'Enter' && setViendo(i.id)}>
                    <td><b>{i.nombre}</b><br /><EtiquetaPrioridad prioridad={i.prioridad} /></td>
                    <td>{tituloActividad(i.actividad)}</td>
                    <td>{nombreEquipo(i.equipo)}</td>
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

      {reportando && <FormIncidente proyectoId={proyecto.id} equipos={equipos} actividades={actividades} onCerrar={() => setReportando(false)} />}
      {seleccionado && (
        <DetalleIncidente incidente={seleccionado} proyectoId={proyecto.id} esLider={rol === 'lider'} actividad={tituloActividad(seleccionado.actividad)}
          equipo={nombreEquipo(seleccionado.equipo)} reporto={miembros.nombre(seleccionado.reportado_por)} onCerrar={() => setViendo(null)} />
      )}
    </>
  )
}

// Prioridad con su color
function EtiquetaPrioridad({ prioridad }) {
  const p = PRIORIDADES[prioridad]
  return <span className="tag" style={{ color: p?.color }}>Prioridad {p?.etiqueta.toLowerCase()}</span>
}

// Detalle de un incidente; el líder cambia su estado
function DetalleIncidente({ incidente, proyectoId, esLider, actividad, equipo, reporto, onCerrar }) {
  const cliente = useQueryClient()
  const cambiar = useMutation({
    mutationFn: (estado) => api(INCIDENTE_ESTADO(incidente.id), { metodo: 'POST', datos: { estado } }),
    onSuccess: (i) => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(`Incidente marcado como ${ESTADOS[i.estado].toLowerCase()}`)
    },
    onError: (e) => aviso(e.message),
  })

  return (
    <Modal titulo={incidente.nombre} ancho={560} onCerrar={onCerrar}>
      <div className="row envuelve" style={{ gap: 6 }}>
        <span className={`tag ${CLASE_ESTADO[incidente.estado]}`}>{ESTADOS[incidente.estado]}</span>
        <EtiquetaPrioridad prioridad={incidente.prioridad} />
      </div>
      <p style={{ whiteSpace: 'pre-wrap' }}>{incidente.descripcion}</p>
      <dl className="detalle-datos">
        <div><dt>Actividad</dt><dd>{actividad}</dd></div>
        <div><dt>Equipo</dt><dd>{equipo || '—'}</dd></div>
        <div><dt>Reportó</dt><dd>{reporto}</dd></div>
        <div><dt>Fecha</dt><dd>{fechaHora(incidente.fecha_registro)}</dd></div>
        {incidente.contenido && <div className="w"><dt>Información adicional</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{incidente.contenido}</dd></div>}
      </dl>
      <div className="acciones">
        {incidente.evidencia && <a className="btn sec" href={incidente.evidencia} target="_blank" rel="noreferrer">Ver evidencia</a>}
        {esLider ? (
          <label className="row" style={{ gap: 8, fontWeight: 600 }}>Estado
            <select className="campo chico" value={incidente.estado} disabled={cambiar.isPending} onChange={(e) => cambiar.mutate(e.target.value)}>
              {Object.entries(ESTADOS).map(([clave, etiqueta]) => <option key={clave} value={clave}>{etiqueta}</option>)}
            </select>
          </label>
        ) : <span className="sub">El líder del proyecto actualiza el estado.</span>}
      </div>
    </Modal>
  )
}

// Reporta un incidente ligado a una actividad; el equipo por defecto es el de quien reporta
function FormIncidente({ proyectoId, equipos, actividades, onCerrar }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const miEquipo = equipos.find((e) => e.integrantes.some((i) => i.usuario === usuario.id))?.id ?? equipos[0]?.id ?? ''
  const [v, setV] = useState({ nombre: '', descripcion: '', contenido: '', equipo: miEquipo, actividad: '', prioridad: 'media', evidencia: '' })
  const { errores, validar, limpiar, deApi } = useErrores()
  const cambiar = (campo) => (e) => { setV({ ...v, [campo]: e.target.value }); limpiar(campo) }

  const guardar = useMutation({
    mutationFn: () => api(INCIDENTES, { metodo: 'POST', datos: {
      nombre: v.nombre.trim(), descripcion: v.descripcion.trim(), contenido: v.contenido.trim() || null, prioridad: v.prioridad,
      equipo: Number(v.equipo), actividad: Number(v.actividad), evidencia: v.evidencia.trim() || null,
    } }),
    onSuccess: () => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso('Incidente reportado; el líder recibirá una notificación')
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

  if (!equipos.length || !actividades.length) {
    return (
      <Modal titulo="Reportar incidente" ancho={480} onCerrar={onCerrar}>
        <p className="nota">Para reportar un incidente el proyecto necesita al menos {!equipos.length ? 'un equipo' : 'una actividad'}. Pide al líder que lo cree.</p>
        <div className="acciones"><button className="btn ghost" onClick={onCerrar}>Cerrar</button></div>
      </Modal>
    )
  }

  return (
    <Modal titulo="Reportar incidente" onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <div className="frm">
          <label className="w">Nombre del incidente *<input value={v.nombre} maxLength={200} placeholder="Ej. Error al subir archivos" autoFocus
            onChange={cambiar('nombre')} {...invalido(errores, 'nombre')} />
            <ErrorCampo campo="nombre" errores={errores} /></label>
          <label className="w">Descripción *<textarea rows={3} value={v.descripcion} placeholder="¿Qué está pasando?" onChange={cambiar('descripcion')}
            {...invalido(errores, 'descripcion')} />
            <ErrorCampo campo="descripcion" errores={errores} /></label>
          <label>Actividad afectada *
            <select value={v.actividad} onChange={cambiar('actividad')} {...invalido(errores, 'actividad')}>
              <option value="" disabled>Elige una actividad…</option>
              {actividades.map((a) => <option key={a.id} value={a.id}>{a.titulo}</option>)}
            </select>
            <ErrorCampo campo="actividad" errores={errores} /></label>
          <label>Equipo *
            <select value={v.equipo} onChange={cambiar('equipo')} {...invalido(errores, 'equipo')}>
              <option value="" disabled>Elige un equipo…</option>
              {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
            <ErrorCampo campo="equipo" errores={errores} /></label>
          <label>Prioridad
            <select value={v.prioridad} onChange={cambiar('prioridad')}>
              {Object.entries(PRIORIDADES).map(([clave, p]) => <option key={clave} value={clave}>{p.etiqueta}</option>)}
            </select>
          </label>
          <label>Evidencia (enlace)<input type="url" value={v.evidencia} placeholder="https://…" onChange={cambiar('evidencia')} {...invalido(errores, 'evidencia')} />
            <ErrorCampo campo="evidencia" errores={errores} /></label>
          <label className="w">Información adicional<textarea rows={2} value={v.contenido} placeholder="Pasos para reproducirlo, mensajes de error… (opcional)"
            onChange={cambiar('contenido')} /></label>
        </div>
        <p className="error" role="alert">{errores.general}</p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending}>{guardar.isPending ? 'Enviando…' : 'Reportar incidente'}</button>
        </div>
      </form>
    </Modal>
  )
}
