import { porcentaje } from '../utilidades/formato'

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
