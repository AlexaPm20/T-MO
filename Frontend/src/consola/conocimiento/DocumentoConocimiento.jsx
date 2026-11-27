// Reporte de conocimiento en hojas tipo PDF: cifras, conclusiones, gráficas, respuestas pendientes y anexo técnico.
import { CircleCheck, CircleHelp, Sparkles, Users } from 'lucide-react'
import { Link } from 'react-router-dom'

import { BarraApilada, BarrasH, LineaDias, LineaSilueta, MapaCalor, MatrizConfusion } from '../../componentes/graficas'
import Indicador from '../../layout/Indicador'
import { porcentaje } from '../../utilidades/formato'
import { automatizado, fechaDe, periodoDe } from './comun'

const COLORES_RESOLUCION = {
  sin_ia_guardada: 'var(--ok)',
  sin_ia_consulta: 'var(--p)',
  con_ia: 'var(--a)',
  no_entendida: 'var(--warn)',
  ia_no_disponible: 'var(--mu)',
}

const numero = (valor) => Number(valor ?? 0).toLocaleString('es-MX')

function cambio(actual, anterior, puntos = false, dias = null) {
  if (anterior == null) return ''
  const referencia = dias ? `los ${dias} días anteriores` : 'el periodo anterior'
  if (anterior === 0) return actual === 0 ? `Sin cambios vs. ${referencia}` : 'Sin periodo anterior comparable'
  const delta = puntos ? actual - anterior : ((actual - anterior) / anterior) * 100
  const flecha = delta > 0 ? '▲' : delta < 0 ? '▼' : '■'
  return `${flecha} ${Math.abs(delta).toFixed(0)} ${puntos ? 'pp' : '%'} vs. ${referencia}`
}

