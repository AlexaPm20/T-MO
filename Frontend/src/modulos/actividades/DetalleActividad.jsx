// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CalendarCheck, CalendarClock, CalendarPlus, CheckCircle2, Eye, Link2, LoaderCircle, MessageSquare, Paperclip, Pencil,
  Trash2, Undo2, Upload, UserCheck, UserPen, X } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ACTIVIDAD, ACTIVIDAD_ENTREGABLE, ACTIVIDAD_ENTREGAR, ACTIVIDAD_ESTADO, ARCHIVOS } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import { Interruptor } from '../../componentes/BarraFiltros'
import Comentarios from '../../componentes/Comentarios'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import ErrorCampo from '../../componentes/ErrorCampo'
import { useCerrarConEscape } from '../../componentes/Modal'
import VistaPrevia, { IconoArchivo } from '../../componentes/VistaPrevia'
import { CLASE_PRIORIDAD, refrescarActividades, vencida } from './comun'

// Utilidades
import { ESTADOS_ACTIVIDAD, fechaHora, fechaLarga, PRIORIDADES } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import { obligatorio } from '../../utilidades/reglas'
import Esqueleto from '../../componentes/Esqueleto'
import { useAparece } from '../../componentes/cargaSuave'
import { clasePresencia, useCambio, useCruce, useListaPresente } from '../presenciaLista'

const TAMANO_MAXIMO = 10 * 1024 * 1024
const URL_VALIDA = /^https?:\/\/\S+$/i

