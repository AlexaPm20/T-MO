// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Archive, CircleDollarSign, Pencil, PiggyBank, Plus, Receipt, Trash2, TrendingUp, Wallet } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { GASTO, GASTO_APROBAR, GASTO_ARCHIVAR, GASTO_RECHAZAR, GASTOS, GASTOS_DEL_PROYECTO, PROYECTO_PRESUPUESTO } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import TextoAviso from '../TextoAviso'
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import CampoEvidencia from '../../componentes/CampoEvidencia'
import CampoMoneda from '../../componentes/CampoMoneda'
import Encabezado from '../../componentes/Encabezado'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'
import Selector from '../../componentes/Selector'
import { Alternar } from '../../componentes/BarraFiltros'
import SelectorFecha from '../../componentes/SelectorFecha'
import Ticket, { BotonArchivar, Evidencia, TicketParte } from '../../componentes/Ticket'

// Utilidades
import { fechaNumerica, hoyIso, moneda } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import { monto, obligatorio } from '../../utilidades/reglas'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import Indicador from '../../layout/Indicador'
import { clasePresencia, useCambio, useListaPresente } from '../presenciaLista'

const URL_VALIDA = /^https?:\/\/\S+$/i
const ESTADOS_GASTO = {
  pendiente: { etiqueta: 'Pendiente', clase: 'warn' },
  aprobado: { etiqueta: 'Aprobado', clase: 'ok' },
  rechazado: { etiqueta: 'Rechazado', clase: 'bad' },
}
const estadoDe = (gasto) => gasto?.estado ?? 'aprobado'

