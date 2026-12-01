// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Archive, CheckCircle2, CircleAlert, Layers, Paperclip, Plus, ShieldCheck, Timer } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useEquipos, useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { ACTIVIDADES_DEL_PROYECTO, INCIDENTE_ARCHIVAR, INCIDENTE_ESTADO, INCIDENTE_EVIDENCIA, INCIDENTES, INCIDENTES_DEL_PROYECTO } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import TextoAviso from '../TextoAviso'
import Avatar from '../../componentes/Avatar'
import BarraFiltros, { Alternar, Interruptor } from '../../componentes/BarraFiltros'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import ErrorCampo from '../../componentes/ErrorCampo'
import CampoEvidencia from '../../componentes/CampoEvidencia'
import Modal from '../../componentes/Modal'
import Ticket, { BotonArchivar, Evidencia, TicketParte } from '../../componentes/Ticket'

// Utilidades
import { fechaNumerica, PRIORIDADES } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import { obligatorio } from '../../utilidades/reglas'
import Selector from '../../componentes/Selector'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import { clasePresencia, useListaPresente } from '../presenciaLista'

const ESTADOS = { abierto: 'Abierto', en_atencion: 'En atención', resuelto: 'Resuelto' }
const CLASE_ESTADO = { abierto: 'bad', en_atencion: 'warn', resuelto: 'ok' }
const ICONO_ESTADO = { abierto: CircleAlert, en_atencion: Timer, resuelto: CheckCircle2 }
const URL_VALIDA = /^https?:\/\/\S+$/i