export default function DocumentoConocimiento({ resumen, extraccion }) {
  const reporte = resumen?.reporte
  const supervisado = resumen?.supervisado
  const noSupervisado = resumen?.no_supervisado
  const cifras = reporte?.cifras ?? {}
  const previas = cifras.anteriores ?? {}
  const paginas = 4

  if (!reporte) return <div className="documento"><p className="sub">Sin reporte para este análisis.</p></div>

  return (
    <div className="documento">
      <Hoja numero={1} total={paginas}>
        <h1>Reporte de conocimiento · Últimos {reporte.dias} días</h1>
        <p className="documento-fechas">{periodoDe(extraccion)} · generado el {fechaDe(reporte.generado)}</p>

        <div className="grid g4 conocimiento-kpis documento-kpis">
          <Indicador className="documento-kpi" icono={Sparkles} titulo="Preguntas recibidas" valor={numero(cifras.preguntas)}
            nota={cambio(cifras.preguntas, previas.preguntas, false, reporte.dias)} />
          <Indicador className="documento-kpi" icono={CircleCheck} titulo="Automatizadas" valor={`${cifras.sin_ia_pct ?? 0} %`}
            nota={cambio(cifras.sin_ia_pct, previas.sin_ia_pct, true, reporte.dias)} />
          <Indicador className="documento-kpi" icono={CircleHelp} titulo="Sin respuesta" valor={`${cifras.sin_respuesta_pct ?? 0} %`}
            nota={cambio(cifras.sin_respuesta_pct, previas.sin_respuesta_pct, true, reporte.dias)} />
          <Indicador className="documento-kpi" icono={Users} titulo="Personas que usaron el agente" valor={numero(cifras.usuarios)}
            nota={cambio(cifras.usuarios, previas.usuarios, false, reporte.dias)} />
        </div>

        <h2>Conclusiones</h2>
        <ul className="conclusiones documento-conclusiones">
          {(reporte.conclusiones ?? []).map((frase) => <li key={frase}><span>{automatizado(frase)}</span></li>)}
        </ul>

        <h2>Preguntas por día</h2>
        <LineaDias filas={reporte.por_dia} promedio={reporte.promedio_anterior} />
      </Hoja>

      <Hoja numero={2} total={paginas}>
        <h2 className="documento-primero">Cómo se resolvieron</h2>
        <BarraApilada datos={(reporte.resolucion ?? []).map((item) => ({
          ...item, etiqueta: automatizado(item.etiqueta), color: COLORES_RESOLUCION[item.grupo] ?? 'var(--p)',
        }))} />

        <h2>Canales</h2>
        <BarrasH datos={[...(reporte.canales ?? [])].sort((a, b) => b.preguntas - a.preguntas).map((canal) => ({
          clave: canal.canal, etiqueta: canal.etiqueta, valor: canal.pct / 100, color: 'var(--p)',
          ayuda: `${canal.preguntas} preguntas`,
          extra: <span className="documento-canal-cuenta">{numero(canal.preguntas)}</span>,
        }))} />

        <h2>Horas pico</h2>
        <MapaCalor filas={reporte.horas} />
      </Hoja>

      <Hoja numero={3} total={paginas}>
        <h2 className="documento-primero">Temas más preguntados</h2>
        {(reporte.temas ?? []).length ? (
          <ul className="documento-temas">
            {reporte.temas.map((tema) => (
              <li key={`${tema.nombre}-${tema.preguntas}`}>
                <div className="documento-tema-cab"><b>{tema.nombre}</b><span>{numero(tema.preguntas)} preguntas</span></div>
                <div className="documento-tema-pista"><i style={{ width: `${(tema.preguntas / Math.max(1, reporte.temas[0].preguntas)) * 100}%` }} /></div>
                {tema.ejemplo && <small>{tema.ejemplo}</small>}
              </li>
            ))}
          </ul>
        ) : <p className="sub">Sin temas para este periodo.</p>}

        <h2>Preguntas sin respuesta</h2>
        {(reporte.sin_respuesta ?? []).length ? (
          <div className="tabla documento-tabla">
            <table>
              <thead><tr><th>Pregunta</th><th className="num">Veces</th><th>Última vez</th><th className="solo-pantalla" /></tr></thead>
              <tbody>
                {reporte.sin_respuesta.map((fila) => (
                  <tr key={`${fila.mensaje}-${fila.ultima}`}>
                    <td>{fila.mensaje}</td>
                    <td className="num">{fila.veces}</td>
                    <td>{fechaDe(fila.ultima)}</td>
                    <td className="solo-pantalla">
                      <Link className="btn ghost chico" to={`/consola/banco?pregunta=${encodeURIComponent(fila.mensaje)}`}>
                        Enseñar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="sub">No hubo preguntas sin respuesta en este periodo.</p>}
      </Hoja>

      <Hoja numero={4} total={paginas}>
        <h2 className="documento-primero">Anexo técnico: modelos usados</h2>
        {!supervisado && !noSupervisado ? (
          <p className="sub">{extraccion?.estructura?.motivo ?? 'No se entrenaron modelos para este reporte.'}</p>
        ) : (
          <>
            <h3>Árbol de decisión · ¿qué preguntas terminan en la IA?</h3>
            {supervisado ? (
              <>
                <p className="sub">Parámetros: profundidad máxima {supervisado.parametros?.max_depth ?? '—'}, elegida por validación cruzada; prueba del {extraccion?.estructura?.porcentaje_prueba ?? 30} %.</p>
                <p className="sub">Exactitud {porcentaje(supervisado.metricas.exactitud)} · precisión {porcentaje(supervisado.metricas.precision)} · sensibilidad {porcentaje(supervisado.metricas.recall)} · F1 {porcentaje(supervisado.metricas.f1)}.</p>
                <MatrizConfusion matriz={supervisado.metricas.matriz_confusion} />
                <h3>Variables que más influyen</h3>
                <BarrasH datos={(supervisado.metricas.importancia ?? []).filter((v) => v.peso > 0).slice(0, 5).map((v) => ({
                  clave: v.variable, etiqueta: v.etiqueta, valor: v.peso, color: 'var(--p)',
                  ayuda: `${v.etiqueta}: ${porcentaje(v.peso, 1)} del peso`,
                }))} />
              </>
            ) : <p className="sub">No se entrenó el modelo supervisado.</p>}

            <h3>K-means · temas</h3>
            {noSupervisado ? (
              <>
                <p className="sub">Agrupa las preguntas parecidas en temas, sin que nadie las etiquete. Se eligieron {noSupervisado.parametros?.n_clusters ?? '—'} temas (separación {noSupervisado.metricas.silueta != null ? Number(noSupervisado.metricas.silueta).toFixed(2) : '—'}).</p>
                {noSupervisado.metricas.siluetas && <LineaSilueta valores={noSupervisado.metricas.siluetas} elegido={noSupervisado.parametros?.n_clusters} />}
                <h3>Temas encontrados</h3>
                <ul className="documento-temas documento-grupos">
                  {(() => {
                    const grupos = [...(noSupervisado.metricas.grupos ?? [])].sort((a, b) => b.tamano - a.tamano)
                    const total = grupos.reduce((suma, g) => suma + g.tamano, 0) || 1
                    return grupos.map((grupo) => (
                      <li key={grupo.grupo}>
                        <div className="documento-tema-cab">
                          <b>{(grupo.palabras_clave ?? []).slice(0, 3).join(', ') || `Tema ${grupo.grupo + 1}`}</b>
                          <span>{numero(grupo.tamano)} preguntas · {Math.round((grupo.tamano / total) * 100)} %</span>
                        </div>
                        <div className="documento-tema-pista"><i style={{ width: `${(grupo.tamano / grupos[0].tamano) * 100}%` }} /></div>
                      </li>
                    ))
                  })()}
                </ul>
              </>
            ) : <p className="sub">No se entrenó el modelo de temas.</p>}

            <h3>Datos</h3>
            <p className="sub">{numero(extraccion?.estructura?.registros_utiles)} preguntas útiles; {numero(extraccion?.estructura?.descartados)} descartadas.</p>
            <ol className="pasos">{(extraccion?.estructura?.preparacion ?? []).map((paso) => <li key={paso}>{paso}</li>)}</ol>
          </>
        )}
        <p className="documento-nota">Los detalles técnicos completos están en el anexo para quien necesite revisar el modelo; el resto del reporte se lee sin conocimientos técnicos.</p>
      </Hoja>
    </div>
  )
}

function Hoja({ numero, total, children }) {
  return (
    <article className="documento-hoja">
      <header className="documento-cab">
        <span>T-MO · Reporte de conocimiento</span>
        <span>Página {numero} de {total}</span>
      </header>
      {children}
    </article>
  )
}
