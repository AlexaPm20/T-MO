// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import {
  ANALITICA_DATOS, ANALITICA_EXTRACCIONES, ANALITICA_MODELOS, ANALITICA_RESUMEN,
} from '../modulos/api'

// Componentes
import Encabezado from '../componentes/Encabezado'
import ErrorCampo from '../componentes/ErrorCampo'
import Esqueleto from '../componentes/Esqueleto'
import Selector from '../componentes/Selector'
import SelectorFecha from '../componentes/SelectorFecha'
import TextoAviso from '../modulos/TextoAviso'
import { aviso } from '../componentes/aviso'
import { VIAS } from '../modulos/agente/vias'

// Utilidades
import { fechaCorta, fechaHora, hoyIso, porcentaje } from '../utilidades/formato'
import { invalido, useErrores } from '../utilidades/validacion'
import { rangoFechas } from '../utilidades/reglas'

// Gráficas
import { AZUL, BarrasH, Columnas, Dona, ROJO } from './graficasConocimiento'

const HACE_90 = (() => {
  const fecha = new Date()
  fecha.setDate(fecha.getDate() - 90)
  return fecha.toISOString().slice(0, 10)
})()

const TIPOS_CONJUNTO = { objetivo: 'Objetivo', entrenamiento: 'Entrenamiento', prueba: 'Prueba' }
const AJUSTES = {
  arbol_decision: { max_depth: 'Detalle del árbol' },
  kmeans: { n_clusters: 'Número de temas' },
}
const resumenAjuste = (modelo) => {
  const p = modelo?.parametros ?? {}
  return Object.entries(p).map(([clave, valor]) => `${AJUSTES[modelo?.algoritmo]?.[clave] ?? clave}: ${valor}`).join(' · ')
}

