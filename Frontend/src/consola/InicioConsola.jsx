// Librerías
import { useQuery } from '@tanstack/react-query'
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

const dia = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')
const porcentaje = (n, total) => (total ? Math.round((n / total) * 100) : 0)
const numero = (n) => Number(n ?? 0).toLocaleString('es-MX')

// Inicio de la consola: cifras y gráficas de cómo se usa Tmo-T AI
export default function InicioConsola() {
  const { data: d, isLoading, error } = useQuery({ queryKey: ['consola', 'resumen'], queryFn: () => api(CONSOLA_RESUMEN) })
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
        <TarjetaVoz voz={d.voz} />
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


// Etapas de un turno hablado, en el orden en que pasan
const ETAPAS_VOZ = [
  { clave: 'transcripcion', etiqueta: 'Audio a texto', color: '#8a93b8' },
  { clave: 'agente', etiqueta: 'Agente', color: '#b97612' },
  { clave: 'habla', etiqueta: 'Texto a voz', color: '#2a8a68' },
]

// Voz del Stick: cuánto se espera desde que terminas de hablar hasta que suena, partido en sus etapas
function TarjetaVoz({ voz }) {
  if (!voz?.turnos) {
    return (
      <section className="card columna">
        <h2>Voz del Stick</h2>
        <p className="sub vacio">Aún no hay turnos hablados con el Stick.</p>
      </section>
    )
  }
  const total = ETAPAS_VOZ.reduce((suma, etapa) => suma + (voz[etapa.clave] || 0), 0) || 1
  return (
    <section className="card columna">
      <h2>Voz del Stick</h2>
      <p className="sub">Promedio de {numero(voz.turnos)} turnos hablados</p>
      <p className="voz-total"><b>{voz.hasta_sonar} s</b> <span className="sub">desde que terminas de hablar hasta que suena</span></p>
      <div className="voz-turno" role="img"
        aria-label={ETAPAS_VOZ.map((etapa) => `${etapa.etiqueta}: ${voz[etapa.clave] || 'sin dato'} s`).join(', ')}>
        {ETAPAS_VOZ.map((etapa) => voz[etapa.clave] > 0 && (
          <i key={etapa.clave} title={`${etapa.etiqueta}: ${voz[etapa.clave]} s`}
            style={{ '--ancho': `${(voz[etapa.clave] / total) * 100}%`, '--color': etapa.color }} />
        ))}
      </div>
      <ul className="leyenda voz-leyenda">
        {ETAPAS_VOZ.map((etapa) => (
          <li key={etapa.clave}><span className="dot cuadro" style={{ background: etapa.color }} />{etapa.etiqueta} ·{' '}
            <b>{voz[etapa.clave] > 0 ? `${voz[etapa.clave]} s` : 'sin dato'}</b></li>
        ))}
      </ul>
      <p className="sub consola-pie">Respuesta hablada de {voz.audio} s · se genera a {voz.tiempo_real}× tiempo real</p>
    </section>
  )
}
