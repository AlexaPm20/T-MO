// Documento del análisis de conocimiento: se ve como una o varias hojas de PDF, sin tarjetas dentro.
// La página 1 presenta el análisis y sus resultados; la página 2, los datos usados y la calificación de los modelos.
import { Dona, MatrizConfusion } from '../../componentes/graficas'
import { porcentaje } from '../../utilidades/formato'
import { confianza, fechaDe, periodoDe, preguntasDe, temasDe } from './comun'
import TarjetaIA from './TarjetaIA'
import TarjetaTemas from './TarjetaTemas'

const TIPOS = {
  objetivo: ['Objetivo', 'La respuesta correcta de cada pregunta: si fue a la IA o no.'],
  entrenamiento: ['Entrenamiento', 'Las preguntas con las que el modelo aprende.'],
  prueba: ['Prueba', 'Preguntas que el modelo no vio; sirven para calificarlo.'],
}

export default function DocumentoConocimiento({ resumen, extraccion }) {
  const supervisado = resumen?.supervisado
  const noSupervisado = resumen?.no_supervisado
  const [clase, larga] = confianza(resumen?.confiabilidad)
  const preguntas = preguntasDe(extraccion)
  const paginas = 5

  return (
    <div className="documento">
      <Hoja numero={1} total={paginas}>
        <h1>Análisis de conocimiento</h1>
        <dl className="documento-datos">
          <div><dt>Fecha</dt><dd>{fechaDe(extraccion?.fecha_extraccion)}</dd></div>
          <div><dt>Periodo</dt><dd>{periodoDe(extraccion)}</dd></div>
          <div><dt>Preguntas</dt><dd>{preguntas.toLocaleString('es-MX')}</dd></div>
          <div><dt>Confiabilidad</dt><dd><span className={`tag ${clase}`}>{larga}</span></dd></div>
        </dl>

        <h2>Conclusiones</h2>
        {resumen?.conclusiones?.length ? (
          <ul className="conclusiones documento-conclusiones">
            {resumen.conclusiones.map((frase) => <li key={frase}><span>{frase}</span></li>)}
          </ul>
        ) : <p className="sub">Sin conclusiones para este análisis.</p>}
      </Hoja>

      <Hoja numero={2} total={paginas}>
        <h2 className="documento-primero">¿Qué preguntas terminan en la IA?</h2>
        {supervisado ? <TarjetaIA modelo={supervisado} /> : <p className="sub">Sin modelo supervisado.</p>}
      </Hoja>

      <Hoja numero={3} total={paginas}>
        <h2 className="documento-primero">¿De qué pregunta la gente?</h2>
        {noSupervisado ? <TarjetaTemas modelo={noSupervisado} /> : <p className="sub">Sin modelo de temas.</p>}
        <p className="documento-nota">{temasDe(noSupervisado)} temas encontrados en las preguntas analizadas.</p>
      </Hoja>

      <Hoja numero={4} total={paginas}>
        <h2 className="documento-primero">Datos usados</h2>
        <DatosUsados extraccion={extraccion} />
      </Hoja>

      <Hoja numero={5} total={paginas}>
        <h2 className="documento-primero">Calificación</h2>
        <Calificacion supervisado={supervisado} noSupervisado={noSupervisado} />
      </Hoja>
    </div>
  )
}

// Hoja blanca con su encabezado y el número de página
function Hoja({ numero, total, children }) {
  return (
    <article className="documento-hoja">
      <header className="documento-cab">
        <span>T-MO · Análisis de conocimiento</span>
        <span>Página {numero} de {total}</span>
      </header>
      {children}
    </article>
  )
}

// Qué archivos se usaron y cómo se prepararon (sin la tabla larga de preguntas, que va en el CSV)
function DatosUsados({ extraccion }) {
  const conjuntos = extraccion?.conjuntos ?? []
  const preparacion = extraccion?.estructura?.preparacion ?? []
  const porcentajePrueba = extraccion?.estructura?.porcentaje_prueba ?? 30
  return (
    <>
      {conjuntos.length ? (
        <ul className="documento-archivos">
          {conjuntos.map((conjunto) => (
            <li key={conjunto.id}>
              <b>{TIPOS[conjunto.tipo]?.[0] ?? conjunto.tipo}</b>
              <span>{TIPOS[conjunto.tipo]?.[1] ?? ''}</span>
              <small>{Number(conjunto.cantidad_registros).toLocaleString('es-MX')} registros</small>
            </li>
          ))}
        </ul>
      ) : <p className="sub">Todavía no hay archivos de este análisis.</p>}

      {preparacion.length > 0 && (
        <>
          <h3>Cómo se prepararon</h3>
          <ol className="pasos">{preparacion.map((paso) => <li key={paso}>{paso}</li>)}</ol>
        </>
      )}
      <p className="sub">División usada: {100 - porcentajePrueba} % entrenamiento y {porcentajePrueba} % prueba.</p>
    </>
  )
}

// Métricas técnicas de los dos modelos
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
