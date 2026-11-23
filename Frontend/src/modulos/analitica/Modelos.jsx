// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_ALGORITMOS, ANALITICA_EXTRACCIONES, ANALITICA_MODELOS } from '../api'

// Componentes
import TextoAviso from '../TextoAviso'
import { clasePresencia, useCruce, useListaPresente } from '../presenciaLista'
import { aviso } from '../../componentes/aviso'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'

// Utilidades
import { fechaCorta, fechaHora, porcentaje } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

// Archivos del módulo
import { BarraMetrica, Importancia, MatrizConfusion } from './graficas'
import { NOMBRES_ALGORITMO, PARAMETROS, TIPOS_MODELO, textoParametros } from './textos'
import Selector from '../../componentes/Selector'
import { Interruptor } from '../../componentes/BarraFiltros'
import Resaltado from '../../componentes/Resaltado'
import Esqueleto from '../../componentes/Esqueleto'

const DESCRIPCIONES = {
  arbol_decision: 'Supervisado. Aprende reglas del tipo «si la carga es alta y la prioridad urgente → riesgo». Fácil de explicar.',
  regresion_logistica: 'Supervisado. Calcula la probabilidad de vencerse sumando el peso de cada variable.',
  kmeans: 'No supervisado. Agrupa actividades con rasgos parecidos sin usar el resultado; después se ve qué grupos se vencen más.',
}