// Presupuesto del proyecto activo: resumen, gastos registrados, validación y alta de gastos.
export default function PresupuestoPage() {
  const { proyecto, rol } = useProyectoActivo()
  const esLider = rol === 'lider'
  const miembros = useMiembros(proyecto?.id)
  const [params, setParams] = useSearchParams()
  const [registrando, setRegistrando] = useState(false)
  const [editando, setEditando] = useState(null)
  const [viendo, setViendo] = useState(null)
  const [rechazando, setRechazando] = useState(null)
  const [categoria, setCategoria] = useState('')
  const [archivados, setArchivados] = useState(false)

  const { data: presupuesto, error: errorResumen, isLoading: cargandoResumen } = useQuery({
    queryKey: ['presupuesto', proyecto?.id],
    queryFn: () => api(PROYECTO_PRESUPUESTO(proyecto.id)),
    enabled: !!proyecto,
  })
  const { data: gastos = [], isLoading, error } = useQuery({
    queryKey: ['gastos', proyecto?.id, archivados],
    queryFn: () => api(GASTOS_DEL_PROYECTO(proyecto.id, archivados)),
    enabled: !!proyecto,
  })
  // Los gastos que se registran o se archivan entran y salen; las cifras del resumen hacen un relevo al cambiar
  const filas = useListaPresente(categoria ? gastos.filter((g) => g.categoria === categoria) : gastos)
  const resumen = presupuesto?.resumen
  const cambioTotal = useCambio(resumen?.presupuesto)
  const cambioUsado = useCambio(resumen?.utilizado)
  const cambioDisponible = useCambio(resumen?.disponible)
  const pendientes = gastos.filter((g) => estadoDe(g) === 'pendiente')
  const totalPendiente = pendientes.reduce((suma, g) => suma + Number(g.monto || 0), 0)

  // Una notificación de gasto puede abrir directamente su ticket.
  useEffect(() => {
    const id = Number(params.get('gasto'))
    if (!id || !gastos.length) return
    const gasto = gastos.find((g) => g.id === id)
    if (!gasto) return
    setViendo(gasto)
    setParams({}, { replace: true })
  }, [params, gastos, setParams])

  if (!proyecto) {
    return <><Encabezado titulo="Presupuesto" /><EstadoContenido titulo="Aún no participas en ningún proyecto."
      descripcion="Cuando te inviten a uno, su presupuesto y sus gastos aparecerán aquí." /></>
  }

  const r = presupuesto?.resumen
  const usado = Math.min(100, Math.max(0, Number(r?.porcentaje_utilizado ?? 0)))
  const categorias = presupuesto?.categorias ?? []
  const visibles = categoria ? gastos.filter((g) => g.categoria === categoria) : gastos
  const elegido = viendo && gastos.find((g) => g.id === viendo.id)

  return (
    <>
      <Encabezado titulo="Presupuesto" sub={`Control de gastos y presupuesto disponible de ${proyecto.nombre}.`}>
        <button className="btn" onClick={() => setRegistrando(true)}><Plus size={16} /> Registrar gasto</button>
      </Encabezado>

      <div className="op-pagina">
      {errorResumen ? <EstadoContenido error titulo="No se pudo cargar el presupuesto"
        descripcion="Revisa tu conexión y vuelve a intentarlo." /> : (
        <div className="bento op-kpis op-kpis-dinero kpis-compactas" aria-busy={cargandoResumen || undefined}>
          <Indicador className="b-3" icono={Wallet} titulo="Presupuesto total" valor={r ? <span className={`cifra-mov ${cambioTotal}`}>{moneda(r.presupuesto)}</span> : cargandoResumen ? <Esqueleto forma="cifra" /> : '—'} />
          <Indicador className="b-5" icono={TrendingUp} titulo="Utilizado" valor={r ? <span className={`cifra-mov ${cambioUsado}`}>{moneda(r.utilizado)}</span> : cargandoResumen ? <Esqueleto forma="cifra" /> : '—'}
            nota={r ? `${Number(r.porcentaje_utilizado).toFixed(1)}% en ${r.gastos} ${r.gastos === 1 ? 'gasto' : 'gastos'}` : undefined}>
            <div className="bar" aria-hidden="true"><i style={{ width: `${usado}%` }} /></div>
          </Indicador>
          <Indicador className={`b-4${Number(r?.disponible) < 0 ? ' sobregiro' : ''}`} icono={PiggyBank}
            titulo={Number(r?.disponible) < 0 ? 'Sobregiro' : 'Disponible'} valor={r ? <span className={`cifra-mov ${cambioDisponible}`}>{moneda(r.disponible)}</span> : cargandoResumen ? <Esqueleto forma="cifra" /> : '—'} />
        </div>
      )}

      {/* Tabla de gastos; al elegir uno, su ticket se abre a la derecha */}
      <div className={`con-detalle${elegido ? ' abierto' : ''}`}>
        <div className="card columna">
          <div className="row entre envuelve filtros-gasto">
            <h2 className="op-tit"><Receipt size={16} aria-hidden="true" />{archivados ? 'Gastos archivados' : 'Gastos'}{categoria && <span className="sub"> ({visibles.length} de {gastos.length})</span>}</h2>
            {!archivados && pendientes.length > 0 && (
              <span className="tag warn" title="No descuentan presupuesto hasta que el líder los apruebe">
                {pendientes.length} por validar · {moneda(totalPendiente)}
              </span>
            )}
            <span className="flex1" />
            <Selector className="chico filtro-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Filtrar por categoría">
              <option value="">Todas las categorías</option>
              {categorias.map((c) => <option key={c.categoria} value={c.categoria} data-detalle={`${c.gastos}, ${moneda(c.total)}`}>{c.categoria}</option>)}
            </Selector>
            <Alternar activo={archivados} onCambio={(v) => { setArchivados(v); setViendo(null) }} icono={Archive} etiqueta="Archivados" />
          </div>
          {error ? <EstadoContenido error compacto titulo="No se pudieron cargar los gastos"
            descripcion="Revisa tu conexión y vuelve a intentarlo." /> : isLoading ? <Esqueleto forma="tabla" className="mt" etiqueta="Cargando gastos" /> : filas.length ? (
            <div className="tabla desplaza mt">
              <table className="tabla-media">
                <thead><tr><th>Concepto</th><th>Categoría</th><th>Registró</th><th>Fecha</th><th>Estado</th><th className="num">Monto</th></tr></thead>
                <tbody className="escalonada">
                  {filas.map(({ item: g, clave, ...p }) => {
                    const estado = estadoDe(g)
                    const etiqueta = ESTADOS_GASTO[estado] ?? ESTADOS_GASTO.aprobado
                    return <tr key={clave} className={`clic${g.id === elegido?.id ? ' elegido' : ''}${clasePresencia(p)}`} tabIndex={0} onClick={() => setViendo(g)}
                      onKeyDown={(e) => e.key === 'Enter' && setViendo(g)}>
                      <td><b>{g.concepto}</b></td>
                      <td><span className="tag">{g.categoria}</span></td>
                      <td><div className="fila-gasto"><Avatar nombre={miembros.nombre(g.usuario)} />{miembros.nombre(g.usuario)}</div></td>
                      <td className="fecha-num">{fechaNumerica(g.fecha_gasto)}</td>
                      <td><span className={`tag ${etiqueta.clase}`}>{etiqueta.etiqueta}</span></td>
                      <td className="num"><b>{moneda(g.monto, 2)}</b></td>
                    </tr>
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EstadoContenido compacto className="aparece" icono={CircleDollarSign}
              titulo={gastos.length ? <>No hay gastos en la categoría <b className="resalte">{categoria}</b>.</>
                : archivados ? 'No hay gastos archivados.' : 'Aún no hay gastos registrados en este proyecto.'}
              descripcion={gastos.length ? 'Prueba con otra categoría.' : 'Registra uno con el botón Registrar gasto.'} />
          )}
        </div>
        {elegido && <DetalleGasto key={elegido.id} gasto={elegido} esLider={esLider} proyectoId={proyecto.id}
          onCerrar={() => setViendo(null)} onEditar={(g) => { setViendo(null); setEditando(g) }} onRechazar={(g) => setRechazando(g)} />}
      </div>
      </div>

      {registrando && <FormGasto proyectoId={proyecto.id} categorias={categorias.map((c) => c.categoria)} onCerrar={() => setRegistrando(false)} />}
      {editando && <FormGasto gasto={editando} proyectoId={proyecto.id} categorias={categorias.map((c) => c.categoria)} onCerrar={() => setEditando(null)} />}
      {rechazando && <RechazarGasto gasto={rechazando} onCerrar={() => setRechazando(null)} onRechazado={() => setViendo(null)} />}
    </>
  )
}

// Detalle de un gasto: ticket a la derecha de la tabla donde resalta la evidencia
function DetalleGasto({ gasto, proyectoId, esLider, onCerrar, onEditar, onRechazar }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const estado = estadoDe(gasto)
  const etiqueta = ESTADOS_GASTO[estado] ?? ESTADOS_GASTO.aprobado
  const propio = gasto.usuario === usuario?.id
  const puedeEditar = propio && ['pendiente', 'rechazado'].includes(estado)
  const puedeAprobar = esLider && estado === 'pendiente'
  const puedeArchivar = esLider && estado === 'aprobado'

  const refrescar = () => {
    for (const clave of ['gastos', 'presupuesto', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
  }
  const aprobar = useMutation({
    mutationFn: () => api(GASTO_APROBAR(gasto.id), { metodo: 'POST' }),
    onSuccess: () => { refrescar(); aviso('Gasto aprobado; ya cuenta en el presupuesto'); onCerrar() },
    onError: (e) => aviso(e.message),
  })
  const eliminar = useMutation({
    mutationFn: () => api(GASTO(gasto.id), { metodo: 'DELETE' }),
    onSuccess: () => { refrescar(); aviso('Gasto eliminado'); onCerrar() },
    onError: (e) => aviso(e.message),
  })
  const archivar = useMutation({
    mutationFn: () => api(GASTO_ARCHIVAR(gasto.id), { metodo: 'POST', datos: { archivado: !gasto.archivado } }),
    onSuccess: (g) => {
      refrescar()
      aviso(g.archivado ? 'Gasto archivado (sigue contando en el presupuesto)' : 'Gasto desarchivado')
      onCerrar()
    },
    onError: (e) => aviso(e.message),
  })
  const alternarArchivo = async () => {
    if (!gasto.archivado && !await confirmar({ titulo: 'Archivar gasto', aceptar: 'Archivar',
      mensaje: `¿Archivar «${gasto.concepto}»? Seguirá contando en el presupuesto y podrás desarchivarlo.` })) return
    archivar.mutate()
  }
  const confirmarEliminar = async () => {
    if (await confirmar({ titulo: 'Eliminar gasto', aceptar: 'Eliminar', peligro: true,
      mensaje: `¿Eliminar «${gasto.concepto}»? Esta acción no se puede deshacer.` })) eliminar.mutate()
  }

  return (
    <Ticket titulo={gasto.concepto} onCerrar={onCerrar}
      etiquetas={<span className={`tag ${etiqueta.clase}`}>{etiqueta.etiqueta}</span>}
      pie={
        <div className="ticket-pie-gasto">
          <div className="ticket-estado">
            <span className="sub nota-gasto">
              {estado === 'pendiente' ? 'Esperando validación del líder'
                : estado === 'rechazado' ? `Rechazado: ${gasto.nota_validacion || 'sin motivo'}`
                  : gasto.archivado ? 'Aprobado y archivado; sigue contando' : `Aprobado${gasto.validado_por_nombre ? ` por ${gasto.validado_por_nombre}` : ''}`}
            </span>
            {puedeArchivar && <BotonArchivar archivado={gasto.archivado} cargando={archivar.isPending} onClick={alternarArchivo} />}
          </div>
          {(puedeEditar || puedeAprobar) && <div className="acciones-gasto">
            {puedeEditar && <button type="button" className="btn ghost chico" onClick={() => onEditar(gasto)}><Pencil size={15} /> Corregir</button>}
            {puedeEditar && <button type="button" className="btn ghost chico peligro-suave" onClick={confirmarEliminar} disabled={eliminar.isPending}><Trash2 size={15} /> Eliminar</button>}
            {puedeAprobar && <button type="button" className="btn chico" onClick={() => aprobar.mutate()} disabled={aprobar.isPending}>Aprobar</button>}
            {puedeAprobar && <button type="button" className="btn ghost chico peligro-suave" onClick={() => onRechazar(gasto)}>Rechazar</button>}
          </div>}
        </div>
      }
      destacado={moneda(gasto.monto, 2)}>
      <TicketParte titulo="Evidencia">
        <Evidencia url={gasto.evidencia} grande />
      </TicketParte>
      {gasto.detalles && (
        <TicketParte titulo="Descripción">
          <p className="ticket-texto">{gasto.detalles}</p>
        </TicketParte>
      )}
    </Ticket>
  )
}

// Motivo obligatorio para rechazar un gasto
function RechazarGasto({ gasto, onCerrar, onRechazado }) {
  const cliente = useQueryClient()
  const [nota, setNota] = useState('')
  const [error, setError] = useState('')
  const rechazar = useMutation({
    mutationFn: () => api(GASTO_RECHAZAR(gasto.id), { metodo: 'POST', datos: { nota: nota.trim() } }),
    onSuccess: () => {
      for (const clave of ['gastos', 'presupuesto', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, gasto.proyecto] })
      aviso('Gasto rechazado; el miembro puede corregirlo')
      onRechazado?.()
      onCerrar()
    },
    onError: (e) => setError(e.message),
  })
  const enviar = (e) => {
    e.preventDefault()
    if (!nota.trim()) return setError('Escribe el motivo del rechazo.')
    setError('')
    rechazar.mutate()
  }
  return (
    <Modal titulo="Rechazar gasto" ancho={520} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <p className="sub">Explica por qué no se puede validar «{gasto.concepto}». El miembro podrá corregirlo y reenviarlo.</p>
        <div className="frm">
          <label className="w">Motivo *<textarea rows={3} autoFocus value={nota} maxLength={1000} onChange={(e) => { setNota(e.target.value); setError('') }} />
            {error && <span className="error">{error}</span>}</label>
        </div>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn peligro" disabled={rechazar.isPending}>{rechazar.isPending ? 'Rechazando…' : 'Rechazar gasto'}</button>
        </div>
      </form>
    </Modal>
  )
}

// Registra o corrige un gasto contra el presupuesto del proyecto
function FormGasto({ proyectoId, categorias, gasto, onCerrar }) {
  const cliente = useQueryClient()
  const esEdicion = Boolean(gasto?.id)
  const [v, setV] = useState({
    concepto: gasto?.concepto ?? '', monto: gasto?.monto ?? '', categoria: gasto?.categoria ?? '',
    fecha_gasto: gasto?.fecha_gasto ?? hoyIso(), evidencia: gasto?.evidencia ?? '', detalles: gasto?.detalles ?? '',
  })
  const revisar = () => ({
    concepto: obligatorio(v.concepto, 'Escribe el concepto del gasto.'),
    monto: monto(v.monto),
    categoria: obligatorio(v.categoria, 'Escribe la categoría.'),
    fecha_gasto: !v.fecha_gasto ? 'Elige la fecha del gasto.' : v.fecha_gasto > hoyIso() ? 'La fecha no puede ser futura.' : '',
    evidencia: !v.evidencia.trim() ? 'Sube el ticket o la factura, o agrega su enlace.' : !URL_VALIDA.test(v.evidencia.trim()) ? 'Escribe un enlace que empiece con http:// o https://.' : '',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const asignar = (campo) => (valor) => { setV({ ...v, [campo]: valor }); limpiar(campo) }
  const cambiar = (campo) => (e) => asignar(campo)(e.target.value)
  const [subiendo, setSubiendo] = useState(false)

  const guardar = useMutation({
    mutationFn: () => api(esEdicion ? GASTO(gasto.id) : GASTOS, { metodo: esEdicion ? 'PATCH' : 'POST', datos: {
      concepto: v.concepto.trim(), monto: v.monto, categoria: v.categoria.trim(), fecha_gasto: v.fecha_gasto,
      evidencia: v.evidencia.trim(), detalles: v.detalles.trim() || null, proyecto: proyectoId,
    } }),
    onSuccess: (g) => {
      for (const clave of ['gastos', 'presupuesto', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(esEdicion ? 'Gasto corregido; queda pendiente de validación' : (g?.estado === 'aprobado' ? 'Gasto registrado' : 'Gasto registrado; el líder debe validarlo'))
      onCerrar()
    },
    onError: (e) => deApi(e, { concepto: 'concepto', monto: 'monto', categoria: 'categoria', fecha_gasto: 'fecha_gasto', evidencia: 'evidencia', detalles: 'detalles' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    guardar.mutate()
  }

  return (
    <Modal titulo={esEdicion ? 'Corregir gasto' : 'Registrar gasto'} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm op-form">
          <label className="w">Concepto *<input value={v.concepto} maxLength={200} placeholder="Ej. Hosting del servidor" autoFocus
            onChange={cambiar('concepto')} {...invalido(errores, 'concepto')} />
            <ErrorCampo campo="concepto" errores={errores} /></label>
          <label>Monto *<CampoMoneda valor={v.monto} onChange={asignar('monto')} />
            <ErrorCampo campo="monto" errores={errores} /></label>
          <label>Categoría *<input value={v.categoria} maxLength={50} list="categorias-gasto" placeholder="Ej. Software"
            onChange={cambiar('categoria')} {...invalido(errores, 'categoria')} />
            <datalist id="categorias-gasto">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
            <ErrorCampo campo="categoria" errores={errores} /></label>
          <label className="w">Fecha del gasto *<SelectorFecha valor={v.fecha_gasto} max={hoyIso()} onCambio={asignar('fecha_gasto')} etiqueta="Elegir fecha del gasto"
            {...invalido(errores, 'fecha_gasto')} />
            <ErrorCampo campo="fecha_gasto" errores={errores} /></label>
        </div>
        <div className="frm op-form">
          <div className="w lbl">Evidencia *
            <CampoEvidencia valor={v.evidencia} onCambio={asignar('evidencia')} onSubiendo={setSubiendo} invalido={invalido(errores, 'evidencia')} />
            <ErrorCampo campo="evidencia" errores={errores} /></div>
          <label className="w">Descripción<textarea rows={3} maxLength={250} value={v.detalles} placeholder="Detalles del gasto (opcional)" onChange={cambiar('detalles')} />
            <small className="contador-campo">{v.detalles.length}/250</small></label>
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending || subiendo}>{guardar.isPending ? 'Guardando…' : subiendo ? 'Subiendo evidencia…' : esEdicion ? 'Guardar cambios' : 'Registrar gasto'}</button>
        </div>
      </form>
    </Modal>
  )
}