// Detalle de una actividad: datos, estado, entrega («Tu trabajo») y comentarios. Abrirla cuenta como vista.
// Se muestra en línea, en lugar del tablero (debajo del encabezado de la página), no como ventana flotante.
export default function DetalleActividad({ id, proyectoId, esLider, nombre, area, onCerrar, onEditar }) {
  const { usuario } = useSesion()
  const { setProyectoId } = useProyectoActivo()
  const cliente = useQueryClient()
  const { data: a, isLoading, error } = useQuery({ queryKey: ['actividad', id], queryFn: () => api(ACTIVIDAD(id)) })
  const entrada = useAparece(isLoading)
  const cambioEstado = useCambio(a?.estado)
  const refrescar = () => refrescarActividades(cliente, proyectoId)

  // Si se abrió desde una notificación de otro proyecto, ese proyecto pasa a ser el activo
  const deOtroProyecto = a && a.proyecto !== proyectoId
  useEffect(() => { if (deOtroProyecto) setProyectoId(a.proyecto) }, [deOtroProyecto, a, setProyectoId])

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
      <Marco titulo="Actividad" onCerrar={onCerrar}>
        {error ? <p className="error" role="alert">{error.status === 404 ? 'La actividad ya no existe.' : error.message}</p> : <Esqueleto forma="actividad" etiqueta="Abriendo la actividad" />}
      </Marco>
    )
  }

  const puedeAvanzar = esLider || a.responsable === usuario.id
  const suArea = area(a.funcion)
  const borrar = async () => {
    if (await confirmar({ titulo: 'Eliminar actividad', mensaje: `¿Eliminar «${a.titulo}»? Esta acción no se puede deshacer.`, aceptar: 'Eliminar', peligro: true })) {
      eliminar.mutate()
    }
  }

  const datos = [
    [UserCheck, 'Responsable', nombre(a.responsable)],
    [UserPen, 'Creada por', nombre(a.creado_por)],
    [Eye, 'Vistas', a.vistas ?? 0],
    [CalendarPlus, 'Inicio', fechaLarga(a.fecha_inicio)],
    [CalendarClock, 'Fecha límite', fechaLarga(a.fecha_limite), vencida(a) ? 'pill-bad' : ''],
    [CalendarCheck, 'Terminada', a.fecha_terminada ? fechaLarga(a.fecha_terminada) : 'Sin terminar'],
  ]

  return (
    // En el lugar del tablero: la actividad (resumen y entrega) y los comentarios, cada columna con su desplazamiento
    <Marco titulo={a.titulo} onCerrar={onCerrar}>
      <div className={`actividad-cuerpo ${entrada}`}>
        <div className="actividad-principal">
          {/* Resumen: etiquetas, descripción, datos y estado/acciones en un mismo bloque */}
          <section className="actividad-bloque actividad-resumen" aria-label="Datos de la actividad">
            {/* Nombre y área en la primera fila; las etiquetas van justo debajo */}
            <div className="row entre detalle-actividad-cab">
              <h2 className="detalle-actividad-nombre">{a.titulo}</h2>
              {suArea && <span className="area-etiqueta"><i style={{ '--color': suArea.color }} />{suArea.nombre}</span>}
            </div>
            <div className="row envuelve detalle-actividad-tags">
              <span className={`tag ${CLASE_PRIORIDAD[a.prioridad]}`}>Prioridad {PRIORIDADES[a.prioridad].etiqueta.toLowerCase()}</span>
              <span className={`tag${a.estado === 'terminada' ? ' ok' : a.estado === 'en_proceso' ? ' p' : ''} ${cambioEstado}`}>{ESTADOS_ACTIVIDAD[a.estado]}</span>
              {vencida(a) && <span className="tag bad aparece">Vencida</span>}
            </div>
            {a.descripcion && <p className="detalle-actividad-texto">{a.descripcion}</p>}

            {/* Cada dato es una tarjeta: la etiqueta arriba con su ícono, el valor abajo y resaltado */}
            <dl className="datos-actividad">
              {datos.map(([Icono, etiqueta, valor, clase]) => (
                <div key={etiqueta}>
                  <dt><Icono size={14} aria-hidden="true" />{etiqueta}</dt>
                  <dd className={clase || undefined}>{valor}</dd>
                </div>
              ))}
            </dl>

            <div className="row entre envuelve estado-actividad">
              {puedeAvanzar && a.estado !== 'terminada' ? (
                <div className="row estado-fila">
                  <span className="etiqueta-estado">Estado</span>
                  <div className="chips" role="group" aria-label="Estado de la actividad">
                    {['pendiente', 'en_proceso'].map((clave) => (
                      <button key={clave} className="chip chico" aria-pressed={a.estado === clave} disabled={cambiarEstado.isPending}
                        onClick={() => a.estado !== clave && cambiarEstado.mutate(clave)}>{ESTADOS_ACTIVIDAD[clave]}</button>
                    ))}
                  </div>
                </div>
              ) : <span />}
              {esLider && (
                <div className="row acciones-estado">
                  <button className="btn ghost chico" onClick={() => onEditar(a)}><Pencil size={16} /> Editar</button>
                  <button className="btn ghost chico peligro-suave" onClick={borrar} disabled={eliminar.isPending} aria-busy={eliminar.isPending}><Trash2 size={16} /> Eliminar</button>
                </div>
              )}
            </div>
            {!puedeAvanzar && <p className="sub nota-estado">Solo el responsable o un líder del proyecto cambian el estado y entregan.</p>}
          </section>

          <Entrega actividad={a} usuario={usuario} esLider={esLider} puedeAvanzar={puedeAvanzar} nombre={nombre}
            onCambio={refrescar} />
        </div>

        <section className="actividad-bloque actividad-comentarios" aria-label="Comentarios">
          <h3 className="detalle-actividad-sub op-tit"><MessageSquare size={16} aria-hidden="true" />Comentarios</h3>
          <Comentarios tipo="actividad" id={a.id} nombre={nombre} alCambiar={refrescar} />
        </section>
      </div>
    </Marco>
  )
}

// Marco del detalle dentro de la página, sin recuadro: «Volver al tablero» y el título arriba; Escape también lo cierra.
// Escape se registra una sola vez (al montar) para que las ventanas que se abran encima (editar, confirmar) lo atiendan primero.
function Marco({ titulo, onCerrar, children }) {
  const alCerrar = useRef(onCerrar)
  useEffect(() => { alCerrar.current = onCerrar }, [onCerrar])
  const cerrar = useCallback(() => alCerrar.current(), [])
  useCerrarConEscape(cerrar)
  return (
    <section className="panel-actividad" aria-label={titulo}>
      <div className="panel-actividad-cab">
        <button className="volver" onClick={onCerrar}><ArrowLeft size={16} aria-hidden="true" />Volver a actividades</button>
      </div>
      {children}
    </section>
  )
}

