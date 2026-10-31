// Librerías
import { useQuery } from '@tanstack/react-query'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_RESUMEN } from '../api'

// Utilidades
import { fechaHora, porcentaje } from '../../utilidades/formato'

// Archivos del módulo
import { AZUL, BarrasH, Columnas, Dona, NARANJA } from './graficas'
import { NOMBRES_ALGORITMO } from './textos'

// Nombre del modelo con su algoritmo
const conAlgoritmo = (m) => {
  const algoritmo = NOMBRES_ALGORITMO[m.algoritmo]
  return `${m.nombre} v${m.version}${m.nombre.startsWith(algoritmo) ? '' : ` · ${algoritmo}`}`
}

// Últimos resultados de cada modelo
export default function ResumenAnalitico({ onIr }) {
  const { data, isLoading, error } = useQuery({ queryKey: ['analitica', 'resumen'], queryFn: () => api(ANALITICA_RESUMEN) })
  if (isLoading) return <div className="card vacio">Cargando…</div>
  if (error) return <div className="card error">{error.message}</div>

  const { supervisado: s, no_supervisado: n } = data
  const ms = s?.metricas
  const mn = n?.metricas
  const mc = ms?.matriz_confusion

  const factor = ms?.importancia[0]
  const probables = ms ? [...ms.predicciones].sort((a, b) => b.probabilidad - a.probabilidad).slice(0, 5) : []

  return (
    <>
      <div className="grid g4 kpis-analitico">
        <Kpi destacado titulo="Extracciones" valor={data.extracciones}
          nota={data.ultima_extraccion ? `última: ${fechaHora(data.ultima_extraccion.fecha_extraccion)}` : 'sin extracciones'} />
        <Kpi titulo="Modelos entrenados" valor={data.modelos} nota="incluye cada versión" />
        <Kpi titulo="Exactitud del supervisado" valor={ms ? porcentaje(ms.exactitud) : '—'}
          nota={ms ? `F1 ${porcentaje(ms.f1)} · conjunto de prueba` : 'sin modelo'} />
        <Kpi titulo="Calidad de los grupos" valor={mn?.silueta != null ? mn.silueta.toFixed(2) : '—'}
          nota={mn ? 'silueta (−1 a 1; más alto, mejor)' : 'sin modelo'} />
      </div>

      {!s && !n && (
        <div className="card vacio mt">
          Aún no hay modelos entrenados. Empieza por extraer y preparar los datos.
          <br /><br />
          <button className="btn" onClick={() => onIr(data.extracciones ? 'modelos' : 'extracciones')}>
            {data.extracciones ? 'Entrenar un modelo' : 'Hacer una extracción'}
          </button>
        </div>
      )}

      {(s || n) && (
        <div className={`analitico mt llena${s ? '' : ' sin-supervisado'}${n ? '' : ' sin-grupos'}`}>
          {n && (
            <div className="card area-grupos">
              <h2>Grupos de actividades parecidas</h2>
              <p className="sub cab-grafica">{conAlgoritmo(n)} · {mn.registros} actividades · pasa el cursor para ver qué distingue a cada grupo</p>
              <Columnas series={[
                { clave: 'vencidas', etiqueta: 'Vencidas', color: NARANJA },
                { clave: 'a_tiempo', etiqueta: 'A tiempo', color: AZUL },
              ]} grupos={mn.grupos.map((g) => {
                const vencidas = Math.round(g.tamano * g.porcentaje_vencidas)
                const rasgos = g.rasgos.length ? `Se distingue por: ${g.rasgos.join(', ')}` : 'Cerca del promedio en todo'
                return {
                  clave: g.grupo,
                  etiqueta: `Grupo ${g.grupo}${g.grupo === mn.indicadores.grupo_mayor_riesgo ? ' · mayor riesgo' : ''}`,
                  valores: [
                    { serie: 'vencidas', valor: vencidas, ayuda: `Grupo ${g.grupo}: ${vencidas} vencidas · ${rasgos}` },
                    { serie: 'a_tiempo', valor: g.tamano - vencidas, ayuda: `Grupo ${g.grupo}: ${g.tamano - vencidas} a tiempo · ${rasgos}` },
                  ],
                }
              })} />
            </div>
          )}

          {s && (
            <>
              <div className="card area-modelo">
                <h2>Calidad de la predicción</h2>
                <p className="sub cab-grafica">{conAlgoritmo(s)}</p>
                <Dona valor={ms.exactitud} etiqueta="exactitud" partes={[
                  { etiqueta: 'Aciertos', valor: mc.verdaderos_negativos + mc.verdaderos_positivos, color: AZUL },
                  { etiqueta: 'Errores', valor: mc.falsos_positivos + mc.falsos_negativos, color: NARANJA },
                ]} />
                <div className="leyenda dona-leyenda">
                  <span><span className="dot cuadro" style={{ background: AZUL }} />Aciertos · <b>{mc.verdaderos_negativos + mc.verdaderos_positivos}</b></span>
                  <span><span className="dot cuadro" style={{ background: NARANJA }} />Errores · <b>{mc.falsos_positivos + mc.falsos_negativos}</b></span>
                </div>
                <div className="lista-metricas">
                  <div title="De las que predijo vencidas, cuántas lo estaban"><span>Precisión</span><b>{porcentaje(ms.precision, 0)}</b></div>
                  <div title="De las vencidas, cuántas detectó"><span>Sensibilidad</span><b>{porcentaje(ms.recall, 0)}</b></div>
                  <div title="Balance entre precisión y sensibilidad"><span>F1</span><b>{porcentaje(ms.f1, 0)}</b></div>
                  <div title="Predijo vencida y fue a tiempo / era vencida y no la detectó">
                    <span>Falsas alarmas · no detectadas</span><b>{mc.falsos_positivos} · {mc.falsos_negativos}</b></div>
                  <div title="Diferencia de exactitud entre entrenamiento y prueba"><span>Sobreajuste</span>
                    <span className={`tag ${ms.indicadores.sobreajuste > 0.2 ? 'warn' : 'ok'}`}>{porcentaje(ms.indicadores.sobreajuste, 0)}</span></div>
                </div>
                <button className="btn naranja" onClick={() => onIr('modelos')}>Ver modelos</button>
              </div>

              <div className="card area-variables">
                <h2>Variables que más influyen</h2>
                <p className="sub cab-grafica">Pesa más: <b>{ms.indicadores.factor_principal}</b>{factor && ` (${porcentaje(factor.peso, 0)})`}</p>
                <Columnas porciento series={[{ clave: 'peso', etiqueta: 'Peso', color: AZUL }]}
                  grupos={ms.importancia.filter((v) => v.peso > 0).slice(0, 5).map((v, i) => ({
                    clave: v.variable, etiqueta: v.etiqueta,
                    valores: [{ serie: 'peso', valor: v.peso, color: i === 0 ? NARANJA : AZUL, ayuda: `${v.etiqueta}: ${porcentaje(v.peso, 1)} del peso del modelo` }],
                  }))} />
              </div>

              <div className="card area-probables">
                <h2>Mayor probabilidad de vencerse</h2>
                <p className="sub cab-grafica">Conjunto de prueba · naranja: el modelo predice que se vence</p>
                <BarrasH datos={probables.map((p) => ({
                  clave: p.actividad_id, etiqueta: p.titulo, valor: p.probabilidad,
                  color: p.probabilidad >= 0.5 ? NARANJA : AZUL,
                  ayuda: `${p.titulo}: ${porcentaje(p.probabilidad, 0)} de probabilidad · en realidad ${p.real ? 'se venció' : 'fue a tiempo'}`,
                  extra: <span className={`tag ${p.real ? 'bad' : 'ok'}`}>{p.real ? 'Vencida' : 'A tiempo'}</span>,
                }))} />
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}

// Indicador; el destacado va relleno
function Kpi({ titulo, valor, nota, destacado }) {
  return (
    <div className={`card kpi${destacado ? ' kpi-destacado' : ''}`}>
      <span>{titulo}</span><b>{valor}</b><span>{nota}</span>
    </div>
  )
}
