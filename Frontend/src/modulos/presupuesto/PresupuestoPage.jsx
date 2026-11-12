// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useMiembros } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import { GASTOS, GASTOS_DEL_PROYECTO, PROYECTO_PRESUPUESTO } from '../api'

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
import SelectorFecha from '../../componentes/SelectorFecha'
import VistaPrevia, { tieneVistaPrevia } from '../../componentes/VistaPrevia'

// Utilidades
import { fechaLarga, hoyIso, moneda } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

const URL_VALIDA = /^https?:\/\/\S+$/i

// Presupuesto del proyecto activo: resumen, gastos registrados y alta de gastos (solo líderes)
export default function PresupuestoPage() {
  const { proyecto } = useProyectoActivo()
  const miembros = useMiembros(proyecto?.id)
  const [registrando, setRegistrando] = useState(false)
  const [viendo, setViendo] = useState(null)

  const { data: presupuesto, error: errorResumen } = useQuery({
    queryKey: ['presupuesto', proyecto?.id],
    queryFn: () => api(PROYECTO_PRESUPUESTO(proyecto.id)),
    enabled: !!proyecto,
  })
  const { data: gastos = [], isLoading, error } = useQuery({
    queryKey: ['gastos', proyecto?.id],
    queryFn: () => api(GASTOS_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })

  if (!proyecto) {
    return <><Encabezado titulo="Presupuesto" /><div className="card vacio">Aún no participas en ningún proyecto.</div></>
  }

  const r = presupuesto?.resumen
  const usado = Math.min(100, Math.max(0, Number(r?.porcentaje_utilizado ?? 0)))
  const categorias = presupuesto?.categorias ?? []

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

      <div className="grid g2 llena mt">
        <div className="card columna">
          <h2>Gastos</h2>
          {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : gastos.length ? (
            <div className="tabla desplaza">
              <table className="tabla-media">
                <thead><tr><th>Concepto</th><th>Registró</th><th>Fecha</th><th>Evidencia</th><th className="num">Monto</th></tr></thead>
                <tbody>
                  {gastos.map((g) => (
                    <tr key={g.id} className="clic" tabIndex={0} onClick={() => setViendo(g)} onKeyDown={(e) => e.key === 'Enter' && setViendo(g)}>
                      <td><b>{g.concepto}</b><br /><span className="tag">{g.categoria}</span></td>
                      <td><div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><Avatar nombre={miembros.nombre(g.usuario)} />{miembros.nombre(g.usuario)}</div></td>
                      <td>{fechaLarga(g.fecha_gasto)}</td>
                      <td><a href={g.evidencia} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Ver ticket</a></td>
                      <td className="num"><b>{moneda(g.monto, 2)}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="vacio" style={{ margin: 'auto' }}>
              Aún no hay gastos registrados en este proyecto.
              <br /><br /><button className="btn" onClick={() => setRegistrando(true)}>Registrar el primero</button>
            </div>
          )}
        </div>

        <div className="card columna">
          <h2>Por categoría</h2>
          {categorias.length ? (
            <div className="desplaza">
              {categorias.map((c) => (
                <div key={c.categoria} className="metrica">
                  <span>{c.categoria} <span className="sub">· {c.gastos}</span></span>
                  <div className="bar" aria-hidden="true"><i style={{ width: `${Number(r?.utilizado) ? (Number(c.total) / Number(r.utilizado)) * 100 : 0}%` }} /></div>
                  <span>{moneda(c.total)}</span>
                </div>
              ))}
            </div>
          ) : <p className="sub">Las categorías aparecen al registrar gastos.</p>}
        </div>
      </div>

      {registrando && <FormGasto proyectoId={proyecto.id} categorias={categorias.map((c) => c.categoria)} onCerrar={() => setRegistrando(false)} />}
      {viendo && <DetalleGasto gasto={viendo} nombre={miembros.nombre(viendo.usuario)} onCerrar={() => setViendo(null)} />}
    </>
  )
}

// Detalle de un gasto
function DetalleGasto({ gasto, nombre, onCerrar }) {
  const [viendo, setViendo] = useState(false)
  const evidencia = { nombre: `Evidencia · ${gasto.concepto}`, url: gasto.evidencia }
  // Un archivo subido (foto, PDF, Word) se ve aquí mismo; un enlace se abre en otra pestaña
  const archivo = tieneVistaPrevia({ url: gasto.evidencia })
  return (
    <Modal titulo={gasto.concepto} ancho={520} onCerrar={onCerrar}>
      <dl className="detalle-datos">
        <div><dt>Monto</dt><dd><b>{moneda(gasto.monto, 2)}</b></dd></div>
        <div><dt>Categoría</dt><dd>{gasto.categoria}</dd></div>
        <div><dt>Fecha del gasto</dt><dd>{fechaLarga(gasto.fecha_gasto)}</dd></div>
        <div><dt>Registró</dt><dd>{nombre}</dd></div>
        {gasto.detalles && <div className="w"><dt>Descripción</dt><dd>{gasto.detalles}</dd></div>}
      </dl>
      <div className="acciones">
        {archivo ? <button className="btn sec" onClick={() => setViendo(true)}>Ver evidencia</button>
          : <a className="btn sec" href={gasto.evidencia} target="_blank" rel="noreferrer">Ver evidencia</a>}
        <button className="btn ghost" onClick={onCerrar}>Cerrar</button>
      </div>
      {viendo && <VistaPrevia archivo={evidencia} onCerrar={() => setViendo(false)} />}
    </Modal>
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
