// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { DatabaseZap, Rows3 } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_EXTRACCIONES } from '../api'

// Proyecto activo
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import { aviso } from '../../componentes/aviso'
import ErrorCampo from '../../componentes/ErrorCampo'
import Indicador from '../../layout/Indicador'
import SelectorFecha from '../../componentes/SelectorFecha'
import Modal from '../../componentes/Modal'

// Utilidades
import { fechaCorta, fechaHora, hoyIso } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import Selector from '../../componentes/Selector'

const TIPOS_CONJUNTO = { objetivo: 'Objetivo', entrenamiento: 'Entrenamiento', prueba: 'Prueba' }

// Crea y lista extracciones de datos
export default function Extracciones({ onEntrenar }) {
  const cliente = useQueryClient()
  const { proyectos } = useProyectoActivo()
  const [v, setV] = useState(() => ({ periodo_inicio: `${new Date().getFullYear()}-01-01`, periodo_fin: hoyIso(), proyecto: '', porcentaje_prueba: 30 }))
  const { errores, validar, limpiar, deApi } = useErrores()
  const [abierta, setAbierta] = useState(null)
  const { data: extracciones = [], isLoading } = useQuery({
    queryKey: ['analitica', 'extracciones'],
    queryFn: () => api(ANALITICA_EXTRACCIONES),
  })

  const extraer = useMutation({
    mutationFn: () => api(ANALITICA_EXTRACCIONES, { metodo: 'POST', datos: {
      ...v, proyecto: v.proyecto ? Number(v.proyecto) : null, porcentaje_prueba: Number(v.porcentaje_prueba) } }),
    onSuccess: (extraccion) => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso(`Extracción lista: ${extraccion.cantidad_registros} actividades`)
      setAbierta(extraccion)
    },
    onError: (e) => deApi(e, { periodo_inicio: 'periodo_inicio', periodo_fin: 'periodo_fin', proyecto: 'proyecto', porcentaje_prueba: 'porcentaje_prueba' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    const prueba = Number(v.porcentaje_prueba)
    if (!validar({
      periodo_inicio: !v.periodo_inicio ? 'Elige el inicio del periodo.' : '',
      periodo_fin: !v.periodo_fin ? 'Elige el fin del periodo.'
        : v.periodo_inicio && v.periodo_fin < v.periodo_inicio ? 'No puede ser anterior al inicio.' : '',
      porcentaje_prueba: v.porcentaje_prueba === '' || !(prueba >= 10 && prueba <= 50) ? 'Debe ser entre 10% y 50%.' : '',
    })) return
    extraer.mutate()
  }
  const asignar = (campo) => (valor) => {
    setV({ ...v, [campo]: valor })
    limpiar(campo)
  }
  const cambiar = (campo) => (e) => asignar(campo)(e.target.value)
  const nombreProyecto = (x) => x.estructura?.proyecto_nombre ?? 'Todos los proyectos'

  return (
    <div className="sis-bento sis-bento-llena llena">
      <form className="card s-8 ana-form" onSubmit={enviar} noValidate>
        <h2>Nueva extracción</h2>
        <p className="sub" style={{ marginTop: -8 }}>
          Toma las actividades que iniciaron en el periodo, las prepara para los modelos y las divide en entrenamiento y prueba.
        </p>
        <div className="frm c4">
          <label>Inicio del periodo *<SelectorFecha valor={v.periodo_inicio} max={v.periodo_fin || undefined} onCambio={asignar('periodo_inicio')} etiqueta="Elegir inicio del periodo" {...invalido(errores, 'periodo_inicio')} />
            <ErrorCampo campo="periodo_inicio" errores={errores} /></label>
          <label>Fin del periodo *<SelectorFecha valor={v.periodo_fin} min={v.periodo_inicio || undefined} onCambio={asignar('periodo_fin')} etiqueta="Elegir fin del periodo" {...invalido(errores, 'periodo_fin')} />
            <ErrorCampo campo="periodo_fin" errores={errores} /></label>
          <label>Proyecto
            <Selector value={v.proyecto} onChange={cambiar('proyecto')}>
              <option value="">Todos los proyectos</option>
              {proyectos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </Selector>
          </label>
          <label>% para prueba *<input type="number" min={10} max={50} value={v.porcentaje_prueba} onChange={cambiar('porcentaje_prueba')}
            {...invalido(errores, 'porcentaje_prueba')} />
            <ErrorCampo campo="porcentaje_prueba" errores={errores} /></label>
        </div>
        <p className="error" role="alert">{errores.general}</p>
        <div className="acciones">
          <button className="btn" disabled={extraer.isPending}>{extraer.isPending ? 'Extrayendo…' : 'Extraer y preparar'}</button>
        </div>
      </form>

      <div className="s-4 sis-pila kpis-compactas">
        <Indicador acento icono={DatabaseZap} titulo="Extracciones" valor={isLoading ? '—' : extracciones.length} />
        <Indicador icono={Rows3} titulo="Registros" valor={isLoading ? '—' : extracciones.reduce((s, x) => s + x.cantidad_registros, 0)} />
      </div>

      <div className="card s-12 columna sis-tabla-mosaico">
        <h2>Extracciones realizadas</h2>
        {isLoading ? <p className="sub">Cargando…</p> : extracciones.length ? (
          <div className="tabla desplaza"><table>
            <thead>
              <tr><th>#</th><th>Fecha</th><th>Periodo</th><th>Proyecto</th><th className="num">Registros</th>
                <th>Vencidas / a tiempo</th><th>Conjuntos</th></tr>
            </thead>
            <tbody>
              {extracciones.map((x) => (
                <tr key={x.id} className="clic" tabIndex={0} onClick={() => setAbierta(x)}
                  onKeyDown={(e) => e.key === 'Enter' && setAbierta(x)}>
                  <td>{x.id}</td>
                  <td>{fechaHora(x.fecha_extraccion)}</td>
                  <td>{fechaCorta(x.periodo_inicio)} – {fechaCorta(x.periodo_fin)}</td>
                  <td>{nombreProyecto(x)}</td>
                  <td className="num">{x.estructura?.registros_utiles ?? x.cantidad_registros} / {x.cantidad_registros}</td>
                  <td>{x.estructura?.clases ? `${x.estructura.clases.vencidas} / ${x.estructura.clases.no_vencidas}` : '—'}</td>
                  <td>{x.conjuntos.map((c) => TIPOS_CONJUNTO[c.tipo]).join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="sub">Aún no hay extracciones.</p>}
      </div>

      {abierta && (
        <DetalleExtraccion extraccion={abierta} proyecto={nombreProyecto(abierta)} onCerrar={() => setAbierta(null)}
          onEntrenar={() => onEntrenar(abierta.id)} />
      )}
    </div>
  )
}

// Detalle de una extracción y sus conjuntos
function DetalleExtraccion({ extraccion: x, proyecto, onCerrar, onEntrenar }) {
  const e = x.estructura ?? {}
  const fila = (etiqueta, valor) => <div className="row"><span className="sub etq ancha">{etiqueta}</span><span className="flex1">{valor}</span></div>
  return (
    <Modal titulo={`Extracción #${x.id}`} ancho={760} onCerrar={onCerrar}>
      <div className="list" style={{ marginTop: 12 }}>
        {fila('Fuente de origen', <code>{x.fuente}</code>)}
        {fila('Fecha de extracción', fechaHora(x.fecha_extraccion))}
        {fila('Periodo de información', `${fechaCorta(x.periodo_inicio)} – ${fechaCorta(x.periodo_fin)} · ${proyecto}`)}
        {fila('Registros obtenidos', `${x.cantidad_registros} (${e.registros_utiles ?? x.cantidad_registros} útiles, ${e.descartados ?? 0} descartados)`)}
        {e.clases && fila('Objetivo', `${e.objetivo}: ${e.clases.vencidas} vencidas y ${e.clases.no_vencidas} a tiempo`)}
      </div>

      {e.preparacion && (
        <>
          <h2 style={{ marginTop: 20 }}>Preparación de los datos</h2>
          <ol className="pasos">{e.preparacion.map((p) => <li key={p}>{p}</li>)}</ol>
        </>
      )}

      <h2 style={{ marginTop: 20 }}>Estructura y tipos de datos</h2>
      <div className="tabla"><table>
        <thead><tr><th>Columna</th><th>Tipo</th></tr></thead>
        <tbody>
          {Object.entries(x.tipos_datos ?? {}).map(([columna, tipo]) => (
            <tr key={columna}><td><code>{columna}</code></td><td>{String(tipo)}</td></tr>
          ))}
        </tbody>
      </table></div>

      <h2 style={{ marginTop: 20 }}>Conjuntos de datos</h2>
      {x.conjuntos.length ? (
        <div className="tabla"><table>
          <thead><tr><th>Conjunto</th><th className="num">Registros</th><th>Archivo</th></tr></thead>
          <tbody>
            {x.conjuntos.map((c) => (
              <tr key={c.id}>
                <td>{TIPOS_CONJUNTO[c.tipo]}</td>
                <td className="num">{c.cantidad_registros}</td>
                <td><a href={c.url} target="_blank" rel="noreferrer" download={c.nombre}>Descargar {c.nombre}</a></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <p className="sub">Esta extracción no generó conjuntos.</p>}

      <div className="acciones" style={{ marginTop: 16 }}>
        {e.columnas ? (
          <button className="btn" onClick={onEntrenar}>Entrenar un modelo con esta extracción</button>
        ) : <p className="nota flex1">Esta extracción no la preparó el sistema (es de ejemplo): no se puede usar para entrenar.</p>}
      </div>
    </Modal>
  )
}
