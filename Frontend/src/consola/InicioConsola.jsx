// Librerías
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { BookOpenText, CircleHelp, MessagesSquare, Timer } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_RESUMEN } from '../modulos/api'

// Componentes
import Encabezado from '../componentes/Encabezado'
import Indicador from '../layout/Indicador'
import { VIAS } from '../modulos/agente/vias'
import Esqueleto from '../componentes/Esqueleto'
import { useAparece } from '../componentes/cargaSuave'
import { Interruptor } from '../componentes/BarraFiltros'

const dia = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')
const porcentaje = (n, total) => (total ? Math.round((n / total) * 100) : 0)
const numero = (n) => Number(n ?? 0).toLocaleString('es-MX')

// Inicio de la consola: cifras y gráficas de cómo se usa Tmo-T AI
export default function InicioConsola() {
  const { data: d, isLoading, error } = useQuery({ queryKey: ['consola', 'resumen'], queryFn: () => api(CONSOLA_RESUMEN) })
  // «No entiende»: lo que respondió fuera de alcance. «Caen a la IA»: lo que gastó tokens, candidato a resolverse sin IA.
  const [top, setTop] = useState('fuera')
  const encabezado = (
    <Encabezado titulo="Inicio" sub={d ? `Uso de Tmo-T AI en los últimos ${d.dias} días` : 'Uso de Tmo-T AI'}>
      {d && <span className={`tag ${d.activo ? 'ok' : 'bad'}`}>{d.activo ? 'Agente activo' : 'Agente inactivo'}</span>}
    </Encabezado>
  )
  const entrada = useAparece(isLoading)
  if (isLoading) return <>{encabezado}<Esqueleto forma="kpis" etiqueta="Cargando el uso de Tmo-T AI" /></>
  if (error) return <>{encabezado}<div className="card error">{error.message}</div></>

  const resueltas = d.preguntas - d.no_entendidas
  const vias = d.por_via.filter((v) => v.total > 0).sort((a, b) => b.total - a.total)
  // La voz del Stick se parte en sus tres esperas; la barra más larga llena el ancho
  const mayorVoz = Math.max(0.1, d.voz?.transcripcion ?? 0, d.voz?.agente ?? 0, d.voz?.habla ?? 0)
  const pasosVoz = d.voz ? [
    { clave: 'audio', etiqueta: 'Audio a texto', segundos: d.voz.transcripcion, color: '#8a93b8' },
    { clave: 'ia', etiqueta: 'Respuesta (IA)', segundos: d.voz.agente, color: '#b97612' },
    { clave: 'voz', etiqueta: 'Texto a voz', segundos: d.voz.habla, color: '#2a8a68' },
  ] : []
  return (
    <>
      {encabezado}
      <div className={`grid g4 kpis-compactas ${entrada}`}>
        <Indicador icono={MessagesSquare} titulo="Preguntas" valor={numero(d.preguntas)} nota={`${numero(d.hoy)} hoy`} />
        <Indicador className={d.no_entendidas ? 'sobregiro' : ''} icono={CircleHelp} titulo="No entendidas" valor={numero(d.no_entendidas)}
          nota={`${porcentaje(d.no_entendidas, d.preguntas)} % del total`} />
        <Indicador icono={BookOpenText} titulo="Respuestas en el banco" valor={numero(d.banco)} />
        <Indicador icono={Timer} titulo="Respuesta promedio" valor={`${d.segundos_promedio.toLocaleString('es-MX')} s`}
          nota={`${numero(d.tokens)} tokens · ${numero(d.usuarios)} personas`} />
      </div>

      {d.voz?.turnos > 0 && (
        <section className="card columna">
          <h2>Voz del Stick</h2>
          <p className="sub">
            Promedio de {numero(d.voz.turnos)} turnos hablados: {d.voz.hasta_sonar} s desde que terminas de hablar hasta
            que empieza a sonar, con {d.voz.audio} s de respuesta ({d.voz.habla_total} s para generarla, {d.voz.tiempo_real}× tiempo real).
            El resto del tiempo es la red del Stick.
          </p>
          <ul className="consola-barras">
            {pasosVoz.map((p) => (
              <li key={p.clave} title={`${p.etiqueta}: ${p.segundos} s en promedio`}>
                <span>{p.etiqueta}</span>
                <i style={{ '--ancho': `${(p.segundos / mayorVoz) * 100}%`, '--color': p.color }} />
                <b>{p.segundos} s</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={`consola-dash llena ${entrada}`}>
        <section className="card columna consola-ancha">
          <h2>Preguntas por día</h2>
          <p className="sub">Últimos 14 días; en rojo, las que no entendió. El resumen al abrir el chat no cuenta.</p>
          <Columnas filas={d.por_dia.map((x) => ({ clave: x.fecha, etiqueta: dia(x.fecha), valor: x.total, rojo: x.no_entendidas }))} />
        </section>
        <section className="card columna">
          <h2>Cómo se resolvieron</h2>
          <p className="sub">{porcentaje(resueltas, d.preguntas)} % se respondió sin problema.</p>
          {vias.length ? (
            <ul className="consola-barras desplaza">
              {vias.map((v) => (
                <li key={v.via} title={`${v.segundos} s en promedio`}>
                  <span>{VIAS[v.via]?.etiqueta ?? v.etiqueta}</span>
                  <i style={{ '--ancho': `${porcentaje(v.total, vias[0].total)}%`, '--color': VIAS[v.via]?.color }} />
                  <b>{v.total}</b>
                </li>
              ))}
            </ul>
          ) : <p className="sub vacio">Aún no hay preguntas.</p>}
        </section>
        <section className="card columna consola-ancha">
          <h2>Horario de uso</h2>
          <p className="sub">Preguntas por hora del día.</p>
          <Columnas filas={d.por_hora.map((x) => ({ clave: x.hora, etiqueta: x.hora % 3 === 0 ? `${x.hora} h` : '', valor: x.total }))} />
        </section>
        <section className="card columna">
          <h2>{top === 'fuera' ? 'Lo que más no entiende' : 'Lo que más cae a la IA'}</h2>
          <Interruptor etiqueta="Lista" valor={top} onCambio={setTop} opciones={[
            { valor: 'fuera', etiqueta: 'No entiende' }, { valor: 'ia', etiqueta: 'Caen a la IA' }]} />
          {top === 'fuera' ? (
            <>
              <p className="sub aparece">Enséñale la respuesta desde el registro.</p>
              {d.no_entendidas_top.length ? (
                <ol className="consola-top desplaza escalonada">
                  {d.no_entendidas_top.map((x) => (
                    <li key={x.mensaje}><span>{x.mensaje}</span><b>{x.total}</b></li>
                  ))}
                </ol>
              ) : <p className="sub vacio">Todo lo que le preguntaron lo entendió.</p>}
              <Link className="enlace consola-pie" to="/consola/registro?via=fuera">Ver en el registro</Link>
            </>
          ) : (
            <>
              <p className="sub aparece">Frases que gastaron tokens; si se repiten, conviene resolverlas sin IA.</p>
              {d.caen_ia_top?.length ? (
                <ol className="consola-top desplaza escalonada">
                  {d.caen_ia_top.map((x) => (
                    <li key={`${x.mensaje}-${x.tool}`}
                      title={[x.tool && `Tool: ${x.tool}`, x.pendiente_campo && `Respondía: ${x.pendiente_campo}`,
                        x.segundos_ia != null && `IA: ${x.segundos_ia} s`, x.segundos_cola != null && `Cola: ${x.segundos_cola} s`]
                        .filter(Boolean).join(' · ')}>
                      <span>{x.mensaje}{x.pendiente_campo ? ` (${x.pendiente_campo})` : ''}</span><b>{x.total}</b>
                    </li>
                  ))}
                </ol>
              ) : <p className="sub vacio">Nada cayó a la IA en estos días.</p>}
              {d.caen_ia_por_campo?.length > 0 && (
                <p className="sub">Por dato preguntado: {d.caen_ia_por_campo.map((x) => `${x.pendiente_campo} ${x.total}`).join(', ')}</p>
              )}
            </>
          )}
        </section>
      </div>
    </>
  )
}

// Gráfica de columnas sencilla (CSS); una parte en rojo cuando se indica
function Columnas({ filas }) {
  const mayor = Math.max(1, ...filas.map((f) => f.valor))
  return (
    <div className="consola-columnas" role="img" aria-label={filas.map((f) => `${f.etiqueta || f.clave}: ${f.valor}`).join(', ')}>
      {filas.map((f) => (
        <div key={f.clave} className="consola-columna" title={`${f.etiqueta || f.clave}: ${f.valor}${f.rojo ? ` (${f.rojo} no entendidas)` : ''}`}>
          <div className="consola-pista">
            <i style={{ height: `${(f.valor / mayor) * 100}%` }}>
              {f.rojo > 0 && <em style={{ height: `${(f.rojo / f.valor) * 100}%` }} />}
            </i>
          </div>
          {f.valor > 0 && <b>{f.valor}</b>}
          <small>{f.etiqueta}</small>
        </div>
      ))}
    </div>
  )
}
