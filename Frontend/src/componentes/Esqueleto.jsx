// Librerías
import { useEffect, useState } from 'react'

// Pantalla esqueleto (pendientes.md, fase 2D): un boceto gris del contenido que va a aparecer, en lugar de «Cargando…».
// Solo aparece si la carga tarda más de `demora` ms, para que no parpadee en cargas rápidas.
// formas: pagina (app completa), kpis (indicadores y gráficas), tablero (columnas de tarjetas), tarjetas (mosaico),
// tabla (filas con columnas), lista (renglones con avatar), detalle (título y párrafos) y linea (texto en un renglón).
export default function Esqueleto({ forma = 'lista', filas, demora = 300, etiqueta = 'Cargando…', className = '' }) {
  const [visible, setVisible] = useState(demora <= 0)
  useEffect(() => {
    if (demora <= 0) return undefined
    const t = setTimeout(() => setVisible(true), demora)
    return () => clearTimeout(t)
  }, [demora])

  if (forma === 'linea') {
    return <span className={`esq esq-linea-suelta ${className}`} role="status" aria-label={etiqueta}>{visible && <i className="esq-barra" />}</span>
  }
  return (
    <div className={`esq esq-${forma} ${className}`} role="status" aria-busy="true" aria-label={etiqueta}>
      <span className="oculto">{etiqueta}</span>
      {visible && <Forma forma={forma} filas={filas} />}
    </div>
  )
}

const repetir = (n, f) => Array.from({ length: n }, (_, i) => f(i))
// Anchos variados para que el boceto se parezca a texto real
const ANCHOS = ['92%', '78%', '85%', '64%', '88%', '72%']

function Barra({ ancho = '100%', alto, className = '' }) {
  return <i className={`esq-barra ${className}`} style={{ width: ancho, height: alto }} />
}

function Tarjeta({ i = 0 }) {
  return (
    <div className="esq-tarjeta">
      <div className="esq-fila"><Barra ancho="38%" alto={18} className="redonda" /><Barra ancho="22%" alto={14} /></div>
      <Barra ancho={ANCHOS[i % ANCHOS.length]} />
      <Barra ancho={ANCHOS[(i + 2) % ANCHOS.length]} />
      <div className="esq-fila"><i className="esq-circulo" /><Barra ancho="34%" alto={10} /></div>
    </div>
  )
}

function Forma({ forma, filas }) {
  switch (forma) {
    case 'pagina':
      return (
        <div className="esq-pagina-cuerpo">
          <div className="esq-lateral">{repetir(7, (i) => <Barra key={i} ancho={i % 3 ? '70%' : '55%'} alto={14} />)}</div>
          <div className="esq-principal">
            <Barra ancho="28%" alto={26} />
            <div className="esq-kpis-fila">{repetir(4, (i) => <div key={i} className="esq-tarjeta"><Barra ancho="50%" /><Barra ancho="30%" alto={24} /></div>)}</div>
            <div className="esq-tarjeta esq-alta"><Barra ancho="40%" />{repetir(4, (i) => <Barra key={i} ancho={ANCHOS[i]} />)}</div>
          </div>
        </div>
      )
    case 'kpis':
      return (
        <>
          <div className="esq-kpis-fila">{repetir(4, (i) => <div key={i} className="esq-tarjeta"><Barra ancho="55%" /><Barra ancho="35%" alto={26} /></div>)}</div>
          <div className="esq-dos">
            <div className="esq-tarjeta esq-alta"><Barra ancho="40%" /><div className="esq-grafica">{repetir(7, (i) => <i key={i} style={{ height: `${30 + ((i * 37) % 60)}%` }} />)}</div></div>
            <div className="esq-tarjeta esq-alta"><Barra ancho="45%" />{repetir(5, (i) => <Barra key={i} ancho={ANCHOS[i]} />)}</div>
          </div>
        </>
      )
    case 'tablero':
      return <div className="esq-columnas">{repetir(3, (c) => (
        <div key={c} className="esq-columna"><Barra ancho="45%" alto={14} />{repetir(c === 1 ? 2 : 3, (i) => <Tarjeta key={i} i={i + c} />)}</div>
      ))}</div>
    case 'tarjetas':
      return <div className="esq-mosaico">{repetir(filas ?? 6, (i) => <Tarjeta key={i} i={i} />)}</div>
    case 'tabla':
      return (
        <div className="esq-tabla-cuerpo">
          <div className="esq-tabla-fila esq-cab">{repetir(5, (i) => <Barra key={i} ancho="60%" alto={10} />)}</div>
          {repetir(filas ?? 6, (f) => (
            <div key={f} className="esq-tabla-fila">{repetir(5, (i) => <Barra key={i} ancho={ANCHOS[(f + i) % ANCHOS.length]} />)}</div>
          ))}
        </div>
      )
    case 'detalle':
      return (
        <div className="esq-detalle-cuerpo">
          <Barra ancho="45%" alto={22} />
          <div className="esq-fila"><Barra ancho="18%" alto={18} className="redonda" /><Barra ancho="22%" alto={18} className="redonda" /></div>
          {repetir(filas ?? 6, (i) => <Barra key={i} ancho={ANCHOS[i % ANCHOS.length]} />)}
        </div>
      )
    default: // lista
      return (
        <div className="esq-lista-cuerpo">{repetir(filas ?? 5, (i) => (
          <div key={i} className="esq-renglon"><i className="esq-circulo" /><div className="esq-renglon-texto"><Barra ancho={ANCHOS[i % ANCHOS.length]} /><Barra ancho="40%" alto={10} /></div></div>
        ))}</div>
      )
  }
}
