import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { aIso, deIso, fechaCorta, hoyIso, porcentaje, vence } from '../utilidades/formato'

// Matriz de confusión del modelo supervisado. El positivo es lo que resolvió la IA; el negativo, lo que se resolvió sin ella.
export function MatrizConfusion({ matriz: m, etiquetas = { positivo: 'Fue a la IA', negativo: 'Sin IA' } }) {
  return (
    <div className="matriz" role="table" aria-label="Matriz de confusión">
      <div role="row" className="matriz-fila">
        <div className="e" role="columnheader" />
        <div className="e" role="columnheader">Predijo: {etiquetas.negativo}</div>
        <div className="e" role="columnheader">Predijo: {etiquetas.positivo}</div>
      </div>
      <div role="row" className="matriz-fila">
        <div className="e" role="rowheader">Real: {etiquetas.negativo}</div>
        <div className="c" role="cell" title="Verdaderos negativos">{m.verdaderos_negativos}</div>
        <div className="x" role="cell" title="Falsos positivos">{m.falsos_positivos}</div>
      </div>
      <div role="row" className="matriz-fila">
        <div className="e" role="rowheader">Real: {etiquetas.positivo}</div>
        <div className="x" role="cell" title="Falsos negativos">{m.falsos_negativos}</div>
        <div className="c" role="cell" title="Verdaderos positivos">{m.verdaderos_positivos}</div>
      </div>
    </div>
  )
}

// Dona grande con el porcentaje al centro
export function Dona({ valor, etiqueta, partes }) {
  const visibles = partes.filter((p) => p.valor)
  const total = visibles.reduce((s, p) => s + p.valor, 0) || 1
  const r = 42
  const largo = 2 * Math.PI * r
  const separado = visibles.length > 1 ? 1.5 : 0
  const inicios = visibles.map((_, i) => visibles.slice(0, i).reduce((s, p) => s + (p.valor / total) * largo, 0))
  return (
    <div className="dona-grande" role="img" aria-label={`${etiqueta}: ${porcentaje(valor, 0)}. ${partes.map((p) => `${p.etiqueta}: ${p.valor}`).join(', ')}`}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} className="dona-pista" />
        {visibles.map((p, i) => (
          <circle key={p.etiqueta} cx="50" cy="50" r={r} stroke={p.color} className="dona-tramo"
            strokeDasharray={`${Math.max(0, (p.valor / total) * largo - separado)} ${largo}`} strokeDashoffset={-inicios[i]}>
            <title>{`${p.etiqueta}: ${p.valor}`}</title>
          </circle>
        ))}
      </svg>
      <div className="dona-centro"><b>{porcentaje(valor, 0)}</b><span>{etiqueta}</span></div>
    </div>
  )
}

// Columnas verticales sencillas; una parte en rojo cuando se indica
export function Columnas({ filas }) {
  const mayor = Math.max(1, ...filas.map((f) => f.valor))
  return (
    <div className="columnas-filas" role="img" aria-label={filas.map((f) => `${f.etiqueta || f.clave}: ${f.valor}`).join(', ')}>
      {filas.map((f) => (
        <div key={f.clave} className="columna-fila" title={`${f.etiqueta || f.clave}: ${f.valor}${f.rojo ? ` (${f.rojo} no entendidas)` : ''}`}>
          <div className="pista-columna">
            <i style={{ '--alto': `${(f.valor / mayor) * 100}%` }}>
              {f.rojo > 0 && <em style={{ '--alto': `${(f.rojo / f.valor) * 100}%` }} />}
            </i>
          </div>
          {f.valor > 0 && <b>{f.valor}</b>}
          <small>{f.etiqueta}</small>
        </div>
      ))}
    </div>
  )
}

