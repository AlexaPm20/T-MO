// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Lightbulb, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_ANALIZAR, ANALITICA_DATOS, ANALITICA_MODELOS, ANALITICA_RESUMEN } from '../modulos/api'

// Componentes
import Encabezado from '../componentes/Encabezado'
import Esqueleto from '../componentes/Esqueleto'
import Selector from '../componentes/Selector'
import { aviso } from '../componentes/aviso'
import { VIAS } from '../modulos/agente/vias'

// Utilidades
import { fechaCorta, fechaHora, hoyIso, porcentaje } from '../utilidades/formato'

// Gráficas
import { AZUL, BarrasH, Dona, MatrizConfusion, ROJO } from './graficasConocimiento'

const PERIODOS = { 30: 'Últimos 30 días', 90: 'Últimos 90 días', anio: 'Este año' }
const CONFIANZA = {
  buena: ['ok', 'Confiabilidad buena'],
  regular: ['warn', 'Confiabilidad regular'],
  baja: ['bad', 'Confiabilidad baja'],
}
const TIPOS = {
  objetivo: ['Objetivo', 'La respuesta correcta de cada pregunta: si fue a la IA o no.'],
  entrenamiento: ['Entrenamiento', 'Las preguntas con las que el modelo aprende.'],
  prueba: ['Prueba', 'Preguntas que el modelo no vio; sirven para calificarlo.'],
}

const inicioDe = (clave) => {
  const fecha = new Date()
  if (clave === 'anio') return `${fecha.getFullYear()}-01-01`
  fecha.setDate(fecha.getDate() - Number(clave))
  return fecha.toISOString().slice(0, 10)
}

// Conocimiento: un solo análisis, conclusiones en lenguaje simple y detalles técnicos plegados
export default function ConocimientoConsola() {
  const cliente = useQueryClient()
  const [periodo, setPeriodo] = useState('90')
  const [ajustes, setAjustes] = useState({ porcentaje_prueba: 30, max_depth: 4, n_clusters: 4 })
  const [historialAbierto, setHistorialAbierto] = useState(false)
  const [datosAbiertos, setDatosAbiertos] = useState(false)
  const { data: resumen, isLoading, error } = useQuery({
    queryKey: ['analitica', 'resumen'], queryFn: () => api(ANALITICA_RESUMEN),
  })
  const { data: modelos = [] } = useQuery({
    queryKey: ['analitica', 'modelos'], queryFn: () => api(ANALITICA_MODELOS),
  })
  const { data: datos = [], isLoading: cargandoDatos } = useQuery({
    queryKey: ['analitica', 'datos'], queryFn: () => api(ANALITICA_DATOS), enabled: datosAbiertos,
  })
  const analizar = useMutation({
    mutationFn: () => api(ANALITICA_ANALIZAR, { metodo: 'POST', datos: {
      periodo_inicio: inicioDe(periodo), periodo_fin: hoyIso(),
      porcentaje_prueba: Number(ajustes.porcentaje_prueba),
      max_depth: Number(ajustes.max_depth), n_clusters: Number(ajustes.n_clusters),
    } }),
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso('Análisis listo')
    },
    onError: (e) => aviso(e.message),
  })

  const extraccion = resumen?.ultima_extraccion
  const supervisado = resumen?.supervisado
  const noSupervisado = resumen?.no_supervisado
  const cambiarAjuste = (campo) => (e) => setAjustes({ ...ajustes, [campo]: e.target.value })

  const encabezado = (
    <Encabezado titulo="Conocimiento" sub={extraccion
      ? `Lo que Tmo-T AI aprende de las preguntas que recibe · Último análisis: ${fechaCorta(extraccion.fecha_extraccion)} · ${extraccion.estructura?.registros_utiles ?? extraccion.cantidad_registros} preguntas`
      : 'Lo que Tmo-T AI aprende de las preguntas que recibe'}>
      <Selector className="chico" value={periodo} onChange={(e) => setPeriodo(e.target.value)} aria-label="Periodo">
        {Object.entries(PERIODOS).map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
      </Selector>
      <button className="btn" disabled={analizar.isPending} onClick={() => analizar.mutate()}>
        <Sparkles size={16} aria-hidden="true" /> {analizar.isPending ? 'Analizando…' : 'Analizar'}
      </button>
    </Encabezado>
  )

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
          <section className="card columna mt">
            <h2>Conclusiones</h2>
            <ul className="conclusiones">
              {(resumen.conclusiones ?? []).map((frase) => (
                <li key={frase}><Lightbulb size={15} aria-hidden="true" /><span>{frase}</span></li>
              ))}
            </ul>
            {resumen.confiabilidad && <span className={`tag ${CONFIANZA[resumen.confiabilidad]?.[0] ?? 'warn'}`}>
              {CONFIANZA[resumen.confiabilidad]?.[1] ?? 'Confiabilidad regular'}
            </span>}
          </section>

          <div className="conocimiento-resultados mt">
            <section className="card columna">
              <h2>¿Qué preguntas terminan en la IA?</h2>
              {supervisado ? <TarjetaIA modelo={supervisado} confiabilidad={resumen.confiabilidad} /> : <p className="sub vacio">Sin modelo supervisado.</p>}
            </section>
            <section className="card columna">
              <h2>¿De qué pregunta la gente?</h2>
              {noSupervisado ? <TarjetaTemas modelo={noSupervisado} /> : <p className="sub vacio">Sin modelo de temas.</p>}
            </section>
          </div>

          <DetallesTecnicos
            extraccion={extraccion} supervisado={supervisado} noSupervisado={noSupervisado}
            modelos={modelos} datos={datos} cargandoDatos={cargandoDatos}
            ajustes={ajustes} cambiarAjuste={cambiarAjuste}
            onAnalizar={() => analizar.mutate()} analizando={analizar.isPending}
            historialAbierto={historialAbierto} setHistorialAbierto={setHistorialAbierto}
            datosAbiertos={datosAbiertos} setDatosAbiertos={setDatosAbiertos}
          />
        </>
      )}
    </>
  )
}

