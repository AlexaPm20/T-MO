// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Eye, FileText, Link2, Pencil, Trash2 } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ACTIVIDAD, ACTIVIDAD_ENTREGABLES, ACTIVIDAD_ESTADO, ARCHIVOS } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import Comentarios from '../../componentes/Comentarios'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import ErrorCampo from '../../componentes/ErrorCampo'
import { Panel } from '../../componentes/Modal'
import { CLASE_PRIORIDAD, refrescarActividades, vencida } from './comun'

// Utilidades
import { ESTADOS_ACTIVIDAD, fechaHora, fechaLarga, PRIORIDADES } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

const TAMANO_MAXIMO = 10 * 1024 * 1024
const URL_VALIDA = /^https?:\/\/\S+$/i

// Detalle de una actividad: estado, entregables y comentarios. Abrirla cuenta como vista.
export default function DetalleActividad({ id, proyectoId, esLider, nombre, area, onCerrar, onEditar }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const { data: a, isLoading, error } = useQuery({ queryKey: ['actividad', id], queryFn: () => api(ACTIVIDAD(id)) })
  const refrescar = () => refrescarActividades(cliente, proyectoId)

  const cambiarEstado = useMutation({
    mutationFn: (estado) => api(ACTIVIDAD_ESTADO(id), { metodo: 'POST', datos: { estado } }),
    onSuccess: (actualizada) => { refrescar(); aviso(`Actividad marcada como ${ESTADOS_ACTIVIDAD[actualizada.estado].toLowerCase()}`) },
    onError: (e) => aviso(e.message),
  })
  const eliminar = useMutation({
    mutationFn: () => api(ACTIVIDAD(id), { metodo: 'DELETE' }),
    onSuccess: () => { refrescar(); aviso('Actividad eliminada'); onCerrar() },
    onError: (e) => aviso(e.message),
  })

  if (isLoading || error || !a) {
    return (
      <Panel titulo="Actividad" onCerrar={onCerrar}>
        {error ? <p className="error" role="alert">{error.status === 404 ? 'La actividad ya no existe.' : error.message}</p> : <p className="sub">Cargando…</p>}
      </Panel>
    )
  }

  const puedeAvanzar = esLider || a.responsable === usuario.id
  const suArea = area(a.funcion)
  const borrar = async () => {
    if (await confirmar({ titulo: 'Eliminar actividad', mensaje: `¿Eliminar «${a.titulo}»? Esta acción no se puede deshacer.`, aceptar: 'Eliminar', peligro: true })) {
      eliminar.mutate()
    }
  }

  return (
    <Panel titulo={a.titulo} onCerrar={onCerrar}>
      <div className="row envuelve detalle-actividad-tags">
        <span className={`tag ${CLASE_PRIORIDAD[a.prioridad]}`}>Prioridad {PRIORIDADES[a.prioridad].etiqueta.toLowerCase()}</span>
        {vencida(a) && <span className="tag bad">Vencida</span>}
        {suArea && <span className="area-etiqueta"><i style={{ background: suArea.color }} />{suArea.nombre}</span>}
      </div>
      {a.descripcion && <p className="detalle-actividad-texto">{a.descripcion}</p>}

      <dl className="detalle-datos">
        <div><dt>Responsable</dt><dd>{nombre(a.responsable)}</dd></div>
        <div><dt>Creada por</dt><dd>{nombre(a.creado_por)}</dd></div>
        <div><dt>Inicio</dt><dd>{fechaLarga(a.fecha_inicio)}</dd></div>
        <div><dt>Fecha límite</dt><dd className={vencida(a) ? 'pill-bad' : ''}>{fechaLarga(a.fecha_limite)}</dd></div>
        {a.fecha_terminada && <div><dt>Terminada</dt><dd>{fechaLarga(a.fecha_terminada)}</dd></div>}
        <div><dt>Vistas</dt><dd className="row" style={{ gap: 6 }}><Eye size={14} aria-hidden="true" />{a.vistas ?? 0}</dd></div>
      </dl>

      <h3 className="detalle-actividad-sub">Estado</h3>
      <div className="chips" role="group" aria-label="Estado de la actividad">
        {Object.entries(ESTADOS_ACTIVIDAD).map(([clave, etiqueta]) => (
          <button key={clave} className="chip" aria-pressed={a.estado === clave} disabled={!puedeAvanzar || cambiarEstado.isPending}
            onClick={() => a.estado !== clave && cambiarEstado.mutate(clave)}>{etiqueta}</button>
        ))}
      </div>
      {!puedeAvanzar && <p className="sub">Solo el responsable o un líder del proyecto cambian el estado.</p>}

      {esLider && (
        <div className="row envuelve">
          <button className="btn ghost chico" onClick={() => onEditar(a)}><Pencil size={14} /> Editar</button>
          <button className="btn ghost chico" onClick={borrar} disabled={eliminar.isPending}><Trash2 size={14} /> Eliminar</button>
        </div>
      )}

      <h3 className="detalle-actividad-sub">Entregables · {a.entregables.length}</h3>
      {a.entregables.length ? (
        <div className="list">
          {a.entregables.map((e) => (
            <div className="row" key={e.id}>
              {e.tipo === 'archivo' ? <FileText size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
              <span className="flex1">
                <a href={e.url} target="_blank" rel="noreferrer">{e.nombre}</a>
                <small className="sub" style={{ display: 'block' }}>{nombre(e.usuario)} · {fechaHora(e.fecha_registro)}</small>
              </span>
            </div>
          ))}
        </div>
      ) : <p className="sub">Aún sin entregables.</p>}
      {puedeAvanzar && <NuevoEntregable actividadId={a.id} onAgregado={refrescar} />}

      <h3 className="detalle-actividad-sub">Comentarios</h3>
      <Comentarios tipo="actividad" id={a.id} nombre={nombre} alCambiar={refrescar} />
    </Panel>
  )
}

// Agrega un entregable: un enlace o un archivo (se sube primero y se guarda su URL)
function NuevoEntregable({ actividadId, onAgregado }) {
  const [tipo, setTipo] = useState('enlace')
  const [nombreEntregable, setNombre] = useState('')
  const [url, setUrl] = useState('')
  const [archivo, setArchivo] = useState(null)
  const [entrada, setEntrada] = useState(0) // reinicia el campo de archivo
  const { errores, validar, limpiar, deApi } = useErrores()

  const agregar = useMutation({
    mutationFn: async () => {
      let destino = url.trim()
      if (tipo === 'archivo') {
        const datos = new FormData()
        datos.append('archivo', archivo); datos.append('carpeta', 'entregables')
        destino = (await api(ARCHIVOS, { metodo: 'POST', datos })).url
      }
      return api(ACTIVIDAD_ENTREGABLES(actividadId), { metodo: 'POST',
        datos: { nombre: nombreEntregable.trim() || archivo?.name || 'Entregable', tipo, url: destino } })
    },
    onSuccess: () => {
      setNombre(''); setUrl(''); setArchivo(null); setEntrada((n) => n + 1)
      aviso(tipo === 'archivo' ? 'Archivo adjuntado' : 'Enlace agregado')
      onAgregado()
    },
    onError: (e) => deApi(e, { nombre: 'nombre', url: tipo === 'archivo' ? 'archivo' : 'url', archivo: 'archivo' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar({
      nombre: tipo === 'enlace' && !nombreEntregable.trim() ? 'Escribe un nombre para el enlace.' : '',
      url: tipo === 'enlace' && !URL_VALIDA.test(url.trim()) ? 'Escribe un enlace que empiece con http:// o https://.' : '',
      archivo: tipo === 'archivo' && !archivo ? 'Elige un archivo.'
        : tipo === 'archivo' && archivo.size > TAMANO_MAXIMO ? 'El archivo no puede pesar más de 10 MB.' : '',
    })) return
    agregar.mutate()
  }

  return (
    <form className="nuevo-entregable" onSubmit={enviar} noValidate>
      <div className="chips" role="group" aria-label="Tipo de entregable">
        <button type="button" className="chip chico" aria-pressed={tipo === 'enlace'} onClick={() => setTipo('enlace')}>Enlace</button>
        <button type="button" className="chip chico" aria-pressed={tipo === 'archivo'} onClick={() => setTipo('archivo')}>Archivo</button>
      </div>
      <div className="frm c1">
        <label>Nombre{tipo === 'enlace' ? ' *' : ' (opcional)'}
          <input value={nombreEntregable} maxLength={200} placeholder={tipo === 'enlace' ? 'Ej. Prototipo en Figma' : 'Se usa el nombre del archivo'}
            onChange={(e) => { setNombre(e.target.value); limpiar('nombre') }} {...invalido(errores, 'nombre')} />
          <ErrorCampo campo="nombre" errores={errores} /></label>
        {tipo === 'enlace' ? (
          <label>Enlace *<input type="url" value={url} placeholder="https://…" onChange={(e) => { setUrl(e.target.value); limpiar('url') }}
            {...invalido(errores, 'url')} />
            <ErrorCampo campo="url" errores={errores} /></label>
        ) : (
          <label>Archivo * <span className="ayuda-campo">Máximo 10 MB</span>
            <input key={entrada} type="file" onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); limpiar('archivo') }}
              {...invalido(errores, 'archivo')} />
            <ErrorCampo campo="archivo" errores={errores} /></label>
        )}
      </div>
      <p className="error" role="alert">{errores.general}</p>
      <button className="btn chico" disabled={agregar.isPending}>
        {agregar.isPending ? (tipo === 'archivo' ? 'Subiendo…' : 'Guardando…') : tipo === 'archivo' ? 'Adjuntar archivo' : 'Agregar enlace'}
      </button>
    </form>
  )
}
