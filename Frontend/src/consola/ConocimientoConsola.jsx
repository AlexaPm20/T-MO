// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, CircleCheck, CircleHelp, Lightbulb, MessagesSquare, Sparkles, Users } from 'lucide-react'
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
import { Interruptor } from '../componentes/BarraFiltros'
import { aviso } from '../componentes/aviso'
import { LineaDias } from '../componentes/graficas'
import { DIAS, confianza, fechaDe, periodoDe, preguntasDe } from './conocimiento/comun'

// Estilos propios de esta página
import './conocimiento.css'

const numero = (n) => Number(n ?? 0).toLocaleString('es-MX')

// Cambio contra el periodo anterior: porcentaje para conteos y puntos porcentuales para proporciones.
function cambio(actual, anterior, { puntos = false, dias = null } = {}) {
  if (anterior == null) return ''
  const referencia = dias ? `los ${dias} días anteriores` : 'el periodo anterior'
  if (anterior === 0) return actual === 0 ? `Sin cambios vs. ${referencia}` : 'Sin periodo anterior comparable'
  const valor = puntos ? actual - anterior : ((actual - anterior) / anterior) * 100
  const flecha = valor > 0 ? '▲' : valor < 0 ? '▼' : '■'
  return `${flecha} ${Math.abs(valor).toFixed(0)} ${puntos ? 'pp' : '%'} vs. ${referencia}`
}