// Conocimiento: extraer preguntas, entrenar los dos modelos y ver resultados
export default function ConocimientoConsola() {
  const cliente = useQueryClient()
  const [periodo, setPeriodo] = useState({ periodo_inicio: HACE_90, periodo_fin: hoyIso(), porcentaje_prueba: 30 })
  const [maxDepth, setMaxDepth] = useState(4)
  const [nClusters, setNClusters] = useState(4)
  const [historialAbierto, setHistorialAbierto] = useState(false)
  const [datosAbiertos, setDatosAbiertos] = useState(false)
  const { data: resumen, isLoading, error } = useQuery({ queryKey: ['analitica', 'resumen'], queryFn: () => api(ANALITICA_RESUMEN) })
  const { data: modelos = [] } = useQuery({ queryKey: ['analitica', 'modelos'], queryFn: () => api(ANALITICA_MODELOS) })
  const { data: datos = [], isLoading: cargandoDatos } = useQuery({
    queryKey: ['analitica', 'datos'], queryFn: () => api(ANALITICA_DATOS), enabled: datosAbiertos,
  })

  const revisar = () => ({
    periodo_inicio: !periodo.periodo_inicio ? 'Elige el inicio del periodo.' : '',
    periodo_fin: !periodo.periodo_fin ? 'Elige el fin del periodo.' : rangoFechas(periodo.periodo_inicio, periodo.periodo_fin, 'No puede ser anterior al inicio.'),
    porcentaje_prueba: !(Number(periodo.porcentaje_prueba) >= 10 && Number(periodo.porcentaje_prueba) <= 50)
      ? 'Debe ser entre 10% y 50%.' : '',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)

  const extraer = useMutation({
    mutationFn: () => api(ANALITICA_EXTRACCIONES, { metodo: 'POST', datos: {
      ...periodo, porcentaje_prueba: Number(periodo.porcentaje_prueba) } }),
    onSuccess: (extraccion) => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso(`Extracción lista: ${extraccion.estructura?.registros_utiles ?? extraccion.cantidad_registros} preguntas`)
    },
    onError: (e) => deApi(e, { periodo_inicio: 'periodo_inicio', periodo_fin: 'periodo_fin', porcentaje_prueba: 'porcentaje_prueba' }),
  })

  const entrenar = useMutation({
    mutationFn: async () => {
      const id = resumen?.ultima_extraccion?.id
      if (!id) throw new Error('Primero haz una extracción.')
      await api(ANALITICA_MODELOS, { metodo: 'POST', datos: {
        extraccion: id, algoritmo: 'arbol_decision', parametros: { max_depth: Number(maxDepth) },
      } })
      await api(ANALITICA_MODELOS, { metodo: 'POST', datos: {
        extraccion: id, algoritmo: 'kmeans', parametros: { n_clusters: Number(nClusters) },
      } })
    },
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso('Modelos entrenados')
    },
    onError: (e) => aviso(e.message),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    extraer.mutate()
  }
  const cambiar = (campo) => (valor) => {
    setPeriodo({ ...periodo, [campo]: valor })
    limpiar(campo)
  }

  const extraccion = resumen?.ultima_extraccion
  const supervisado = resumen?.supervisado
  const noSupervisado = resumen?.no_supervisado
  const entradas = useEntrada(isLoading)

  return (
    <>
      <Encabezado titulo="Conocimiento" sub="Qué aprende Tmo-T AI de las preguntas que recibe" />
      {isLoading ? <Esqueleto forma="kpis" etiqueta="Cargando el conocimiento" /> : error ? <div className="card error">{error.message}</div> : (
        <>
          <section className={`card columna ${entradas}`}>
            <h2>1. Extraer las preguntas</h2>
            <p className="sub">Toma las preguntas que la gente le hizo al agente en el periodo, las prepara y las divide en entrenamiento y prueba.</p>
            <form className="frm c3" onSubmit={enviar} noValidate {...formulario}>
              <label>Desde *<SelectorFecha valor={periodo.periodo_inicio} max={periodo.periodo_fin || undefined}
                onCambio={cambiar('periodo_inicio')} etiqueta="Elegir inicio del periodo" {...invalido(errores, 'periodo_inicio')} />
                <ErrorCampo campo="periodo_inicio" errores={errores} /></label>
              <label>Hasta *<SelectorFecha valor={periodo.periodo_fin} min={periodo.periodo_inicio || undefined}
                onCambio={cambiar('periodo_fin')} etiqueta="Elegir fin del periodo" {...invalido(errores, 'periodo_fin')} />
                <ErrorCampo campo="periodo_fin" errores={errores} /></label>
              <label>% para prueba *<input type="number" min={10} max={50} value={periodo.porcentaje_prueba}
                onChange={(e) => cambiar('porcentaje_prueba')(e.target.value)} {...invalido(errores, 'porcentaje_prueba')} />
                <ErrorCampo campo="porcentaje_prueba" errores={errores} /></label>
              <div className="acciones">
                <button className="btn" disabled={extraer.isPending}>{extraer.isPending ? 'Extrayendo…' : 'Extraer'}</button>
              </div>
            </form>
            <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
            {extraccion && (
              <div className="conocimiento-ultima">
                <p className="sub">
                  Última: {fechaCorta(extraccion.fecha_extraccion)} · {extraccion.cantidad_registros} preguntas ·{' '}
                  {extraccion.estructura?.registros_utiles ?? extraccion.cantidad_registros} útiles ·{' '}
                  {porcentaje((extraccion.estructura?.clases?.con_ia ?? 0) /
                    Math.max(1, extraccion.estructura?.registros_utiles ?? extraccion.cantidad_registros))} fue a la IA
                </p>
                <div className="row envuelve">
                  {extraccion.conjuntos?.map((c) => (
                    <a key={c.id} className="btn ghost chico" href={c.url} target="_blank" rel="noreferrer" download={c.nombre}>
                      <Download size={15} aria-hidden="true" /> {TIPOS_CONJUNTO[c.tipo] ?? c.tipo}
                    </a>
                  ))}
                </div>
                {extraccion.estructura?.preparacion && (
                  <details><summary>¿Cómo se prepararon?</summary>
                    <ol className="pasos">{extraccion.estructura.preparacion.map((p) => <li key={p}>{p}</li>)}</ol>
                  </details>
                )}
              </div>
            )}
          </section>

          <section className={`card columna mt ${entradas}`}>
            <h2>2. Entrenar los modelos</h2>
            <p className="sub">Predice qué preguntas necesitarán la IA y agrupa los temas de los que más se pregunta.</p>
            <div className="acciones">
              <button className="btn" disabled={!extraccion || entrenar.isPending} onClick={() => entrenar.mutate()}>
                {entrenar.isPending ? 'Entrenando…' : 'Entrenar los dos modelos'}
              </button>
            </div>
            <details className="mt">
              <summary>Ajustes</summary>
              <div className="frm c2 mt">
                <label>Detalle del árbol
                  <Selector className="chico" value={maxDepth} onChange={(e) => setMaxDepth(e.target.value)}>
                    {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
                  </Selector>
                  <span className="sub">Más alto aprende más detalle, pero puede memorizar en vez de aprender.</span>
                </label>
                <label>Número de temas
                  <Selector className="chico" value={nClusters} onChange={(e) => setNClusters(e.target.value)}>
                    {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
                  </Selector>
                </label>
              </div>
            </details>
          </section>

          <div className={`conocimiento-resultados mt ${entradas}`}>
            <section className="card columna">
              <h2>¿Qué preguntas necesitan la IA?</h2>
              {supervisado ? <TarjetaSupervisado modelo={supervisado} /> : <p className="sub vacio">Aún no hay modelo supervisado.</p>}
            </section>
            <section className="card columna">
              <h2>Temas de los que más preguntan</h2>
              {noSupervisado ? <TarjetaTemas modelo={noSupervisado} /> : <p className="sub vacio">Aún no hay modelo de temas.</p>}
            </section>
          </div>

          {!supervisado && !noSupervisado && (
            <div className="card vacio mt">Aún no hay modelos. Extrae las preguntas y entrena los modelos.</div>
          )}

          <details className="card mt" onToggle={(e) => setHistorialAbierto(e.currentTarget.open)}>
            <summary><b>Historial de modelos</b> <span className="sub">({modelos.length})</span></summary>
            {historialAbierto && (modelos.length ? (
              <div className="tabla desplaza mt"><table>
                <thead><tr><th>Modelo</th><th>Versión</th><th>Fecha</th><th>Ajuste</th><th>Resultado</th></tr></thead>
                <tbody>{modelos.map((m) => (
                  <tr key={m.id}><td>{m.nombre}</td><td>v{m.version}</td><td>{fechaHora(m.fecha_entrenamiento)}</td>
                    <td className="sub">{resumenAjuste(m)}</td>
                    <td>{m.tipo === 'supervisado' ? `Exactitud ${porcentaje(m.metricas.exactitud)}`
                      : `${m.metricas.grupos?.length ?? 0} temas · silueta ${m.metricas.silueta ?? '—'}`}</td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="sub mt">Aún no hay modelos.</p>)}
          </details>

          <details className="card mt" onToggle={(e) => setDatosAbiertos(e.currentTarget.open)}>
            <summary><b>Datos de origen</b> <span className="sub">últimas preguntas preparadas</span></summary>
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
        </>
      )}
    </>
  )
}

function TarjetaSupervisado({ modelo }) {
  const m = modelo.metricas
  const mc = m.matriz_confusion
  const factor = m.importancia?.[0]
  const ejemplos = [...(m.ejemplos ?? [])].sort((a, b) => b.probabilidad - a.probabilidad)
  return (
    <>
      <p className="sub">Árbol de decisión v{modelo.version} · {m.registros_prueba} preguntas de prueba</p>
      <Dona valor={m.exactitud} etiqueta="exactitud" partes={[
        { etiqueta: 'Aciertos', valor: mc.verdaderos_negativos + mc.verdaderos_positivos, color: AZUL },
        { etiqueta: 'Errores', valor: mc.falsos_positivos + mc.falsos_negativos, color: ROJO },
      ]} />
      <div className="lista-metricas">
        <div title="De las que predijo que irían a la IA, cuántas fueron"><span>Precisión</span><b>{porcentaje(m.precision)}</b></div>
        <div title="De las que fueron a la IA, cuántas detectó"><span>Sensibilidad</span><b>{porcentaje(m.recall)}</b></div>
        <div title="Equilibrio entre precisión y sensibilidad"><span>F1</span><b>{porcentaje(m.f1)}</b></div>
        <div title="Predijo IA y no fue / fue y no la detectó"><span>Falsas alarmas · no detectadas</span><b>{mc.falsos_positivos} · {mc.falsos_negativos}</b></div>
        <div title="Diferencia entre entrenamiento y prueba"><span>Sobreajuste</span>
          <span className={`tag ${m.indicadores?.sobreajuste > 0.2 ? 'warn' : 'ok'}`}>{porcentaje(m.indicadores?.sobreajuste)}</span></div>
      </div>
      <h3>Lo que más influye</h3>
      <p className="sub">Pesa más: <b>{factor?.etiqueta ?? '—'}</b></p>
      <Columnas porciento series={[{ clave: 'peso', etiqueta: 'Peso', color: AZUL }]}
        grupos={m.importancia.filter((v) => v.peso > 0).slice(0, 5).map((v) => ({
          clave: v.variable, etiqueta: v.etiqueta,
          valores: [{ serie: 'peso', valor: v.peso, ayuda: `${v.etiqueta}: ${porcentaje(v.peso, 1)} del peso` }],
        }))} />
      <h3>Preguntas con más probabilidad de ir a la IA</h3>
      <BarrasH datos={ejemplos.map((e) => ({
        clave: e.pregunta_id, etiqueta: e.mensaje.length > 60 ? `${e.mensaje.slice(0, 60)}…` : e.mensaje,
        valor: e.probabilidad, color: e.probabilidad >= 0.5 ? ROJO : AZUL,
        ayuda: `${e.mensaje}: ${porcentaje(e.probabilidad)} de probabilidad · ${e.real ? 'fue a la IA' : 'sin IA'}`,
        extra: <span className={`tag ${e.real ? 'bad' : 'ok'}`}>{e.real ? 'Fue a la IA' : 'Sin IA'}</span>,
      }))} />
    </>
  )
}

function TarjetaTemas({ modelo }) {
  const m = modelo.metricas
  const indicador = m.indicadores ?? {}
  const tema = (m.grupos ?? []).find((g) => g.grupo === indicador.tema_mas_ia)
  return (
    <>
      <p className="sub">K-means v{modelo.version} · {m.registros} preguntas · {m.grupos?.length ?? 0} temas</p>
      <Columnas series={[
        { clave: 'ia', etiqueta: 'Fueron a la IA', color: ROJO },
        { clave: 'sin', etiqueta: 'Sin IA', color: AZUL },
      ]} grupos={(m.grupos ?? []).map((g) => {
        const ia = Math.round(g.tamano * g.porcentaje_con_ia)
        return {
          clave: g.grupo, etiqueta: (g.palabras_clave ?? []).slice(0, 2).join(', '),
          valores: [
            { serie: 'ia', valor: ia, ayuda: `Tema ${g.grupo}: ${ia} fueron a la IA · ${(g.palabras_clave ?? []).join(', ')}` },
            { serie: 'sin', valor: g.tamano - ia, ayuda: `Tema ${g.grupo}: ${g.tamano - ia} sin IA · ${(g.palabras_clave ?? []).join(', ')}` },
          ],
        }
      })} />
      <div className="lista-temas">
        {(m.grupos ?? []).map((g) => (
          <div key={g.grupo} className="tema">
            <b>Tema {g.grupo} · {(g.palabras_clave ?? []).join(', ')}</b>
            <p className="sub">{g.ejemplos?.join(' · ')}</p>
          </div>
        ))}
      </div>
      {tema && (
        <p className="nota destacada" style={{ borderColor: 'var(--a)' }}>
          El tema <b>{(tema.palabras_clave ?? []).join(', ')}</b> va a la IA el {porcentaje(indicador.porcentaje_tema_mas_ia)} de las veces.
          <Link to="/consola/banco"> Agrégalo al banco de respuestas</Link> para contestarlo al momento.
        </p>
      )}
    </>
  )
}

function useEntrada(cargando) {
  return cargando ? '' : 'aparece'
}
