// Detalles técnicos del análisis, agrupados en pestañas para no esconder información dentro de otros desplegables.
import { Download } from 'lucide-react'
import Esqueleto from '../../componentes/Esqueleto'
import Selector from '../../componentes/Selector'
import { Interruptor } from '../../componentes/BarraFiltros'
import { Dona, MatrizConfusion } from '../../componentes/graficas'
import { VIAS } from '../../modulos/agente/vias'
import { fechaHora, porcentaje } from '../../utilidades/formato'

const TIPOS = {
  objetivo: ['Objetivo', 'La respuesta correcta de cada pregunta: si fue a la IA o no.'],
  entrenamiento: ['Entrenamiento', 'Las preguntas con las que el modelo aprende.'],
  prueba: ['Prueba', 'Preguntas que el modelo no vio; sirven para calificarlo.'],
}

const PESTANAS = [
  { valor: 'datos', etiqueta: 'Datos' },
  { valor: 'calificacion', etiqueta: 'Calificación' },
  { valor: 'ajustes', etiqueta: 'Ajustes' },
  { valor: 'historial', etiqueta: 'Historial' },
]

export default function DetallesAnalisis({
  extraccion, supervisado, noSupervisado, modelos, datos, cargandoDatos, ajustes, cambiarAjuste,
  onAnalizar, analizando, pestana, setPestana,
}) {
  const porcentajePrueba = extraccion?.estructura?.porcentaje_prueba ?? ajustes.porcentaje_prueba
  return (
    <section className="card columna mt detalles-tecnicos">
      <h2>Detalles del análisis</h2>
      <Interruptor pestanas etiqueta="Detalles del análisis" valor={pestana} onCambio={setPestana} opciones={PESTANAS} />
      {pestana === 'datos' && <Datos extraccion={extraccion} datos={datos} cargandoDatos={cargandoDatos} porcentajePrueba={porcentajePrueba} />}
      {pestana === 'calificacion' && <Calificacion supervisado={supervisado} noSupervisado={noSupervisado} />}
      {pestana === 'ajustes' && <Ajustes ajustes={ajustes} cambiarAjuste={cambiarAjuste} onAnalizar={onAnalizar} analizando={analizando} />}
      {pestana === 'historial' && <Historial modelos={modelos} />}
    </section>
  )
}