function TarjetaIA({ modelo, confiabilidad }) {
  const m = modelo.metricas
  const ejemplos = [...(m.ejemplos ?? [])].sort((a, b) => b.probabilidad - a.probabilidad).slice(0, 5)
  return (
    <>
      <p className="voz-total"><b>{porcentaje(m.indicadores?.porcentaje_con_ia)}</b>{' '}
        <span className="sub">de las preguntas de prueba va a la IA</span>{' '}
        {confiabilidad && <span className={`tag ${CONFIANZA[confiabilidad]?.[0] ?? 'warn'}`}>{CONFIANZA[confiabilidad]?.[1]}</span>}
      </p>
      <h3>Lo que más lo delata</h3>
      <BarrasH datos={(m.importancia ?? []).filter((v) => v.peso > 0).slice(0, 3).map((v) => ({
        clave: v.variable, etiqueta: v.etiqueta, valor: v.peso, color: AZUL,
        ayuda: `${v.etiqueta}: ${porcentaje(v.peso, 1)} del peso del modelo`,
      }))} />
      <h3>Preguntas que probablemente irán a la IA</h3>
      <ul className="preguntas-ia">
        {ejemplos.map((e) => (
          <li key={e.pregunta_id} title={e.mensaje}>
            <span>{e.mensaje}</span>
            <span className={`tag ${e.real ? 'bad' : 'ok'}`}>{e.real ? 'Fue a la IA' : 'Se resolvió sin IA'}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

function TarjetaTemas({ modelo }) {
  const m = modelo.metricas
  const [abierto, setAbierto] = useState(null)
  const grupos = [...(m.grupos ?? [])].sort((a, b) => b.tamano - a.tamano)
  const tema = grupos.find((g) => g.grupo === m.indicadores?.tema_mas_ia)
  return (
    <>
      <p className="sub">{m.registros} preguntas agrupadas en {grupos.length} temas</p>
      <div className="temas-lista">
        {grupos.map((g) => {
          const conIa = Math.round(g.tamano * g.porcentaje_con_ia)
          return (
            <div key={g.grupo}>
              <button type="button" className="tema-fila" aria-expanded={abierto === g.grupo}
                onClick={() => setAbierto(abierto === g.grupo ? null : g.grupo)}>
                <span><b>{(g.palabras_clave ?? []).slice(0, 3).join(', ')}</b><small>{g.tamano} preguntas</small></span>
                <span className="sub">{porcentaje(g.porcentaje_con_ia)} con IA</span>
              </button>
              <div className="tema-barra" aria-hidden="true">
                <i style={{ width: `${((g.tamano - conIa) / g.tamano) * 100}%`, background: AZUL }} />
                <i style={{ width: `${(conIa / g.tamano) * 100}%`, background: ROJO }} />
              </div>
              {abierto === g.grupo && <p className="sub tema-ejemplos">{(g.ejemplos ?? []).join(' · ')}</p>}
            </div>
          )
        })}
      </div>
      {tema && (
        <div className="nota destacada" style={{ borderColor: 'var(--a)' }}>
          El tema <b>{(tema.palabras_clave ?? []).join(', ')}</b> va a la IA el {porcentaje(tema.porcentaje_con_ia)} de las veces.
          <Link className="btn ghost chico" to="/consola/banco">Agregar al banco</Link>
        </div>
      )}
      {m.sin_tema > 0 && <p className="sub"> {m.sin_tema} mensajes muy cortos (saludos, gracias) no se agruparon.</p>}
    </>
  )
}

function DetallesTecnicos({
  extraccion, supervisado, noSupervisado, modelos, datos, cargandoDatos, ajustes, cambiarAjuste,
  onAnalizar, analizando, historialAbierto, setHistorialAbierto, datosAbiertos, setDatosAbiertos,
}) {
  const porcentajePrueba = extraccion?.estructura?.porcentaje_prueba ?? ajustes.porcentaje_prueba
  return (
    <details className="card mt detalles-tecnicos">
      <summary><b>Detalles técnicos</b> <span className="sub">archivos, métricas, ajustes e historial</span></summary>
      <h3>Qué datos se usaron</h3>
      <div className="tabla"><table>
        <thead><tr><th>Archivo</th><th>Para qué sirve</th><th>Descargar</th></tr></thead>
        <tbody>{(extraccion?.conjuntos ?? []).map((c) => (
          <tr key={c.id}>
            <td><b>{TIPOS[c.tipo]?.[0] ?? c.tipo}</b></td>
            <td className="sub">{TIPOS[c.tipo]?.[1] ?? ''}</td>
            <td><a className="btn ghost chico" href={c.url} target="_blank" rel="noreferrer" download={c.nombre}>
              <Download size={15} aria-hidden="true" /> Descargar
            </a></td>
          </tr>
        ))}</tbody>
      </table></div>
      {extraccion?.estructura?.preparacion && (
        <details className="mt"><summary>Cómo se prepararon</summary>
          <ol className="pasos">{extraccion.estructura.preparacion.map((p) => <li key={p}>{p}</li>)}</ol>
        </details>
      )}

      <h3>Calificación del modelo</h3>
      {supervisado ? (
        <>
          <div className="metricas-tecnicas">
            <div><b>Exactitud</b><span className="sub">De cada 100 preguntas de prueba, cuántas acertó.</span>
              <Dona valor={supervisado.metricas.exactitud} etiqueta="exactitud" partes={[
                { etiqueta: 'Aciertos', valor: supervisado.metricas.matriz_confusion.verdaderos_negativos + supervisado.metricas.matriz_confusion.verdaderos_positivos, color: AZUL },
                { etiqueta: 'Errores', valor: supervisado.metricas.matriz_confusion.falsos_positivos + supervisado.metricas.matriz_confusion.falsos_negativos, color: ROJO },
              ]} /></div>
            <div><b>Precisión</b><span className="sub">Cuando dijo “irá a la IA”, cuántas veces tuvo razón.</span><strong>{porcentaje(supervisado.metricas.precision)}</strong></div>
            <div><b>Sensibilidad</b><span className="sub">De las que sí fueron a la IA, cuántas detectó.</span><strong>{porcentaje(supervisado.metricas.recall)}</strong></div>
            <div><b>F1</b><span className="sub">Balance entre precisión y sensibilidad.</span><strong>{porcentaje(supervisado.metricas.f1)}</strong></div>
            <div><b>Sobreajuste</b><span className="sub">Si es alto, memorizó en vez de aprender.</span>
              <span className={`tag ${supervisado.metricas.indicadores?.sobreajuste > 0.2 ? 'warn' : 'ok'}`}>{porcentaje(supervisado.metricas.indicadores?.sobreajuste)}</span></div>
          </div>
          <MatrizConfusion matriz={supervisado.metricas.matriz_confusion} />
        </>
      ) : <p className="sub">Sin modelo supervisado.</p>}
      {noSupervisado && <p className="sub">Silueta de temas: <b>{noSupervisado.metricas.silueta ?? '—'}</b> · de −1 a 1; más alto, mejor.</p>}

      <h3>Ajustes</h3>
      <div className="frm c3">
        <label>Detalle del árbol
          <Selector className="chico" value={ajustes.max_depth} onChange={cambiarAjuste('max_depth')}>
            {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
          </Selector>
          <span className="sub">Más alto aprende más detalle.</span>
        </label>
        <label>Número de temas
          <Selector className="chico" value={ajustes.n_clusters} onChange={cambiarAjuste('n_clusters')}>
            {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
          </Selector>
          <span className="sub">Cuántos grupos de preguntas formar.</span>
        </label>
        <label>% para prueba
          <Selector className="chico" value={ajustes.porcentaje_prueba} onChange={cambiarAjuste('porcentaje_prueba')}>
            {[10, 20, 30, 40, 50].map((n) => <option key={n} value={n}>{n} %</option>)}
          </Selector>
          <span className="sub">Parte que se reserva para calificar.</span>
        </label>
      </div>
      <div className="acciones">
        <button className="btn ghost" disabled={analizando} onClick={onAnalizar}>
          {analizando ? 'Analizando…' : 'Volver a analizar con estos ajustes'}
        </button>
      </div>

      <h3>Historial de versiones</h3>
      <details onToggle={(e) => setHistorialAbierto(e.currentTarget.open)}>
        <summary>{modelos.length} modelos entrenados</summary>
        {historialAbierto && (modelos.length ? (
          <div className="tabla desplaza mt"><table>
            <thead><tr><th>Modelo</th><th>Versión</th><th>Fecha</th><th>Ajuste</th><th>Resultado</th></tr></thead>
            <tbody>{modelos.map((m) => (
              <tr key={m.id}><td>{m.nombre}</td><td>v{m.version}</td><td>{fechaHora(m.fecha_entrenamiento)}</td>
                <td className="sub">{Object.entries(m.parametros ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}</td>
                <td>{m.tipo === 'supervisado' ? `Exactitud ${porcentaje(m.metricas.exactitud)}`
                  : `${m.metricas.grupos?.length ?? 0} temas · silueta ${m.metricas.silueta ?? '—'}`}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="sub mt">Aún no hay modelos.</p>)}
      </details>

      <h3>Datos de origen</h3>
      <details onToggle={(e) => setDatosAbiertos(e.currentTarget.open)}>
        <summary>Últimas preguntas preparadas</summary>
        {datosAbiertos && (cargandoDatos ? <Esqueleto forma="tabla" etiqueta="Cargando datos de origen" /> : (
          <div className="tabla desplaza mt"><table>
            <thead><tr><th>Mensaje</th><th>Canal</th><th>Vía</th><th className="num">Palabras</th><th>Pide acción</th><th>Pide información</th><th>Fue a la IA</th></tr></thead>
            <tbody>{datos.map((f) => (
              <tr key={f.preguntaId}><td>{f.mensaje}</td><td>{f.canalVoz ? 'Stick' : f.canalConsola ? 'Consola' : 'Web'}</td>
                <td>{VIAS[f.via]?.etiqueta ?? f.via}</td><td className="num">{f.palabras}</td>
                <td>{f.verboAccion ? 'Sí' : 'No'}</td><td>{f.palabraConsulta ? 'Sí' : 'No'}</td>
                <td>{f.requirio_ia ? <span className="tag bad">Sí</span> : <span className="tag ok">No</span>}</td></tr>
            ))}</tbody>
          </table></div>
        ))}
      </details>
      <p className="sub">División usada: {100 - porcentajePrueba} % entrenamiento y {porcentajePrueba} % prueba.</p>
    </details>
  )
}