// Barras horizontales con eje de 0 a 100 %
export function BarrasH({ datos }) {
  return (
    <div className="barras-h">
      {datos.map((d) => (
        <div key={d.clave ?? d.etiqueta} className="barra-h" data-tip={d.ayuda} tabIndex={0}>
          <span className="barra-h-etiqueta" title={d.etiqueta}>{d.etiqueta}</span>
          <div className="barra-h-pista"><i style={{ '--ancho': `${Math.max(1, d.valor * 100)}%`, '--color': d.color }} /></div>
          <b>{porcentaje(d.valor, 0)}</b>
          {d.extra}
        </div>
      ))}
      <div className="barra-h eje" aria-hidden="true"><span /><div className="eje-marcas"><span>0%</span><span>50%</span><span>100%</span></div></div>
    </div>
  )
}

// Colores de los estados de una actividad
const ESTADOS = [
  { clave: 'terminadas', etiqueta: 'Terminada', color: 'var(--ok)' },
  { clave: 'en_proceso', etiqueta: 'En proceso', color: 'var(--p)' },
  { clave: 'pendientes', etiqueta: 'Pendiente', color: 'var(--ln-fuerte)' },
]

const Leyenda = ({ items }) => (
  <div className="leyenda leyenda-dashboard">
    {items.map((e) => <span key={e.etiqueta}><span className="dot cuadro" style={{ '--color': e.color }} />{e.etiqueta}</span>)}
  </div>
)

// Actividades de cada miembro, divididas por estado
export function CargaTrabajo({ carga }) {
  const total = (c) => c.terminadas + c.en_proceso + c.pendientes
  const mayor = Math.max(1, ...carga.map(total))
  return (
    <div className="card columna b-carga">
      <h2>Carga de trabajo por miembro</h2>
      <Leyenda items={ESTADOS} />
      {carga.length ? (
        <div className="filas-graf">
          {carga.map((c) => (
            <div className="fila-graf" key={c.usuario_id}>
              <span className="fila-etiqueta" title={c.usuario}>{c.usuario}</span>
              <div className="fila-pista">
                <div className="partes" style={{ '--ancho': `${(total(c) / mayor) * 100}%` }}>
                  {ESTADOS.filter((e) => c[e.clave]).map((e) => (
                    <i key={e.clave} style={{ '--crece': c[e.clave], '--color': e.color }} tabIndex={0}
                      data-tip={`${c.usuario}, ${e.etiqueta}: ${c[e.clave]}`} />
                  ))}
                </div>
              </div>
              <span className="fila-valor">{total(c)} total</span>
            </div>
          ))}
        </div>
      ) : <p className="sub">Este proyecto aún no tiene equipos.</p>}
    </div>
  )
}