function Datos({ extraccion, datos, cargandoDatos, porcentajePrueba }) {
  const conjuntos = extraccion?.conjuntos ?? []
  const preparacion = extraccion?.estructura?.preparacion ?? []
  return (
    <>
      <h3>Qué datos se usaron</h3>
      {conjuntos.length ? (
        <div className="tabla"><table>
          <thead><tr><th>Archivo</th><th>Para qué sirve</th><th>Descargar</th></tr></thead>
          <tbody>{conjuntos.map((c) => (
            <tr key={c.id}>
              <td><b>{TIPOS[c.tipo]?.[0] ?? c.tipo}</b></td>
              <td className="sub">{TIPOS[c.tipo]?.[1] ?? ''}</td>
              <td><a className="btn ghost chico" href={c.url} target="_blank" rel="noreferrer" download={c.nombre}>
                <Download size={15} aria-hidden="true" /> Descargar
              </a></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="sub">Todavía no hay archivos de este análisis.</p>}

      {preparacion.length > 0 && (
        <>
          <h3>Cómo se prepararon</h3>
          <ol className="pasos">{preparacion.map((paso) => <li key={paso}>{paso}</li>)}</ol>
        </>
      )}

      <h3>Últimas preguntas preparadas</h3>
      {cargandoDatos ? <Esqueleto forma="tabla" etiqueta="Cargando las preguntas preparadas" /> : datos.length ? (
        <div className="tabla desplaza"><table>
          <thead><tr><th>Mensaje</th><th>Canal</th><th>Vía</th><th className="num">Palabras</th><th>Pide acción</th><th>Pide información</th><th>Fue a la IA</th></tr></thead>
          <tbody>{datos.map((f) => (
            <tr key={f.preguntaId}><td>{f.mensaje}</td><td>{f.canalVoz ? 'Stick' : f.canalConsola ? 'Consola' : 'Web'}</td>
              <td>{VIAS[f.via]?.etiqueta ?? f.via}</td><td className="num">{f.palabras}</td>
              <td>{f.verboAccion ? 'Sí' : 'No'}</td><td>{f.palabraConsulta ? 'Sí' : 'No'}</td>
              <td>{f.requirio_ia ? <span className="tag ia">Sí</span> : <span className="tag ok">No</span>}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <p className="sub">Todavía no hay preguntas preparadas.</p>}
      <p className="sub">División usada: {100 - porcentajePrueba} % entrenamiento y {porcentajePrueba} % prueba.</p>
    </>
  )
}

function Calificacion({ supervisado, noSupervisado }) {
  if (!supervisado) return <p className="sub">Sin modelo supervisado.</p>
  const m = supervisado.metricas
  const matriz = m.matriz_confusion
  return (
    <>
      <div className="metricas-tecnicas">
        <div><b>Exactitud</b><span className="sub">De cada 100 preguntas de prueba, cuántas acertó.</span>
          <Dona valor={m.exactitud} etiqueta="exactitud" partes={[
            { etiqueta: 'Aciertos', valor: matriz.verdaderos_negativos + matriz.verdaderos_positivos, color: 'var(--ok)' },
            { etiqueta: 'Errores', valor: matriz.falsos_positivos + matriz.falsos_negativos, color: 'var(--bad)' },
          ]} /></div>
        <div><b>Precisión</b><span className="sub">Cuando dijo “irá a la IA”, cuántas veces tuvo razón.</span><strong>{porcentaje(m.precision)}</strong></div>
        <div><b>Sensibilidad</b><span className="sub">De las que sí fueron a la IA, cuántas detectó.</span><strong>{porcentaje(m.recall)}</strong></div>
        <div><b>F1</b><span className="sub">Balance entre precisión y sensibilidad.</span><strong>{porcentaje(m.f1)}</strong></div>
        <div><b>Sobreajuste</b><span className="sub">Si es alto, memorizó en vez de aprender.</span>
          <span className={`tag ${m.indicadores?.sobreajuste > 0.2 ? 'warn' : 'ok'}`}>{porcentaje(m.indicadores?.sobreajuste)}</span></div>
      </div>
      <MatrizConfusion matriz={matriz} />
      {noSupervisado && <p className="sub">Silueta de temas: <b>{noSupervisado.metricas.silueta ?? '—'}</b>. Va de −1 a 1; más alto, mejor.</p>}
    </>
  )
}

function Ajustes({ ajustes, cambiarAjuste, onAnalizar, analizando }) {
  return (
    <>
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
    </>
  )
}

function Historial({ modelos }) {
  return (
    <>
      <p className="sub">{modelos.length} modelo{modelos.length === 1 ? '' : 's'} entrenado{modelos.length === 1 ? '' : 's'}</p>
      {modelos.length ? (
        <div className="tabla desplaza"><table>
          <thead><tr><th>Modelo</th><th>Versión</th><th>Fecha</th><th>Ajuste</th><th>Resultado</th></tr></thead>
          <tbody>{modelos.map((m) => (
            <tr key={m.id}><td>{m.nombre}</td><td>v{m.version}</td><td>{fechaHora(m.fecha_entrenamiento)}</td>
              <td className="sub">{Object.entries(m.parametros ?? {}).map(([k, v]) => `${k}: ${v}`).join(', ')}</td>
              <td>{m.tipo === 'supervisado' ? `Exactitud ${porcentaje(m.metricas.exactitud)}`
                : `${m.metricas.grupos?.length ?? 0} temas, silueta ${m.metricas.silueta ?? '—'}`}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <p className="sub">Aún no hay modelos.</p>}
    </>
  )
}