// Conocimiento: reporte del último periodo y lista de los anteriores; cada uno se abre en su detalle.
export default function ConocimientoConsola() {
  const cliente = useQueryClient()
  const navegar = useNavigate()
  const [dias, setDias] = useState(7)
  const { data: resumen, isLoading, error } = useQuery({
    queryKey: ['analitica', 'resumen'], queryFn: () => api(ANALITICA_RESUMEN),
  })
  const { data: extracciones = [], isLoading: cargandoExtracciones } = useQuery({
    queryKey: ['analitica', 'extracciones'], queryFn: () => api(ANALITICA_EXTRACCIONES),
  })
  const analizar = useMutation({
    mutationFn: () => api(ANALITICA_ANALIZAR, { metodo: 'POST', datos: { dias } }),
    onSuccess: (nuevo) => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso('Reporte listo')
      const id = nuevo?.ultima_extraccion?.id
      if (id) navegar(`/consola/conocimiento/${id}`)
    },
    onError: (e) => aviso(e.message),
  })

  const extraccion = resumen?.ultima_extraccion
  const reporte = resumen?.reporte
  const [clase, larga] = confianza(resumen?.confiabilidad)
  const anteriores = extracciones.filter((e) => e.id !== extraccion?.id)
  const cifras = reporte?.cifras
  const previas = cifras?.anteriores

  const encabezado = (
    <Encabezado titulo="Conocimiento" sub="Lo que Tmo-T AI aprende de las preguntas que recibe">
      <Interruptor etiqueta="Periodo del reporte" valor={dias} onCambio={(valor) => setDias(Number(valor))}
        opciones={DIAS.map((d) => ({ valor: d, etiqueta: `${d} días` }))} />
      <button className="btn" disabled={analizar.isPending} onClick={() => analizar.mutate()}>
        <Sparkles size={16} aria-hidden="true" /> {analizar.isPending ? 'Generando…' : 'Generar reporte'}
      </button>
    </Encabezado>
  )

  const abrir = (id) => navegar(`/consola/conocimiento/${id}`)

  if (isLoading) return <>{encabezado}<Esqueleto forma="kpis" etiqueta="Cargando el conocimiento" /></>
  if (error) return <>{encabezado}<div className="card error">{error.message}</div></>

  return (
    <>
      {encabezado}
      {!extraccion ? (
        <div className="card vacio mt">
          Aún no hay reportes. Pulsa <b>Generar reporte</b> para que Tmo-T AI revise las preguntas que ha recibido.
        </div>
      ) : (
        <>
          <section className="card columna conocimiento-ultimo">
            <div className="row entre envuelve conocimiento-ultimo-cab">
              <div>
                <h2>Último reporte</h2>
                <p className="sub">
                  {reporte?.dias ? `${reporte.dias} días · ` : ''}{periodoDe(extraccion)}
                </p>
              </div>
              <span className={`tag ${clase}`}>{larga}</span>
            </div>

            <div className="grid g4 kpis-compactas conocimiento-kpis">
              <Indicador icono={MessagesSquare} titulo="Preguntas recibidas"
                valor={numero(cifras?.preguntas ?? preguntasDe(extraccion))}
                nota={cambio(cifras?.preguntas, previas?.preguntas, { dias: reporte?.dias })} />
              <Indicador icono={CircleCheck} titulo="Resueltas sin IA"
                valor={`${cifras?.sin_ia_pct ?? 0} %`}
                nota={cambio(cifras?.sin_ia_pct, previas?.sin_ia_pct, { puntos: true, dias: reporte?.dias })} />
              <Indicador icono={CircleHelp} titulo="Sin respuesta"
                valor={`${cifras?.sin_respuesta_pct ?? 0} %`}
                nota={cambio(cifras?.sin_respuesta_pct, previas?.sin_respuesta_pct, { puntos: true, dias: reporte?.dias })} />
              <Indicador icono={Users} titulo="Personas que usaron el agente"
                valor={numero(cifras?.usuarios)} nota={cambio(cifras?.usuarios, previas?.usuarios, { dias: reporte?.dias })} />
            </div>

            <h3 className="conocimiento-sub">Conclusiones</h3>
            <ul className="conclusiones">
              {(reporte?.conclusiones ?? resumen.conclusiones ?? []).map((frase) => (
                <li key={frase}><Lightbulb size={15} aria-hidden="true" /><span>{frase}</span></li>
              ))}
            </ul>

            <div className="conocimiento-mini">
              <h3 className="conocimiento-sub">Preguntas por día</h3>
              <LineaDias filas={reporte?.por_dia ?? []} promedio={reporte?.promedio_anterior} compacto />
            </div>

            <div className="row entre envuelve conocimiento-pie">
              <p className="sub">
                {fechaDe(extraccion.fecha_extraccion)} · {reporte?.cifras?.preguntas ?? preguntasDe(extraccion)} preguntas
              </p>
              <Link className="btn" to={`/consola/conocimiento/${extraccion.id}`}>
                Ver reporte completo <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </section>

          <section className="card columna mt conocimiento-anteriores">
            <div className="row entre envuelve conocimiento-ultimo-cab">
              <h2>Análisis anteriores</h2>
              <span className="sub">{anteriores.length === 1 ? '1 reporte guardado' : `${anteriores.length} reportes guardados`}</span>
            </div>
            {cargandoExtracciones ? <Esqueleto forma="tabla" filas={3} etiqueta="Cargando reportes anteriores" />
              : anteriores.length ? (
                <div className="tabla">
                  <table>
                    <thead><tr><th>Fecha</th><th>Periodo</th><th className="num">Preguntas</th><th>Confiabilidad</th></tr></thead>
                    <tbody>
                      {anteriores.map((e) => {
                        const [c, , texto] = confianza(e.confiabilidad)
                        const nDias = e.estructura?.reporte?.dias
                        const nPreguntas = e.estructura?.reporte?.cifras?.preguntas ?? preguntasDe(e)
                        return (
                          <tr key={e.id} className="clic" tabIndex={0} aria-label={`Abrir el reporte del ${fechaDe(e.fecha_extraccion)}`}
                            onClick={() => abrir(e.id)} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); abrir(e.id) } }}>
                            <td>{fechaDe(e.fecha_extraccion)}</td>
                            <td>{nDias ? `${nDias} días` : periodoDe(e)}</td>
                            <td className="num">{nPreguntas.toLocaleString('es-MX')}</td>
                            <td><span className={`tag ${c}`}>{texto}</span></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <p className="sub vacio">Todavía no hay otros reportes guardados.</p>}
          </section>
        </>
      )}
    </>
  )
}
