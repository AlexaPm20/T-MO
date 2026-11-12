// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Archive, Receipt } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { GASTO_ARCHIVAR, GASTOS, GASTOS_DEL_PROYECTO, PROYECTO_PRESUPUESTO } from '../api'

// Proyecto activo
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'
import CampoEvidencia from '../../componentes/CampoEvidencia'
import CampoMoneda from '../../componentes/CampoMoneda'
import Encabezado from '../../componentes/Encabezado'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'
import Selector from '../../componentes/Selector'
import SelectorFecha from '../../componentes/SelectorFecha'
import Ticket, { BotonArchivar, Evidencia, Renglones, TicketParte } from '../../componentes/Ticket'

// Utilidades
import { fechaNumerica, hoyIso, moneda } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

const URL_VALIDA = /^https?:\/\/\S+$/i

// Presupuesto del proyecto activo: resumen, gastos registrados y alta de gastos (solo líderes)
export default function PresupuestoPage() {
  const { proyecto } = useProyectoActivo()
  const miembros = useMiembros(proyecto?.id)
  const [registrando, setRegistrando] = useState(false)
  const [viendo, setViendo] = useState(null)
  const [categoria, setCategoria] = useState('')
  const [archivados, setArchivados] = useState(false)

  const { data: presupuesto, error: errorResumen } = useQuery({
    queryKey: ['presupuesto', proyecto?.id],
    queryFn: () => api(PROYECTO_PRESUPUESTO(proyecto.id)),
    enabled: !!proyecto,
  })
  const { data: gastos = [], isLoading, error } = useQuery({
    queryKey: ['gastos', proyecto?.id, archivados],
    queryFn: () => api(GASTOS_DEL_PROYECTO(proyecto.id, archivados)),
    enabled: !!proyecto,
  })

  if (!proyecto) {
    return <><Encabezado titulo="Presupuesto" /><div className="card vacio">Aún no participas en ningún proyecto.</div></>
  }

  const r = presupuesto?.resumen
  const usado = Math.min(100, Math.max(0, Number(r?.porcentaje_utilizado ?? 0)))
  const categorias = presupuesto?.categorias ?? []
  const visibles = categoria ? gastos.filter((g) => g.categoria === categoria) : gastos
  const elegido = viendo && gastos.find((g) => g.id === viendo.id)

  return (
    <>
      <Encabezado titulo="Presupuesto" sub={`Control de gastos y presupuesto disponible · ${proyecto.nombre}`}>
        <button className="btn" onClick={() => setRegistrando(true)}>Registrar gasto</button>
      </Encabezado>

      {errorResumen ? <div className="card error">{errorResumen.message}</div> : (
        <div className="grid g3">
          <div className="card kpi"><span>Presupuesto total</span><b>{r ? moneda(r.presupuesto) : '—'}</b><span>asignado al proyecto</span></div>
          <div className="card kpi">
            <span>Utilizado</span><b>{r ? moneda(r.utilizado) : '—'}</b>
            <div className="bar" aria-hidden="true"><i style={{ width: `${usado}%` }} /></div>
            <span>{r ? `${Number(r.porcentaje_utilizado).toFixed(1)}% en ${r.gastos} ${r.gastos === 1 ? 'gasto' : 'gastos'}` : ''}</span>
          </div>
          <div className={`card kpi${Number(r?.disponible) < 0 ? ' sobregiro' : ''}`}>
            <span>Disponible</span><b>{r ? moneda(r.disponible) : '—'}</b>
            <span>{Number(r?.disponible) < 0 ? 'El proyecto rebasó su presupuesto' : 'por gastar'}</span>
          </div>
        </div>
      )}

      {/* Tabla de gastos; al elegir uno, su ticket se abre a la derecha */}
      <div className={`con-detalle mt${elegido ? ' abierto' : ''}`}>
        <div className="card columna">
          <div className="row entre envuelve" style={{ gap: 10 }}>
            <h2 style={{ margin: 0 }}>{archivados ? 'Gastos archivados' : 'Gastos'}{categoria && <span className="sub"> · {visibles.length} de {gastos.length}</span>}</h2>
            <span className="flex1" />
            <button className="chip chip-archivados" aria-pressed={archivados} onClick={() => { setArchivados(!archivados); setViendo(null) }}>
              <Archive size={14} /> Archivados
            </button>
            <Selector className="chico filtro-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Filtrar por categoría">
              <option value="">Todas las categorías</option>
              {categorias.map((c) => <option key={c.categoria} value={c.categoria} data-detalle={`${c.gastos} · ${moneda(c.total)}`}>{c.categoria}</option>)}
            </Selector>
          </div>
          {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : visibles.length ? (
            <div className="tabla desplaza mt">
              <table className="tabla-media">
                <thead><tr><th>Concepto</th><th>Categoría</th><th>Registró</th><th>Fecha</th><th>Evidencia</th><th className="num">Monto</th></tr></thead>
                <tbody>
                  {visibles.map((g) => (
                    <tr key={g.id} className={`clic${g.id === elegido?.id ? ' elegido' : ''}`} tabIndex={0} onClick={() => setViendo(g)}
                      onKeyDown={(e) => e.key === 'Enter' && setViendo(g)}>
                      <td><b>{g.concepto}</b></td>
                      <td><span className="tag">{g.categoria}</span></td>
                      <td><div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><Avatar nombre={miembros.nombre(g.usuario)} />{miembros.nombre(g.usuario)}</div></td>
                      <td className="fecha-num">{fechaNumerica(g.fecha_gasto)}</td>
                      <td><button type="button" className="enlace-boton enlace-tabla" onClick={(e) => { e.stopPropagation(); setViendo(g) }}>Ver ticket</button></td>
                      <td className="num"><b>{moneda(g.monto, 2)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="vacio" style={{ margin: 'auto' }}>
              {gastos.length ? <>No hay gastos en la categoría <b className="resalte">{categoria}</b>.</>
                : archivados ? 'No hay gastos archivados.' : 'Aún no hay gastos registrados en este proyecto.'}
            </p>
          )}
        </div>
        {elegido && <DetalleGasto key={elegido.id} gasto={elegido} proyectoId={proyecto.id} nombre={miembros.nombre(elegido.usuario)} onCerrar={() => setViendo(null)} />}
      </div>

      {registrando && <FormGasto proyectoId={proyecto.id} categorias={categorias.map((c) => c.categoria)} onCerrar={() => setRegistrando(false)} />}
    </>
  )
}

// Detalle de un gasto: ticket a la derecha de la tabla, con el mismo diseño que el de los incidentes
function DetalleGasto({ gasto, proyectoId, nombre, onCerrar }) {
  const cliente = useQueryClient()
  const archivar = useMutation({
    mutationFn: () => api(GASTO_ARCHIVAR(gasto.id), { metodo: 'POST', datos: { archivado: !gasto.archivado } }),
    onSuccess: (g) => {
      cliente.invalidateQueries({ queryKey: ['gastos', proyectoId] })
      aviso(g.archivado ? 'Gasto archivado (sigue contando en el presupuesto)' : 'Gasto desarchivado')
      onCerrar()
    },
    onError: (e) => aviso(e.message),
  })
  return (
    <Ticket marca="Gasto" icono={Receipt} titulo={gasto.concepto} onCerrar={onCerrar}
      pie={<div className="ticket-estado"><span className="sub" style={{ margin: 0, fontWeight: 400, fontSize: 13 }}>
        {gasto.archivado ? 'Archivado · sigue contando en el presupuesto' : 'Registrado en el presupuesto'}</span>
        <BotonArchivar archivado={gasto.archivado} cargando={archivar.isPending} onClick={() => archivar.mutate()} /></div>}
      destacado={moneda(gasto.monto, 2)} etiquetas={<span className="tag">{gasto.categoria}</span>}>
      <TicketParte>
        {gasto.detalles && (
          <>
            <h3 className="ticket-sub">Descripción</h3>
            <p className="ticket-texto">{gasto.detalles}</p>
          </>
        )}
        <Renglones filas={[['Categoría', gasto.categoria], ['Fecha del gasto', fechaNumerica(gasto.fecha_gasto)], ['Registró', nombre],
          ['Monto', moneda(gasto.monto, 2)]]} />
      </TicketParte>
      <TicketParte titulo="Evidencia">
        <Evidencia url={gasto.evidencia} />
      </TicketParte>
    </Ticket>
  )
}

// Registra un gasto contra el presupuesto del proyecto
function FormGasto({ proyectoId, categorias, onCerrar }) {
  const cliente = useQueryClient()
  const [v, setV] = useState({ concepto: '', monto: '', categoria: '', fecha_gasto: hoyIso(), evidencia: '', detalles: '' })
  const { errores, validar, limpiar, deApi } = useErrores()
  const asignar = (campo) => (valor) => { setV({ ...v, [campo]: valor }); limpiar(campo) }
  const cambiar = (campo) => (e) => asignar(campo)(e.target.value)
  const [subiendo, setSubiendo] = useState(false)

  const guardar = useMutation({
    mutationFn: () => api(GASTOS, { metodo: 'POST', datos: {
      concepto: v.concepto.trim(), monto: v.monto, categoria: v.categoria.trim(), fecha_gasto: v.fecha_gasto,
      evidencia: v.evidencia.trim(), detalles: v.detalles.trim() || null, proyecto: proyectoId,
    } }),
    onSuccess: () => {
      for (const clave of ['gastos', 'presupuesto', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso('Gasto registrado')
      onCerrar()
    },
    onError: (e) => deApi(e, { concepto: 'concepto', monto: 'monto', categoria: 'categoria', fecha_gasto: 'fecha_gasto', evidencia: 'evidencia', detalles: 'detalles' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar({
      concepto: !v.concepto.trim() ? 'Escribe el concepto del gasto.' : '',
      monto: !(Number(v.monto) > 0) ? 'Escribe un monto mayor a cero.' : '',
      categoria: !v.categoria.trim() ? 'Escribe la categoría.' : '',
      fecha_gasto: !v.fecha_gasto ? 'Elige la fecha del gasto.' : v.fecha_gasto > hoyIso() ? 'La fecha no puede ser futura.' : '',
      evidencia: !v.evidencia.trim() ? 'Sube el ticket o la factura, o agrega su enlace.' : !URL_VALIDA.test(v.evidencia.trim()) ? 'Escribe un enlace que empiece con http:// o https://.' : '',
    })) return
    guardar.mutate()
  }

  return (
    <Modal titulo="Registrar gasto" onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <div className="frm">
          <label className="w">Concepto *<input value={v.concepto} maxLength={200} placeholder="Ej. Hosting del servidor" autoFocus
            onChange={cambiar('concepto')} {...invalido(errores, 'concepto')} />
            <ErrorCampo campo="concepto" errores={errores} /></label>
          <label>Monto *<CampoMoneda valor={v.monto} onChange={asignar('monto')} />
            <ErrorCampo campo="monto" errores={errores} /></label>
          <label>Categoría *<input value={v.categoria} maxLength={50} list="categorias-gasto" placeholder="Ej. Software"
            onChange={cambiar('categoria')} {...invalido(errores, 'categoria')} />
            <datalist id="categorias-gasto">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
            <ErrorCampo campo="categoria" errores={errores} /></label>
          <label>Fecha del gasto *<SelectorFecha valor={v.fecha_gasto} max={hoyIso()} onCambio={asignar('fecha_gasto')} etiqueta="Elegir fecha del gasto"
            {...invalido(errores, 'fecha_gasto')} />
            <ErrorCampo campo="fecha_gasto" errores={errores} /></label>
          {/* div y no label: dentro hay botones (archivo / enlace) */}
          <div className="w lbl">Evidencia *
            <CampoEvidencia valor={v.evidencia} onCambio={asignar('evidencia')} onSubiendo={setSubiendo} invalido={invalido(errores, 'evidencia')} />
            <ErrorCampo campo="evidencia" errores={errores} /></div>
          <label className="w">Descripción<textarea rows={3} value={v.detalles} placeholder="Detalles del gasto (opcional)" onChange={cambiar('detalles')} /></label>
        </div>
        <p className="error" role="alert">{errores.general}</p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending || subiendo}>{guardar.isPending ? 'Guardando…' : subiendo ? 'Subiendo evidencia…' : 'Registrar gasto'}</button>
        </div>
      </form>
    </Modal>
  )
}