// Dona con las actividades por estado
export function PorEstado({ resumen: r }) {
  const total = r.actividades || 1
  const valores = { terminadas: r.terminadas, en_proceso: r.en_proceso, pendientes: r.pendientes }
  const tramos = ESTADOS.map((e, i) => {
    const inicio = ESTADOS.slice(0, i).reduce((s, x) => s + valores[x.clave], 0) / total * 360
    const fin = inicio + (valores[e.clave] / total) * 360
    return `${e.color} ${inicio}deg ${Math.max(inicio, fin - 1.5)}deg, var(--card) ${Math.max(inicio, fin - 1.5)}deg ${fin}deg`
  })
  return (
    <div className="card b-estado">
      <h2>Actividades por estado</h2>
      <div className="fila-estado">
        <div className="dona dona-estado" role="img" aria-label={ESTADOS.map((e) => `${e.etiqueta}: ${valores[e.clave]}`).join(', ')}
          style={{ '--gradiente': r.actividades ? `conic-gradient(${tramos.join(', ')})` : 'var(--bg)' }}>
          <b>{r.actividades}</b>
        </div>
        <div className="list flex1">
          {ESTADOS.map((e) => (
            <div key={e.clave}>
              <span className="dot cuadro" style={{ '--color': e.color }} />{e.etiqueta}: <b>{valores[e.clave]}</b>{' '}
              <span className="sub">({Math.round((valores[e.clave] / total) * 100)}%)</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// Ancho y alto de un elemento
function useTamano() {
  const ref = useRef(null)
  const [tamano, setTamano] = useState({ ancho: 0, alto: 0 })
  useEffect(() => {
    const observador = new ResizeObserver(([e]) => setTamano({ ancho: e.contentRect.width, alto: e.contentRect.height }))
    observador.observe(ref.current)
    return () => observador.disconnect()
  }, [])
  return [ref, tamano]
}

// Burndown: actividades sin terminar por día frente a la línea ideal
export function Burndown({ datos }) {
  const [ref, { ancho, alto }] = useTamano()
  const [punto, setPunto] = useState(null)
  const { total, restantes } = datos
  const inicio = deIso(datos.inicio)
  const dias = Math.max(1, Math.round((deIso(datos.fin) - inicio) / 864e5))
  const fecha = (d) => aIso(new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + d))
  const ideal = (d) => total * (1 - d / dias)

  const m = { izq: 30, der: 8, arr: 8, aba: 22 }
  const w = Math.max(0, ancho - m.izq - m.der)
  const h = Math.max(0, alto - m.arr - m.aba)
  const x = (d) => m.izq + (d / dias) * w
  const y = (v) => m.arr + h - (v / Math.max(1, total)) * h
  const pasoY = Math.max(1, Math.ceil(total / 4))
  const marcasY = Array.from({ length: Math.floor(total / pasoY) + 1 }, (_, i) => i * pasoY)
  // Una fecha por cada ~90px para que no se encimen en pantallas angostas
  const tramosX = Math.max(1, Math.min(5, Math.floor(w / 90)))
  const marcasX = Array.from({ length: tramosX + 1 }, (_, i) => Math.round((i / tramosX) * dias))
  const linea = restantes.map((v, d) => `${d ? 'L' : 'M'}${x(d)},${y(v)}`).join('')
  const ultimo = restantes.length - 1

  const mover = (e) => {
    const caja = e.currentTarget.getBoundingClientRect()
    const d = Math.round(((e.clientX - caja.left - m.izq) / w) * dias)
    setPunto(d >= 0 && d <= ultimo ? d : null)
  }

  return (
    <div className="card columna b-burn">
      <h2>Burndown: actividades restantes</h2>
      <Leyenda items={[{ etiqueta: 'Real', color: 'var(--p)' }, { etiqueta: 'Ideal', color: 'var(--ln-fuerte)' }]} />
      <div className="burndown" ref={ref}>
        {ancho > 0 && total > 0 && (
          <svg width={ancho} height={alto} onMouseMove={mover} onMouseLeave={() => setPunto(null)} role="img"
            aria-label={`Quedan ${restantes[ultimo] ?? total} de ${total} actividades; la línea ideal llega a 0 el ${fechaCorta(datos.fin)}`}>
            {marcasY.map((v) => (
              <g key={v}>
                <line x1={m.izq} x2={m.izq + w} y1={y(v)} y2={y(v)} stroke="var(--ln)" strokeWidth={v ? 1 : 1.5} />
                <text x={m.izq - 8} y={y(v) + 4} textAnchor="end" className="eje-txt">{v}</text>
              </g>
            ))}
            {marcasX.map((d, i) => (
              <text key={d} x={x(d)} y={alto - 4} className="eje-txt"
                textAnchor={i === 0 ? 'start' : i === marcasX.length - 1 ? 'end' : 'middle'}>{fechaCorta(fecha(d))}</text>
            ))}
            {ultimo >= 0 && <path d={`${linea}L${x(ultimo)},${y(0)}L${x(0)},${y(0)}Z`} fill="var(--p)" opacity=".08" />}
            <line x1={x(0)} y1={y(total)} x2={x(dias)} y2={y(0)} stroke="var(--grafica-ideal)" strokeWidth="2" strokeDasharray="6 5" />
            <path d={linea} fill="none" stroke="var(--p)" strokeWidth="2" strokeLinejoin="round" />
            {ultimo >= 0 && <circle cx={x(ultimo)} cy={y(restantes[ultimo])} r="4.5" fill="var(--p)" stroke="var(--card)" strokeWidth="2" />}
            {punto != null && (
              <>
                <line x1={x(punto)} x2={x(punto)} y1={m.arr} y2={m.arr + h} stroke="var(--mu)" strokeDasharray="3 3" />
                <circle cx={x(punto)} cy={y(restantes[punto])} r="5" fill="var(--p)" stroke="var(--card)" strokeWidth="2" />
              </>
            )}
            <rect x={m.izq} y={m.arr} width={w} height={h} fill="transparent" />
          </svg>
        )}
        {punto != null && (
          <div className="tip-graf" style={{ '--x': `${Math.min(x(punto) + 12, ancho - 170)}px`, '--y': `${Math.max(0, y(restantes[punto]) - 52)}px` }}>
            <b>{fechaCorta(fecha(punto))}{fecha(punto) === hoyIso() ? ', hoy' : ''}</b>
            <span>Real: {restantes[punto]} restantes</span>
            <span>Ideal: {ideal(punto).toFixed(1)}</span>
          </div>
        )}
        {!total && <p className="sub">Aún no hay actividades en este proyecto.</p>}
      </div>
    </div>
  )
}

// Color según los días de retraso
const severidad = (dias) => (dias >= 5 ? 'var(--bad)' : dias >= 3 ? 'var(--grafica-alerta)' : 'var(--warn)')

// Actividades vencidas o por vencer y otros pendientes del líder
export function RequierenAtencion({ porVencer, pendientes }) {
  const mayor = Math.max(1, ...porVencer.map((a) => -a.dias_restantes))
  const lista = useRef(null)
  const [ocultas, setOcultas] = useState(0)

  // Oculta las filas que no caben completas, para que la tarjeta no necesite barra de desplazamiento
  useLayoutEffect(() => {
    const el = lista.current
    if (!el) return
    const medir = () => {
      const tope = el.getBoundingClientRect().bottom + 1
      let n = 0
      for (const fila of el.children) {
        const fuera = fila.getBoundingClientRect().bottom > tope
        fila.style.visibility = fuera ? 'hidden' : ''
        if (fuera) n++
      }
      setOcultas(n)
    }
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(el)
    return () => observador.disconnect()
  }, [porVencer])
  return (
    <div className="card columna b-atencion">
      <h2>Requieren atención: días de retraso</h2>
      {pendientes.length > 0 && (
        <div className="pendientes-dashboard">
          {pendientes.map((p) => <Link key={p.a} to={p.a} className="tag warn enlace-tag">{p.texto}</Link>)}
        </div>
      )}
      {porVencer.length ? (
        <>
          <div className="filas-graf recorta" ref={lista}>
            {porVencer.map((a) => {
              const retraso = -a.dias_restantes
              return (
                <div className="fila-graf" key={a.id}>
                  <Link className="fila-etiqueta enlace-fila" to={`/actividades?actividad=${a.id}`} title={a.titulo}>{a.titulo}</Link>
                  <div className="fila-pista" data-tip={`${a.responsable}, ${a.funcion}, ${vence(a.dias_restantes)}`} tabIndex={0}>
                    {retraso > 0 && <i className="barra-retraso" style={{ '--ancho': `${(retraso / mayor) * 100}%`, '--color': severidad(retraso) }} />}
                  </div>
                  <span className="fila-valor">{retraso > 0 ? `${retraso} d` : <span className="sub">{vence(a.dias_restantes).toLowerCase()}</span>}</span>
                </div>
              )
            })}
          </div>
          <p className="sub nota-graf">
            El largo y el color de la barra indican la severidad del retraso.
            {ocultas > 0 && <> <Link to="/actividades">+{ocultas} más en Actividades</Link></>}
          </p>
        </>
      ) : !pendientes.length && <p className="sub">Todo al día: nada pendiente por revisar.</p>}
    </div>
  )
}