// Borradores de la entrega en este navegador: si se cierra el panel, los archivos ya subidos no se pierden
const claveBorradores = (actividad, usuario) => `tmo-entrega-${actividad}-${usuario}`
function leerBorradores(clave) {
  try {
    return (JSON.parse(localStorage.getItem(clave)) ?? []).filter((b) => b.estado === 'listo')
  } catch { return [] }
}

// «Tu trabajo», como en un aula virtual: se juntan archivos (se suben al momento) y enlaces, cada uno con su ✕, y al
// «Marcar como terminada» se guardan todos y la actividad termina. «Anular entrega» la regresa a «en proceso».
function Entrega({ actividad: a, usuario, esLider, puedeAvanzar, nombre, onCambio }) {
  const cliente = useQueryClient()
  const clave = claveBorradores(a.id, usuario.id)
  const [borradores, setBorradores] = useState(() => leerBorradores(clave))
  const [enlace, setEnlace] = useState(null) // {nombre, url} mientras se escribe un enlace
  const [viendo, setViendo] = useState(null)
  const [arrastrando, setArrastrando] = useState(false)
  const selector = useRef(null)
  const revisar = () => (enlace ? {
    enlace_nombre: obligatorio(enlace.nombre, 'Escribe un nombre para el enlace.'),
    enlace_url: !URL_VALIDA.test(enlace.url.trim()) ? 'Escribe un enlace que empiece con http:// o https://.' : '',
  } : {})
  const { errores, validar, limpiar, formulario } = useErrores(revisar)
  const terminada = a.estado === 'terminada'
  const puedeEntregar = puedeAvanzar && !terminada

  useEffect(() => {
    try { localStorage.setItem(clave, JSON.stringify(borradores.filter((b) => b.estado === 'listo'))) } catch { /* sin almacenamiento */ }
  }, [clave, borradores])

  const actualizar = (id, cambios) => setBorradores((lista) => lista.map((b) => (b.id === id ? { ...b, ...cambios } : b)))
  const quitarBorrador = (id) => setBorradores((lista) => lista.filter((b) => b.id !== id))

  // Cada archivo se sube en cuanto se elige; queda como borrador hasta marcar la actividad como terminada
  const agregarArchivos = (archivos) => {
    for (const archivo of archivos) {
      const id = crypto.randomUUID()
      const grande = archivo.size > TAMANO_MAXIMO
      setBorradores((lista) => [...lista, { id, tipo: 'archivo', nombre: archivo.name, tamano: archivo.size,
        estado: grande ? 'error' : 'subiendo', error: grande ? 'Pesa más de 10 MB' : '' }])
      if (grande) continue
      const datos = new FormData()
      datos.append('archivo', archivo); datos.append('carpeta', 'entregables')
      api(ARCHIVOS, { metodo: 'POST', datos })
        .then((r) => actualizar(id, { estado: 'listo', url: r.url }))
        .catch((e) => actualizar(id, { estado: 'error', error: e.message }))
    }
  }

  const agregarEnlace = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    setBorradores((lista) => [...lista, { id: crypto.randomUUID(), tipo: 'enlace', nombre: enlace.nombre.trim(), url: enlace.url.trim(), estado: 'listo' }])
    setEnlace(null)
  }

  const listos = borradores.filter((b) => b.estado === 'listo')
  const subiendo = borradores.some((b) => b.estado === 'subiendo')
  const total = a.entregables.length + listos.length
  const cambioTotal = useCambio(total)
  const cruceAgregar = useCruce(!!enlace)
  // Entregables guardados y borradores en una sola lista: lo que se agrega o se quita entra y sale
  const archivos = useListaPresente([...a.entregables.map((e) => ({ ...e, guardado: true })), ...borradores],
    (x) => `${x.guardado ? 'g' : 'b'}${x.id}`)

  const entregar = useMutation({
    mutationFn: () => api(ACTIVIDAD_ENTREGAR(a.id), { metodo: 'POST',
      datos: { entregables: listos.map(({ nombre: n, tipo, url }) => ({ nombre: n, tipo, url })) } }),
    onSuccess: (actualizada) => {
      setBorradores([])
      cliente.setQueryData(['actividad', a.id], (previa) => ({ ...previa, ...actualizada }))
      onCambio()
      aviso('Entregada: la actividad quedó como terminada')
    },
    onError: (e) => aviso(e.message),
  })
  const anular = useMutation({
    mutationFn: () => api(ACTIVIDAD_ESTADO(a.id), { metodo: 'POST', datos: { estado: 'en_proceso' } }),
    onSuccess: () => { onCambio(); aviso('Entrega anulada: la actividad volvió a «en proceso»') },
    onError: (e) => aviso(e.message),
  })
  const quitar = useMutation({
    mutationFn: (entregable) => api(ACTIVIDAD_ENTREGABLE(a.id, entregable.id), { metodo: 'DELETE' }),
    onSuccess: () => { onCambio(); aviso('Entregable quitado') },
    onError: (e) => aviso(e.message),
  })
  const confirmarQuitar = async (e) => {
    if (await confirmar({ titulo: 'Quitar entregable', mensaje: `¿Quitar «${e.nombre}» de la actividad?`, aceptar: 'Quitar', peligro: true })) {
      quitar.mutate(e)
    }
  }
  const confirmarAnular = async () => {
    if (await confirmar({ titulo: 'Anular entrega', mensaje: 'La actividad volverá a «en proceso» para que cambies lo que entregaste.', aceptar: 'Anular entrega' })) {
      anular.mutate()
    }
  }

  const soltar = (e) => {
    e.preventDefault(); setArrastrando(false)
    if (puedeEntregar && e.dataTransfer.files?.length) agregarArchivos([...e.dataTransfer.files])
  }

  return (
    <section className={`entrega${arrastrando ? ' arrastrando' : ''}`} aria-label={puedeAvanzar ? 'Tu trabajo' : 'Entregables'}
      onDragOver={(e) => { if (puedeEntregar) { e.preventDefault(); setArrastrando(true) } }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setArrastrando(false)} onDrop={soltar}>
      <div className="row entre entrega-cab">
        <h3 className="op-tit"><Paperclip size={16} aria-hidden="true" />{puedeAvanzar ? 'Tu trabajo' : 'Entregables'}: <span className={`cifra-mov ${cambioTotal}`}>{total}</span></h3>
        {terminada ? <span className="tag ok aparece"><CheckCircle2 size={13} /> Entregada</span>
          : vencida(a) ? <span className="tag bad">Sin entregar, vencida</span> : <span className="tag">Asignada</span>}
      </div>

      {archivos.length ? (
        <ul className="archivos-entrega">
          {archivos.map((p) => {
            const e = p.item
            const sale = clasePresencia(p)
            return e.guardado ? (
              <li key={p.clave} className={sale.trim() || undefined}>
                <IconoArchivo archivo={e} />
                <span className="flex1 archivo-texto">
                  <BotonArchivo archivo={e} onVer={setViendo} />
                  <small>{nombre(e.usuario)}, {fechaHora(e.fecha_registro)}</small>
                </span>
                {puedeEntregar && (esLider || e.usuario === usuario.id) && (
                  <button className="btn-icono" aria-label={`Quitar ${e.nombre}`} title="Quitar" disabled={quitar.isPending} aria-busy={quitar.isPending}
                    onClick={() => confirmarQuitar(e)}><Trash2 size={16} /></button>
                )}
              </li>
            ) : (
              <li key={p.clave} className={`borrador ${e.estado}${sale}`}>
                {e.estado === 'subiendo' ? <span className="icono-archivo"><LoaderCircle className="gira" size={18} /></span> : <IconoArchivo archivo={e} />}
                <span className="flex1 archivo-texto">
                  {e.estado === 'listo' ? <BotonArchivo archivo={e} onVer={setViendo} /> : <span className="archivo-nombre">{e.nombre}</span>}
                  <small>{e.estado === 'subiendo' ? 'Subiendo…' : e.estado === 'error' ? e.error : 'Sin entregar; se guarda al marcarla como terminada'}</small>
                </span>
                <button className="btn-icono" aria-label={`Quitar ${e.nombre}`} title="Quitar" onClick={() => quitarBorrador(e.id)}><X size={16} /></button>
              </li>
            )
          })}
        </ul>
      ) : <p className="sub entrega-vacia aparece">{puedeEntregar ? 'Aún no agregas archivos ni enlaces.' : 'Aún sin entregables.'}</p>}

      {puedeEntregar && (
        <>
          {/* Archivo o enlace, como en la evidencia: la zona punteada abre el selector y también recibe lo que se suelta
              (el soltar lo atiende toda la sección) */}
          <div className="evidencia entrega-agregar">
            <Interruptor className="interruptor-blanco chico" etiqueta="Qué agregar" valor={enlace ? 'enlace' : 'archivo'}
              onCambio={(m) => setEnlace(m === 'enlace' ? (enlace ?? { nombre: '', url: '' }) : null)} opciones={[
                { valor: 'archivo', etiqueta: 'Archivo', icono: Paperclip },
                { valor: 'enlace', etiqueta: 'Enlace', icono: Link2 },
              ]} />
            {enlace ? (
              <form className={`frm entrega-enlace ${cruceAgregar}`} onSubmit={agregarEnlace} noValidate {...formulario}>
                <label>Nombre del enlace *<input autoFocus value={enlace.nombre} maxLength={200} placeholder="Ej. Prototipo en Figma"
                  onChange={(e) => { setEnlace({ ...enlace, nombre: e.target.value }); limpiar('enlace_nombre') }} {...invalido(errores, 'enlace_nombre')} />
                  <ErrorCampo campo="enlace_nombre" errores={errores} /></label>
                <label>Enlace *<input type="url" value={enlace.url} placeholder="https://…"
                  onChange={(e) => { setEnlace({ ...enlace, url: e.target.value }); limpiar('enlace_url') }} {...invalido(errores, 'enlace_url')} />
                  <ErrorCampo campo="enlace_url" errores={errores} /></label>
                <div className="w row acciones-enlace">
                  <button type="button" className="btn ghost chico" onClick={() => setEnlace(null)}>Cancelar</button>
                  <button className="btn chico">Agregar enlace</button>
                </div>
              </form>
            ) : (
              <button type="button" className={`evidencia-soltar${arrastrando ? ' arrastrando' : ''} ${cruceAgregar}`} onClick={() => selector.current?.click()}>
                <Upload size={18} aria-hidden="true" /><span><b>Agrega tus archivos</b><small>Puedes elegir varios, máximo 10 MB cada uno, o arrastrarlos aquí.</small></span>
              </button>
            )}
            <input ref={selector} type="file" multiple hidden onChange={(e) => { agregarArchivos([...e.target.files]); e.target.value = '' }} />
          </div>
          <button className="btn entrega-boton" disabled={!total || subiendo || entregar.isPending} onClick={() => entregar.mutate()}>
            <CheckCircle2 size={17} /> {entregar.isPending ? 'Entregando…' : subiendo ? 'Esperando a que suban los archivos…' : 'Marcar como terminada'}
          </button>
          <p className="sub entrega-nota">
            {total ? 'Al marcarla como terminada se guardan tus archivos y enlaces y se avisa a quien la asignó.'
              : 'Para marcarla como terminada agrega al menos un archivo o enlace.'}
          </p>
        </>
      )}
      {terminada && puedeAvanzar && (
        <button className="btn ghost entrega-boton" disabled={anular.isPending} aria-busy={anular.isPending} onClick={confirmarAnular}><Undo2 size={16} /> Anular entrega</button>
      )}
      {viendo && <VistaPrevia archivo={viendo} onCerrar={() => setViendo(null)} />}
    </section>
  )
}

// Nombre del archivo: los que tienen vista previa se abren en la página; los enlaces, en otra pestaña
function BotonArchivo({ archivo, onVer }) {
  if (archivo.tipo === 'enlace') {
    return <a className="archivo-nombre" href={archivo.url} target="_blank" rel="noreferrer">{archivo.nombre}</a>
  }
  return <button type="button" className="archivo-nombre enlace-boton" onClick={() => onVer(archivo)}>{archivo.nombre}</button>
}