// Entrena, evalúa y reentrena modelos
export default function Modelos({ inicial, onReentrenar }) {
  const cliente = useQueryClient()
  const [filtro, setFiltro] = useState('')
  const [abierto, setAbierto] = useState(null)
  const { data: algoritmos = [] } = useQuery({ queryKey: ['analitica', 'algoritmos'], queryFn: () => api(ANALITICA_ALGORITMOS) })
  const { data: todas = [] } = useQuery({ queryKey: ['analitica', 'extracciones'], queryFn: () => api(ANALITICA_EXTRACCIONES) })
  const extracciones = todas.filter((x) => x.estructura?.columnas) // solo las preparadas por el sistema sirven para entrenar
  const { data: modelos = [], isLoading } = useQuery({ queryKey: ['analitica', 'modelos'], queryFn: () => api(ANALITICA_MODELOS) })

  const [v, setV] = useState(() => ({
    extraccion: inicial?.extraccion ?? '',
    algoritmo: inicial?.algoritmo ?? 'arbol_decision',
    parametros: inicial?.parametros ?? {},
    nombre: inicial?.nombre ?? '',
  }))
  const algoritmo = algoritmos.find((a) => a.clave === v.algoritmo)
  const cruceParametros = useCruce(v.algoritmo) // otros parámetros al cambiar de algoritmo
  const extraccion = v.extraccion || extracciones[0]?.id || ''
  const valorDe = (p) => v.parametros[p] ?? algoritmo?.parametros[p].defecto ?? ''
  // Cada parámetro se revisa al salir de él y en vivo después del primer error
  const revisar = () => {
    const encontrados = { extraccion: !extraccion ? 'Primero haz una extracción.' : '' }
    for (const [p, def] of Object.entries(algoritmo?.parametros ?? {})) {
      const valor = Number(valorDe(p))
      if (valorDe(p) === '' || Number.isNaN(valor) || valor < def.minimo || valor > def.maximo) {
        encontrados[`param-${p}`] = `Debe estar entre ${def.minimo} y ${def.maximo}.`
      }
    }
    return encontrados
  }
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)

  const entrenar = useMutation({
    mutationFn: (datos) => api(ANALITICA_MODELOS, { metodo: 'POST', datos }),
    onSuccess: (modelo) => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso(`Modelo entrenado: ${modelo.nombre} v${modelo.version}`)
      setAbierto(modelo)
    },
    onError: (e) => deApi(e, { extraccion: 'extraccion', algoritmo: 'algoritmo', nombre: 'nombre' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    const parametros = {}
    for (const [p, def] of Object.entries(algoritmo?.parametros ?? {})) {
      const valor = Number(valorDe(p))
      parametros[p] = def.tipo === 'int' ? Math.round(valor) : valor
    }
    entrenar.mutate({ extraccion: Number(extraccion), algoritmo: v.algoritmo, parametros, nombre: v.nombre.trim() })
  }

  const visibles = modelos.filter((m) => !filtro || m.tipo === filtro)
  const filas = useListaPresente(visibles)

  return (
    <div className="sis-bento sis-bento-llena llena aparece">
      <form className="card s-12 ana-form" onSubmit={enviar} noValidate {...formulario}>
        <h2>Entrenar modelo</h2>
        <div className="frm c3">
          <label>Extracción *
            <Selector value={extraccion} onChange={(e) => { setV({ ...v, extraccion: e.target.value }); limpiar('extraccion') }}
              {...invalido(errores, 'extraccion')}>
              {!extracciones.length && <option value="">Sin extracciones</option>}
              {extracciones.map((x) => (
                <option key={x.id} value={x.id}>
                  #{x.id} · {fechaCorta(x.periodo_inicio)} – {fechaCorta(x.periodo_fin)} · {x.estructura?.registros_utiles ?? x.cantidad_registros} actividades
                </option>
              ))}
            </Selector>
          </label>
          <label>Algoritmo *
            <Selector value={v.algoritmo} onChange={(e) => setV({ ...v, algoritmo: e.target.value, parametros: {}, nombre: '' })}>
              {Object.entries(TIPOS_MODELO).map(([tipo, etiqueta]) => (
                <optgroup key={tipo} label={etiqueta}>
                  {algoritmos.filter((a) => a.tipo === tipo).map((a) => <option key={a.clave} value={a.clave}>{a.nombre}</option>)}
                </optgroup>
              ))}
            </Selector>
          </label>
          <label>Nombre (opcional)
            <input value={v.nombre} maxLength={150} placeholder="Se genera según el algoritmo"
              onChange={(e) => setV({ ...v, nombre: e.target.value })} />
          </label>
          {Object.entries(algoritmo?.parametros ?? {}).map(([p, def]) => (
            <label key={p} className={cruceParametros || undefined}>{PARAMETROS[p] ?? p} *
              <input type="number" min={def.minimo} max={def.maximo} step={def.tipo === 'int' ? 1 : 'any'} value={valorDe(p)}
                onChange={(e) => { setV({ ...v, parametros: { ...v.parametros, [p]: e.target.value } }); limpiar(`param-${p}`) }}
                {...invalido(errores, `param-${p}`)} />
              {errores[`param-${p}`] ? <ErrorCampo campo={`param-${p}`} errores={errores} />
                : <span className="sub" style={{ fontWeight: 400, fontSize: 12 }}>Entre {def.minimo} y {def.maximo}</span>}
            </label>
          ))}
          <p className="w nota"><Resaltado texto={DESCRIPCIONES[v.algoritmo]} /></p>
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button className="btn" disabled={entrenar.isPending || !algoritmo}>{entrenar.isPending ? 'Entrenando…' : 'Entrenar'}</button>
        </div>
      </form>


      <div className="card s-12 columna sis-tabla-mosaico">
        <div className="row entre envuelve" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Modelos y versiones</h2>
          <Interruptor etiqueta="Tipo de modelo" valor={filtro} onCambio={setFiltro}
            opciones={[['', 'Todos'], ...Object.entries(TIPOS_MODELO)].map(([valor, etiqueta]) => ({ valor, etiqueta }))} />
        </div>
        {isLoading ? <Esqueleto forma="tabla" columnas={6} etiqueta="Cargando modelos" /> : filas.length ? (
          <div className="tabla desplaza"><table>
            <thead>
              <tr><th>Modelo</th><th>Tipo</th><th>Parámetros</th><th>Extracción</th><th className="num">Resultado</th><th>Fecha</th></tr>
            </thead>
            <tbody className="escalonada">
              {filas.map(({ item: m, clave, ...p }) => (
                <tr key={clave} className={`clic${clasePresencia(p)}`} tabIndex={0} onClick={() => setAbierto(m)} onKeyDown={(e) => e.key === 'Enter' && setAbierto(m)}>
                  <td><b>{m.nombre}</b> <span className="tag p">v{m.version}</span></td>
                  <td>{TIPOS_MODELO[m.tipo]}</td>
                  <td className="sub">{textoParametros(m.parametros)}</td>
                  <td>#{m.extraccion}</td>
                  <td className="num">
                    {m.tipo === 'supervisado'
                      ? `Exactitud ${porcentaje(m.metricas.exactitud)} · F1 ${porcentaje(m.metricas.f1)}`
                      : `${m.metricas.grupos.length} grupos · silueta ${m.metricas.silueta?.toFixed(2) ?? '—'}`}
                  </td>
                  <td>{fechaHora(m.fecha_entrenamiento)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="sub aparece">Aún no hay modelos{filtro ? ' de este tipo' : ''}.</p>}
      </div>

      {abierto && (
        <DetalleModelo modelo={abierto} onCerrar={() => setAbierto(null)}
          onReentrenar={() => {
            onReentrenar({ extraccion: abierto.extraccion, algoritmo: abierto.algoritmo, parametros: abierto.parametros, nombre: abierto.nombre })
          }} />
      )}
    </div>
  )
}

// Métricas y parámetros de un modelo
function DetalleModelo({ modelo: m, onCerrar, onReentrenar }) {
  const x = m.metricas
  const supervisado = m.tipo === 'supervisado'
  return (
    <Modal titulo={`${m.nombre} · v${m.version}`} ancho={820} className="dlg-sin-scroll" onCerrar={onCerrar}
      extra={<button className="btn sec" onClick={onReentrenar}>Reentrenar con otros parámetros</button>}>
      <p className="sub" style={{ marginTop: 4 }}>
        {TIPOS_MODELO[m.tipo]} · {NOMBRES_ALGORITMO[m.algoritmo]} · {textoParametros(m.parametros)} · extracción #{m.extraccion} · {fechaHora(m.fecha_entrenamiento)}
      </p>

      {supervisado ? (
        <>
          <div className="grid g4 mt kpis-compactas">
            {[['Exactitud', x.exactitud], ['Precisión', x.precision], ['Sensibilidad', x.recall], ['F1', x.f1]].map(([e, valor]) => (
              <div className="card kpi" key={e}><span>{e}</span><b>{porcentaje(valor, 1)}</b></div>
            ))}
          </div>
          <div className="grid g2i mt" style={{ alignItems: 'start' }}>
            <div>
              <h2>Matriz de confusión ({x.registros_prueba} de prueba)</h2>
              <MatrizConfusion matriz={x.matriz_confusion} />
              <div className="list" style={{ marginTop: 12 }}>
                <div className="row entre"><span className="sub">Exactitud con datos de entrenamiento</span><b>{porcentaje(x.exactitud_entrenamiento, 1)}</b></div>
                <div className="row entre">
                  <span className="sub">Sobreajuste</span>
                  <b className={x.indicadores.sobreajuste > 0.2 ? 'pill-warn' : 'pill-ok'}>{porcentaje(x.indicadores.sobreajuste, 1)}</b>
                </div>
              </div>
            </div>
            <div>
              <h2>Variables que más influyen</h2>
              <Importancia lista={x.importancia} maximo={8} />
            </div>
          </div>
          <h2 style={{ marginTop: 20 }}>Predicciones en el conjunto de prueba</h2>
          <div className="tabla tabla-llena"><table>
            <thead><tr><th>Actividad</th><th>Real</th><th>Predicción</th><th className="num">Probabilidad de vencerse</th></tr></thead>
            <tbody>
              {x.predicciones.map((p) => (
                <tr key={p.actividad_id}>
                  <td>{p.titulo}</td>
                  <td>{p.real ? 'Vencida' : 'A tiempo'}</td>
                  <td><span className={`tag ${p.real === p.predicho ? 'ok' : 'bad'}`}>{p.predicho ? 'Vencida' : 'A tiempo'}</span></td>
                  <td className="num">{porcentaje(p.probabilidad)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      ) : (
        <>
          <div className="grid g3 mt kpis-compactas">
            <div className="card kpi"><span>Silueta</span><b>{x.silueta?.toFixed(3) ?? '—'}</b><span>−1 a 1; más alto, grupos más separados</span></div>
            <div className="card kpi"><span>Inercia</span><b>{x.inercia.toFixed(1)}</b><span>distancia interna total</span></div>
            <div className="card kpi"><span>Grupo de mayor riesgo</span><b>{x.indicadores.grupo_mayor_riesgo}</b>
              <span>{porcentaje(x.indicadores.riesgo_grupo)} de sus actividades vencidas</span></div>
          </div>
          <h2 style={{ marginTop: 20 }}>Grupos</h2>
          <div className="tabla tabla-llena"><table className="tabla-grupos">
            <thead><tr><th className="centro">Grupo</th><th className="centro">Actividades</th><th>Vencidas</th><th>Rasgos</th><th>Integrantes</th></tr></thead>
            <tbody>
              {x.grupos.map((g) => (
                <tr key={g.grupo}>
                  <td className="centro"><b>{g.grupo}</b></td>
                  <td className="centro">{g.tamano}</td>
                  <td><BarraMetrica valor={g.porcentaje_vencidas} color="var(--warn)" /></td>
                  <td className="sub">{g.rasgos.join(', ') || 'Promedio'}</td>
                  <td className="sub">{(g.titulos ?? g.actividades).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}
    </Modal>
  )
}