// Incidentes del proyecto activo: cualquiera los reporta; solo el líder cambia su estado y los archiva
export default function IncidentesPage() {
  const { proyecto, rol } = useProyectoActivo()
  const miembros = useMiembros(proyecto?.id)
  const equipos = useEquipos(proyecto?.id)
  const [filtro, setFiltro] = useState('') // estado, o 'archivados'
  const [reportando, setReportando] = useState(false)
  const [viendo, setViendo] = useState(null) // id del incidente

  const { data: actividades = [] } = useQuery({
    queryKey: ['actividades', proyecto?.id],
    queryFn: () => api(ACTIVIDADES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })
  const { data: incidentes = [], isLoading, error } = useQuery({
    queryKey: ['incidentes', proyecto?.id, filtro === 'archivados'],
    queryFn: () => api(INCIDENTES_DEL_PROYECTO(proyecto.id, null, filtro === 'archivados')),
    enabled: !!proyecto,
  })
  // Los que se reportan, cambian de estado fuera del filtro o se archivan entran y salen de la tabla
  const filas = useListaPresente(incidentes.filter((i) => !filtro || filtro === 'archivados' || i.estado === filtro))

  if (!proyecto) {
    return <><Encabezado titulo="Incidentes" /><EstadoContenido titulo="Aún no participas en ningún proyecto." /></>
  }

  const tituloActividad = (id) => actividades.find((a) => a.id === id)?.titulo ?? `Actividad #${id}`
  const reporto = (i) => i.reportado_por_nombre ?? miembros.nombre(i.reportado_por)
  const archivados = filtro === 'archivados'
  const seleccionado = incidentes.find((i) => i.id === viendo)

  return (
    <>
      <Encabezado titulo="Incidentes" sub={`Problemas reportados en ${proyecto.nombre}.`}>
        <button className="btn" onClick={() => setReportando(true)}><Plus size={16} /> Reportar incidente</button>
      </Encabezado>

      <div className="op-pagina">
      <BarraFiltros etiqueta="Filtros de incidentes" derecha={
        <Alternar activo={archivados} icono={Archive} etiqueta="Archivados"
          onCambio={(activo) => { setFiltro(activo ? 'archivados' : ''); setViendo(null) }} />
      }>
        <Interruptor etiqueta="Estado" valor={filtro} onCambio={setFiltro}
          opciones={[['', 'Todos'], ...Object.entries(ESTADOS)].map(([clave, etiqueta]) => ({
            valor: clave, etiqueta, icono: ICONO_ESTADO[clave] ?? Layers,
            cuenta: clave && !archivados && !isLoading ? incidentes.filter((i) => i.estado === clave).length : null,
          }))} />
      </BarraFiltros>

      {/* Sin ningún incidente: el vacío grande sobre el fondo, igual que Reportes, Minutas y Archivos */}
      {!error && !isLoading && !incidentes.length ? (
        <EstadoContenido icono={ShieldCheck} className="aparece"
          titulo={archivados ? 'No hay incidentes archivados.' : 'Aún no hay incidentes en este proyecto.'}
          descripcion={archivados ? 'Los incidentes que se archiven aparecerán aquí.' : 'Reporta uno con el botón Reportar incidente.'} />
      ) : (
      <div className={`con-detalle${seleccionado && !reportando ? ' abierto' : ''}`}>
      <div className="card columna" aria-busy={isLoading || undefined}>
        {error ? <EstadoContenido error compacto titulo="No se pudieron cargar los incidentes"
          descripcion="Revisa tu conexión y vuelve a intentarlo." /> : isLoading ? <Esqueleto forma="tabla" columnas={6} etiqueta="Cargando incidentes" /> : filas.length ? (
          <div className="tabla desplaza">
            <table className="tabla-media">
              <thead><tr><th>Incidente</th><th>Actividad</th><th>Reportó</th><th>Fecha</th><th>Prioridad</th><th>Estado</th></tr></thead>
              <tbody className="escalonada">
                {filas.map(({ item: i, clave, ...p }) => (
                  <tr key={clave} className={`clic${i.id === viendo ? ' elegido' : ''}${clasePresencia(p)}`} tabIndex={0} onClick={() => setViendo(i.id)} onKeyDown={(e) => e.key === 'Enter' && setViendo(i.id)}>
                    <td><b>{i.nombre}</b></td>
                    <td>{tituloActividad(i.actividad)}</td>
                    <td><div className="fila-reporto"><Avatar nombre={reporto(i)} />{reporto(i)}</div></td>
                    <td className="fecha-num">{fechaNumerica(i.fecha_registro)}</td>
                    <td><EtiquetaPrioridad prioridad={i.prioridad} corta /></td>
                    <td><span className={`tag ${CLASE_ESTADO[i.estado]}`}>{ESTADOS[i.estado]}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          // Hay incidentes, pero ninguno con este estado: el vacío chico dentro de la tarjeta, como «sin resultados»
          <EstadoContenido compacto icono={ShieldCheck} className="aparece"
            titulo={<>No hay incidentes con estado <b className="resalte">{ESTADOS[filtro]?.toLowerCase()}</b>.</>}
            descripcion="Prueba con otro estado." />
        )}
      </div>

      {seleccionado && !reportando && (
        <DetalleIncidente key={seleccionado.id} incidente={seleccionado} proyectoId={proyecto.id} esLider={rol === 'lider'} onCerrar={() => setViendo(null)} />
      )}
      </div>
      )}
      </div>

      {reportando && (
        <FormIncidente proyectoId={proyecto.id} equipos={equipos} actividades={actividades}
          onCerrar={() => setReportando(false)} />
      )}
    </>
  )
}

// Prioridad con su color
function EtiquetaPrioridad({ prioridad, corta = false }) {
  const p = PRIORIDADES[prioridad]
  return <span className="tag prioridad-color" style={{ '--color': p?.color }}>{corta ? p?.etiqueta : `Prioridad ${p?.etiqueta.toLowerCase()}`}</span>
}

// Detalle de un incidente: lo que resalta es la evidencia (lo demás ya está en la tabla); el líder cambia su
// estado y lo archiva (o lo desarchiva)
function DetalleIncidente({ incidente, proyectoId, esLider, onCerrar }) {
  const { usuario } = useSesion()
  const [adjuntando, setAdjuntando] = useState(false)
  // La evidencia solo se adjunta si faltó al reportar; no se reemplaza una existente
  const puedeAdjuntar = !incidente.evidencia && (incidente.reportado_por === usuario?.id || esLider)
  const cliente = useQueryClient()
  const archivar = useMutation({
    mutationFn: () => api(INCIDENTE_ARCHIVAR(incidente.id), { metodo: 'POST', datos: { archivado: !incidente.archivado } }),
    onSuccess: (i) => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(i.archivado ? 'Incidente archivado' : 'Incidente desarchivado')
      onCerrar()
    },
    onError: (e) => aviso(e.message),
  })
  // Archivar pide confirmación; desarchivar no
  const alternarArchivo = async () => {
    if (!incidente.archivado && !await confirmar({ titulo: 'Archivar incidente', aceptar: 'Archivar',
      mensaje: `¿Archivar «${incidente.nombre}»? Dejará de verse en la lista y podrás desarchivarlo.` })) return
    archivar.mutate()
  }
  const cambiar = useMutation({
    mutationFn: (estado) => api(INCIDENTE_ESTADO(incidente.id), { metodo: 'POST', datos: { estado } }),
    onSuccess: (i) => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(`Incidente marcado como ${ESTADOS[i.estado].toLowerCase()}`)
    },
    onError: (e) => aviso(e.message),
  })

  return (
    <>
      <Ticket titulo={incidente.nombre} onCerrar={onCerrar}
        etiquetas={<EtiquetaPrioridad prioridad={incidente.prioridad} />}
        pie={<>
          <div className="ticket-estado">
            Estado
            {esLider ? (
              <Selector className="campo chico" value={incidente.estado} disabled={cambiar.isPending} onChange={(e) => cambiar.mutate(e.target.value)}
                aria-label="Estado del incidente">
                {Object.entries(ESTADOS).map(([clave, etiqueta]) => <option key={clave} value={clave}>{etiqueta}</option>)}
              </Selector>
            ) : <span className={`tag ${CLASE_ESTADO[incidente.estado]}`}>{ESTADOS[incidente.estado]}</span>}
            {esLider && <BotonArchivar archivado={incidente.archivado} cargando={archivar.isPending} onClick={alternarArchivo} />}
          </div>
          {!esLider && <p className="sub nota-lider">El líder del proyecto actualiza el estado.</p>}
        </>}>
        <TicketParte titulo="Evidencia">
          {incidente.evidencia ? <Evidencia url={incidente.evidencia} grande /> : (
            <div className="row entre">
              <p className="sub ticket-vacio">No se adjuntó evidencia.</p>
              {puedeAdjuntar && (
                <button type="button" className="btn ghost chico" onClick={() => setAdjuntando(true)}>
                  <Paperclip size={15} /> Adjuntar evidencia
                </button>
              )}
            </div>
          )}
        </TicketParte>
        <TicketParte titulo="Descripción">
          <p className="ticket-texto">{incidente.descripcion}</p>
          {incidente.contenido && (
            <>
              <h3 className="ticket-sub">Información adicional</h3>
              <p className="ticket-texto">{incidente.contenido}</p>
            </>
          )}
        </TicketParte>
      </Ticket>
      {adjuntando && <FormEvidencia incidente={incidente} proyectoId={proyectoId} onCerrar={() => setAdjuntando(false)} />}
    </>
  )
}

// Adjunta después la evidencia de un incidente reportado sin ella. Nombre y descripción solo se muestran; la API
// únicamente recibe la evidencia.
function FormEvidencia({ incidente, proyectoId, onCerrar }) {
  const cliente = useQueryClient()
  const [evidencia, setEvidencia] = useState('')
  const [subiendo, setSubiendo] = useState(false)
  const revisar = () => ({
    evidencia: !evidencia.trim() ? 'Adjunta una evidencia: captura, foto, documento o enlace.'
      : !URL_VALIDA.test(evidencia.trim()) ? 'Escribe un enlace que empiece con http:// o https://.' : '',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)

  const guardar = useMutation({
    mutationFn: () => api(INCIDENTE_EVIDENCIA(incidente.id), { metodo: 'POST', datos: { evidencia: evidencia.trim() } }),
    onSuccess: () => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso('Evidencia adjuntada')
      onCerrar()
    },
    onError: (e) => deApi(e, { evidencia: 'evidencia' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    guardar.mutate()
  }

  return (
    <Modal titulo="Adjuntar evidencia" ancho={560} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm op-form">
          <label className="w">Nombre del incidente
            <input value={incidente.nombre} readOnly disabled /></label>
          <label className="w">Descripción
            <textarea rows={2} value={incidente.descripcion} readOnly disabled /></label>
        </div>
        <div className="frm op-form">
          <div className="w lbl">Evidencia *
            <CampoEvidencia valor={evidencia} onCambio={(url) => { setEvidencia(url); limpiar('evidencia') }}
              onSubiendo={setSubiendo} texto="Elige una captura, foto o documento" invalido={invalido(errores, 'evidencia')} />
            <ErrorCampo campo="evidencia" errores={errores} /></div>
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending || subiendo}>{subiendo ? 'Subiendo evidencia…' : guardar.isPending ? 'Guardando…' : 'Adjuntar evidencia'}</button>
        </div>
      </form>
    </Modal>
  )
}


// Equipo al que pertenece un usuario (el primero, si está en varios)
const equipoDe = (equipos, usuario) => equipos.find((e) => e.integrantes.some((i) => i.usuario === usuario))?.id

// Reporta un incidente ligado a una de mis actividades sin terminar. El equipo se pone solo (el del responsable
// de la actividad) y no se cambia. La evidencia es obligatoria: captura, foto, documento o enlace.
function FormIncidente({ proyectoId, equipos, actividades, onCerrar }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const [v, setV] = useState({ nombre: '', descripcion: '', contenido: '', equipo: '', actividad: '', prioridad: 'media', evidencia: '' })
  const revisar = () => ({
    nombre: obligatorio(v.nombre, 'Escribe el nombre del incidente.'),
    descripcion: obligatorio(v.descripcion, 'Describe qué está pasando.'),
    actividad: !v.actividad ? 'Elige la actividad afectada.' : !v.equipo ? 'El responsable de esa actividad no está en ningún equipo.' : '',
    evidencia: !v.evidencia.trim() ? 'Adjunta una evidencia: captura, foto, documento o enlace.'
      : !URL_VALIDA.test(v.evidencia.trim()) ? 'Escribe un enlace que empiece con http:// o https://.' : '',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const cambiar = (campo) => (e) => { setV({ ...v, [campo]: e.target.value }); limpiar(campo) }
  const [subiendo, setSubiendo] = useState(false)
  const elegibles = actividades.filter((a) => a.responsable === usuario.id && a.estado !== 'terminada')
  const elegirActividad = (e) => {
    const actividad = actividades.find((a) => a.id === Number(e.target.value))
    const equipo = (actividad && equipoDe(equipos, actividad.responsable)) ?? equipoDe(equipos, usuario.id) ?? ''
    setV({ ...v, actividad: e.target.value, equipo })
    limpiar('actividad'); limpiar('equipo')
  }
  const nombreEquipo = equipos.find((e) => e.id === v.equipo)?.nombre ?? ''

  const guardar = useMutation({
    mutationFn: () => api(INCIDENTES, { metodo: 'POST', datos: {
      nombre: v.nombre.trim(), descripcion: v.descripcion.trim(), contenido: v.contenido.trim() || null, prioridad: v.prioridad,
      equipo: Number(v.equipo), actividad: Number(v.actividad), evidencia: v.evidencia.trim(),
    } }),
    onSuccess: () => {
      for (const clave of ['incidentes', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso('Incidente reportado; el líder recibirá una notificación')
      onCerrar()
    },
    onError: (e) => deApi(e, { nombre: 'nombre', descripcion: 'descripcion', equipo: 'actividad', actividad: 'actividad', evidencia: 'evidencia' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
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
    <Modal titulo="Reportar incidente" ancho={780} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm frm-incidente op-form">
          <label className="w">Nombre del incidente *<input value={v.nombre} maxLength={200} placeholder="Ej. Error al subir archivos" autoFocus
            onChange={cambiar('nombre')} {...invalido(errores, 'nombre')} />
            <ErrorCampo campo="nombre" errores={errores} /></label>
          <label>Actividad afectada *
            <Selector value={v.actividad} onChange={elegirActividad} {...invalido(errores, 'actividad')}>
              <option value="" disabled>Elige una de tus actividades…</option>
              {elegibles.map((a) => <option key={a.id} value={a.id}>{a.titulo}</option>)}
            </Selector>
            <ErrorCampo campo="actividad" errores={errores} /></label>
          <label>Equipo
            <input value={nombreEquipo} readOnly disabled placeholder="Elige la actividad" aria-label="Equipo (según la actividad)" /></label>
          <label>Prioridad
            <Selector value={v.prioridad} onChange={cambiar('prioridad')}>
              {Object.entries(PRIORIDADES).map(([clave, p]) => <option key={clave} value={clave} data-color={p.color}>{p.etiqueta}</option>)}
            </Selector>
          </label>
          <label className="w2">Descripción *<textarea rows={2} maxLength={100} value={v.descripcion} placeholder="¿Qué está pasando?" onChange={cambiar('descripcion')}
            {...invalido(errores, 'descripcion')} />
            <ErrorCampo campo="descripcion" errores={errores} />
            <small className="contador-campo">{v.descripcion.length}/100</small></label>
          <label className="w2">Información adicional<textarea rows={2} maxLength={200} value={v.contenido} placeholder="Pasos para reproducirlo, mensajes de error… (opcional)"
            onChange={cambiar('contenido')} />
            <small className="contador-campo">{v.contenido.length}/200</small></label>
        </div>
        <div className="frm op-form">
          <div className="w lbl">Evidencia *
            <CampoEvidencia valor={v.evidencia} onCambio={(url) => { setV((previo) => ({ ...previo, evidencia: url })); limpiar('evidencia') }}
              onSubiendo={setSubiendo} texto="Elige una captura, foto o documento" invalido={invalido(errores, 'evidencia')} />
            <ErrorCampo campo="evidencia" errores={errores} /></div>
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending || subiendo}>{subiendo ? 'Subiendo evidencia…' : guardar.isPending ? 'Guardando…' : 'Reportar incidente'}</button>
        </div>
      </form>
    </Modal>
  )
}
