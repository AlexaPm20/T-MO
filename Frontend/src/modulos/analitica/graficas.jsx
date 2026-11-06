import { porcentaje } from '../../utilidades/formato'

// Barra de una métrica entre 0 y 1
export function BarraMetrica({ etiqueta, valor, color = 'var(--p)', ayuda }) {
  return (
    <div className={`metrica${etiqueta ? '' : ' sin-etiqueta'}`} title={ayuda}>
      {etiqueta && <span>{etiqueta}</span>}
      <div className="bar"><i style={{ width: `${Math.max(0, Math.min(1, valor ?? 0)) * 100}%`, background: color }} /></div>
      <span>{porcentaje(valor, 1)}</span>
    </div>
  )
}

// Matriz de confusión del modelo supervisado
export function MatrizConfusion({ matriz: m }) {
  return (
    <div className="matriz" role="table" aria-label="Matriz de confusión">
      <div role="row" style={{ display: 'contents' }}>
        <div className="e" role="columnheader" />
        <div className="e" role="columnheader">Predijo: a tiempo</div>
        <div className="e" role="columnheader">Predijo: vencida</div>
      </div>
      <div role="row" style={{ display: 'contents' }}>
        <div className="e" role="rowheader">Real: a tiempo</div>
        <div className="c" role="cell" title="Verdaderos negativos">{m.verdaderos_negativos}</div>
        <div className="x" role="cell" title="Falsos positivos">{m.falsos_positivos}</div>
      </div>
      <div role="row" style={{ display: 'contents' }}>
        <div className="e" role="rowheader">Real: vencida</div>
        <div className="x" role="cell" title="Falsos negativos">{m.falsos_negativos}</div>
        <div className="c" role="cell" title="Verdaderos positivos">{m.verdaderos_positivos}</div>
      </div>
    </div>
  )
}

// Peso de cada variable del modelo
export function Importancia({ lista, maximo = 6 }) {
  const visibles = lista.slice(0, maximo)
  const mayor = Math.max(...visibles.map((v) => v.peso), 0.0001)
  return visibles.map((v, i) => (
    <div className="metrica" key={v.variable}>
      <span>{v.etiqueta}</span>
      <div className="bar"><i style={{ width: `${(v.peso / mayor) * 100}%`, background: i === 0 ? 'var(--a)' : 'var(--p)' }} /></div>
      <span>{porcentaje(v.peso, 0)}</span>
    </div>
  ))
}

// Colores de las gráficas, los mismos del dashboard: azul de la app y rojo de vencido
export const AZUL = 'var(--p)'
export const ROJO = 'var(--bad)'

// Escala limpia para el eje: máximo y marcas (a lo más 4 pasos)
const escala = (mayor, porciento) => {
  if (porciento) return { tope: 1, marcas: [0, 0.25, 0.5, 0.75, 1] }
  const paso = [1, 2, 5, 10, 20, 50, 100].find((p) => Math.max(1, mayor) / p <= 4) ?? 100
  const tope = Math.max(paso, Math.ceil(mayor / paso) * paso)
  return { tope, marcas: Array.from({ length: tope / paso + 1 }, (_, i) => i * paso) }
}

// Columnas verticales agrupadas con eje, valores en la punta y leyenda a la derecha
export function Columnas({ grupos, series, porciento = false }) {
  const fmt = (v) => (porciento ? porcentaje(v, 0) : v)
  const { tope, marcas } = escala(Math.max(...grupos.flatMap((g) => g.valores.map((v) => v.valor))), porciento)
  return (
    <div className="columnas">
      <div className="col-eje" aria-hidden="true">
        {marcas.map((m) => <span key={m} style={{ bottom: `${(m / tope) * 100}%` }}>{fmt(m)}</span>)}
      </div>
      <div className="col-area">
        {marcas.map((m) => <i key={m} className="col-guia" style={{ bottom: `${(m / tope) * 100}%` }} />)}
        {grupos.map((g) => (
          <div key={g.clave} className="col-grupo">
            {g.valores.map((v) => (
              <div key={v.serie} className="col-barra" style={{ height: `${(v.valor / tope) * 100}%` }}
                data-tip={v.ayuda} tabIndex={0} role="img" aria-label={v.ayuda}>
                <b>{fmt(v.valor)}</b>
                <i style={{ background: v.color ?? series.find((x) => x.clave === v.serie).color }} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="col-x">
        {grupos.map((g) => <span key={g.clave} title={g.etiqueta}>{g.etiqueta}</span>)}
      </div>
      {series.length > 1 && (
        <div className="leyenda vertical col-leyenda">
          {series.map((x) => <span key={x.clave}><span className="dot cuadro" style={{ background: x.color }} />{x.etiqueta}</span>)}
        </div>
      )}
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

// Barras horizontales con eje de 0 a 100 %
export function BarrasH({ datos }) {
  return (
    <div className="barras-h">
      {datos.map((d) => (
        <div key={d.clave ?? d.etiqueta} className="barra-h" data-tip={d.ayuda} tabIndex={0}>
          <span className="barra-h-etiqueta" title={d.etiqueta}>{d.etiqueta}</span>
          <div className="barra-h-pista"><i style={{ width: `${Math.max(1, d.valor * 100)}%`, background: d.color }} /></div>
          <b>{porcentaje(d.valor, 0)}</b>
          {d.extra}
        </div>
      ))}
      <div className="barra-h eje" aria-hidden="true"><span /><div className="eje-marcas"><span>0%</span><span>50%</span><span>100%</span></div></div>
    </div>
  )
}
