// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Layers, Lightbulb, MessagesSquare, ShieldCheck, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_ANALIZAR, ANALITICA_EXTRACCIONES, ANALITICA_RESUMEN } from '../modulos/api'

// Componentes
import Encabezado from '../componentes/Encabezado'
import Esqueleto from '../componentes/Esqueleto'
import Indicador from '../layout/Indicador'
import Selector from '../componentes/Selector'
import { aviso } from '../componentes/aviso'
import { CONFIANZA, confianza, fechaDe, inicioDe, periodoDe, PERIODOS, preguntasDe, temasDe } from './conocimiento/comun'

// Utilidades
import { hoyIso, porcentaje } from '../utilidades/formato'

// Estilos propios de esta página
import './conocimiento.css'

// Conocimiento: resumen del último análisis y lista de los anteriores; cada uno se abre en su detalle.
export default function ConocimientoConsola() {
  const cliente = useQueryClient()
  const navegar = useNavigate()
  const [periodo, setPeriodo] = useState('90')
  const { data: resumen, isLoading, error } = useQuery({
    queryKey: ['analitica', 'resumen'], queryFn: () => api(ANALITICA_RESUMEN),
  })
  const { data: extracciones = [], isLoading: cargandoExtracciones } = useQuery({
    queryKey: ['analitica', 'extracciones'], queryFn: () => api(ANALITICA_EXTRACCIONES),
  })
  const analizar = useMutation({
    mutationFn: () => api(ANALITICA_ANALIZAR, { metodo: 'POST', datos: {
      periodo_inicio: inicioDe(periodo), periodo_fin: hoyIso(),
      porcentaje_prueba: 30, max_depth: 4, n_clusters: 4,
    } }),
    onSuccess: (nuevo) => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso('Análisis listo')
      const id = nuevo?.ultima_extraccion?.id
      if (id) navegar(`/consola/conocimiento/${id}`)
    },
    onError: (e) => aviso(e.message),
  })

  const extraccion = resumen?.ultima_extraccion
  const supervisado = resumen?.supervisado
  const noSupervisado = resumen?.no_supervisado
  const [clase, , corta] = confianza(resumen?.confiabilidad)
  const anteriores = extracciones.filter((e) => e.id !== extraccion?.id)

  const encabezado = (
    <Encabezado titulo="Conocimiento" sub="Lo que Tmo-T AI aprende de las preguntas que recibe">
      <Selector className="chico" value={periodo} onChange={(e) => setPeriodo(e.target.value)} aria-label="Periodo">
        {Object.entries(PERIODOS).map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
      </Selector>
      <button className="btn" disabled={analizar.isPending} onClick={() => analizar.mutate()}>
        <Sparkles size={16} aria-hidden="true" /> {analizar.isPending ? 'Analizando…' : 'Analizar'}
      </button>
    </Encabezado>
  )

  const abrir = (id) => navegar(`/consola/conocimiento/${id}`)

  if (isLoading) return <>{encabezado}<Esqueleto forma="kpis" etiqueta="Cargando el conocimiento" /></>
  if (error) return <>{encabezado}<div className="card error">{error.message}</div></>

  return (
    <>
      {encabezado}
      {!supervisado && !noSupervisado ? (
        <div className="card vacio mt">
          Aún no hay análisis. Pulsa <b>Analizar</b> para que Tmo-T AI revise las preguntas que ha recibido.
        </div>
      ) : (
        <>
          <section className="card columna conocimiento-ultimo">
            <div className="row entre envuelve conocimiento-ultimo-cab">
              <div>
                <h2>Último análisis</h2>
                <p className="sub">{extraccion ? `${fechaDe(extraccion.fecha_extraccion)} · ${periodoDe(extraccion)}` : 'Sin fecha'}</p>
              </div>
              <span className={`tag ${clase}`}>{CONFIANZA[resumen?.confiabilidad]?.[1] ?? 'Confiabilidad regular'}</span>
            </div>

            <div className="grid g4 kpis-compactas conocimiento-kpis">
              <Indicador icono={MessagesSquare} titulo="Preguntas analizadas" valor={preguntasDe(extraccion).toLocaleString('es-MX')} />
              <Indicador icono={ShieldCheck} titulo="Confiabilidad" valor={corta} claseValor={`pill-${clase}`} />
              <Indicador icono={Layers} titulo="Temas encontrados" valor={temasDe(noSupervisado)} />
              <Indicador icono={Sparkles} titulo="Preguntas que terminan en la IA"
                valor={porcentaje(supervisado?.metricas?.indicadores?.porcentaje_con_ia)} />
            </div>

            <h3 className="conocimiento-sub">Conclusiones</h3>
            <ul className="conclusiones">
              {(resumen.conclusiones ?? []).map((frase) => (
                <li key={frase}><Lightbulb size={15} aria-hidden="true" /><span>{frase}</span></li>
              ))}
            </ul>

            {extraccion && (
              <div className="row entre envuelve conocimiento-pie">
                <p className="sub">
                  Análisis del {fechaDe(extraccion.fecha_extraccion)}, con {preguntasDe(extraccion).toLocaleString('es-MX')}{' '}
                  {preguntasDe(extraccion) === 1 ? 'pregunta' : 'preguntas'}.
                </p>
                <Link className="btn" to={`/consola/conocimiento/${extraccion.id}`}>
                  Ver detalle <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            )}
          </section>

          <section className="card columna mt conocimiento-anteriores">
            <div className="row entre envuelve conocimiento-ultimo-cab">
              <h2>Análisis anteriores</h2>
              <span className="sub">{anteriores.length === 1 ? '1 análisis guardado' : `${anteriores.length} análisis guardados`}</span>
            </div>
            {cargandoExtracciones ? <Esqueleto forma="tabla" filas={3} etiqueta="Cargando análisis anteriores" />
              : anteriores.length ? (
                <div className="tabla">
                  <table>
                    <thead><tr><th>Fecha</th><th>Periodo</th><th className="num">Preguntas</th><th>Confiabilidad</th></tr></thead>
                    <tbody>
                      {anteriores.map((e) => {
                        const [c, , texto] = confianza(e.confiabilidad)
                        return (
                          <tr key={e.id} className="clic" tabIndex={0} aria-label={`Abrir el análisis del ${fechaDe(e.fecha_extraccion)}`}
                            onClick={() => abrir(e.id)} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); abrir(e.id) } }}>
                            <td>{fechaDe(e.fecha_extraccion)}</td>
                            <td>{periodoDe(e)}</td>
                            <td className="num">{preguntasDe(e).toLocaleString('es-MX')}</td>
                            <td><span className={`tag ${c}`}>{texto}</span></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <p className="sub vacio">Todavía no hay otros análisis guardados.</p>}
          </section>
        </>
      )}
    </>
  )
}
