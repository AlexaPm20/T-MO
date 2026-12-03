// Archivos del componente
import { useDemora } from './cargaSuave'

// Pantalla esqueleto (pendientes.md, fase 2D): un boceto gris del contenido que va a aparecer, en lugar de «Cargando…».
// El boceto ocupa su lugar desde el primer momento (así nada salta), pero solo se deja ver si la carga tarda más de
// `demora` ms, para que no parpadee en cargas rápidas.
// formas: pagina (app completa), dashboard (la rejilla del dashboard), kpis (indicadores y gráficas), tablero (columnas
// de tarjetas), tarjetas (mosaico de tarjetas altas), tabla (filas con columnas; en teléfono, tarjetas), lista (renglones
// con avatar), detalle (título y párrafos), calendario (cuadrícula del mes), conversacion (burbujas de chat),
// actividad (detalle de una actividad: resumen, entrega y comentarios), oficina (mapa y lateral de la oficina),
// linea (texto en un renglón) y cifra (el número de un indicador).
// columnas y avatar: solo para «tabla» (cuántas columnas y si la primera lleva avatar con dos renglones).
export default function Esqueleto({ forma = 'lista', filas, columnas, avatar = false, demora = 300, etiqueta = 'Cargando…', className = '' }) {
  const visible = useDemora(demora)
  const clases = ['esq', `esq-${forma}`, visible && 'esq-visible', className].filter(Boolean).join(' ')

  if (forma === 'linea' || forma === 'cifra') {
    return <span className={clases} role="status" aria-label={etiqueta}><i className="esq-barra" aria-hidden="true" /></span>
  }
  return (
    <div className={clases} role="status" aria-busy="true" aria-label={etiqueta}>
      <span className="oculto">{etiqueta}</span>
      <Forma forma={forma} filas={filas} columnas={columnas} avatar={avatar} />
    </div>
  )
}

const repetir = (n, f) => Array.from({ length: n }, (_, i) => f(i))
// Anchos variados para que el boceto se parezca a texto real
const ANCHOS = ['92%', '78%', '85%', '64%', '88%', '72%']

export function Barra({ ancho = '100%', alto, className = '' }) {
  return <i className={`esq-barra ${className}`} style={{ width: ancho, height: alto }} aria-hidden="true" />
}

// Tarjeta chica (tablero de actividades)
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

// Tarjeta alta (proyectos, reportes, minutas, invitaciones): etiquetas, título, datos y botones al pie
function TarjetaAlta({ i = 0 }) {
  return (
    <div className="esq-tarjeta esq-tarjeta-alta">
      <div className="esq-fila esq-izq"><i className="esq-cuadro" /><Barra ancho="26%" alto={22} className="redonda" /><Barra ancho="18%" alto={22} className="redonda" /></div>
      <Barra ancho={['62%', '48%', '56%'][i % 3]} alto={20} />
      <Barra ancho={ANCHOS[i % ANCHOS.length]} />
      <Barra ancho={ANCHOS[(i + 3) % ANCHOS.length]} />
      <div className="esq-fila esq-izq"><i className="esq-circulo" /><Barra ancho="42%" alto={10} /></div>
      <div className="esq-fila esq-izq esq-pie"><Barra ancho="36%" alto={36} className="redonda" /><Barra ancho="20%" alto={36} className="redonda" /></div>
    </div>
  )
}

function Grafica({ barras = 7 }) {
  return <div className="esq-grafica">{repetir(barras, (i) => <i key={i} style={{ height: `${30 + ((i * 37) % 60)}%` }} />)}</div>
}

// Renglones de una gráfica de barras horizontales (carga de trabajo, por vencer)
function FilasGrafica({ n = 5 }) {
  return repetir(n, (i) => (
    <div key={i} className="esq-fila esq-fila-graf"><Barra ancho="24%" alto={10} /><Barra ancho={`${70 - ((i * 13) % 40)}%`} alto={14} /></div>
  ))
}

function Forma({ forma, filas, columnas = 5, avatar }) {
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
    case 'dashboard':
      // Las mismas clases de rejilla que el dashboard real: cada mosaico queda donde (y del tamaño que) va a quedar
      return (
        <div className="bento bento-dashboard kpis-compactas">
          {['b-avance', 'b-proceso', 'b-vencer', 'b-presup'].map((c, i) => (
            <div key={c} className={`card kpi esq-caja ${c}`}>
              <div className="esq-fila esq-izq"><i className="esq-cuadro" /><Barra ancho="45%" /></div>
              <Barra ancho={i % 2 ? '30%' : '45%'} alto={30} />
              {i === 0 && <Barra alto={8} className="redonda" />}
            </div>
          ))}
          <div className="card columna esq-caja b-burn"><Barra ancho="32%" alto={16} /><Barra ancho="54%" alto={10} /><Grafica barras={12} /></div>
          <div className="card esq-caja b-estado">
            <Barra ancho="40%" alto={16} />
            <div className="esq-fila esq-izq esq-dona-fila"><i className="esq-dona" /><div className="esq-renglon-texto">{repetir(4, (i) => <Barra key={i} ancho={ANCHOS[i]} />)}</div></div>
          </div>
          <div className="card columna esq-caja b-carga"><Barra ancho="36%" alto={16} /><FilasGrafica /></div>
          <div className="card columna esq-caja b-atencion">
            <Barra ancho="34%" alto={16} />
            <div className="esq-fila esq-izq"><Barra ancho="30%" alto={24} className="redonda" /><Barra ancho="26%" alto={24} className="redonda" /></div>
            <FilasGrafica n={4} />
          </div>
        </div>
      )
    case 'consola-inicio':
      return (
        <>
          <div className="esq-kpis-fila">{repetir(4, (i) => <div key={i} className="esq-tarjeta"><Barra ancho="55%" /><Barra ancho="35%" alto={26} /></div>)}</div>
          <div className="consola-dash">
            <div className="card columna consola-ancha esq-caja"><Barra ancho="32%" alto={18} /><Barra ancho="58%" alto={10} /><Grafica barras={14} /></div>
            <div className="card columna esq-caja"><Barra ancho="45%" alto={18} />{repetir(5, (i) => <div key={i} className="esq-fila esq-fila-graf"><Barra ancho="30%" alto={10} /><Barra ancho={`${65 - i * 8}%`} alto={12} /></div>)}</div>
            <div className="card columna consola-ancha esq-caja"><Barra ancho="30%" alto={18} /><Grafica barras={10} /></div>
            <div className="card columna esq-caja"><Barra ancho="50%" alto={18} /><Barra ancho="75%" alto={26} /><FilasGrafica n={3} /></div>
          </div>
        </>
      )
    case 'consola-registro':
      return (
        <>
          <div className="card barra-filtros esq-barra-filtros">
            <Barra ancho="18%" alto={36} className="redonda" /><Barra ancho="18%" alto={36} className="redonda" />
            <Barra ancho="20%" alto={36} className="redonda" /><Barra ancho="24%" alto={36} className="redonda" />
          </div>
          <div className="card columna llena esq-caja">
            {repetir(filas ?? 6, (i) => <div key={i} className="esq-renglon"><div className="esq-renglon-texto"><Barra ancho={ANCHOS[i % ANCHOS.length]} /><Barra ancho="55%" alto={10} /></div><Barra ancho="14%" alto={26} className="redonda" /></div>)}
          </div>
        </>
      )
    case 'consola-lista':
      return (
        <div className="card columna llena esq-caja">
          {repetir(filas ?? 6, (i) => <div key={i} className="esq-renglon"><i className="esq-circulo" /><div className="esq-renglon-texto"><Barra ancho={ANCHOS[i % ANCHOS.length]} /><Barra ancho="48%" alto={10} /></div></div>)}
        </div>
      )
    case 'consola-conocimiento':
      return (
        <>
          <div className="esq-fila esq-izq"><Barra ancho="22%" alto={28} /><Barra ancho="18%" alto={26} className="redonda" /><Barra ancho="16%" alto={26} className="redonda" /></div>
          <div className="consola-dash">
            <div className="card columna esq-caja"><Barra ancho="45%" alto={18} />{repetir(5, (i) => <div key={i} className="esq-renglon"><i className="esq-circulo" /><div className="esq-renglon-texto"><Barra ancho={ANCHOS[i % ANCHOS.length]} /><Barra ancho="50%" alto={8} /></div></div>)}</div>
            <div className="card columna consola-ancha esq-caja"><Barra ancho="50%" alto={20} /><Barra ancho="80%" alto={10} /><Barra ancho="72%" alto={10} /><Grafica barras={8} /><FilasGrafica n={4} /></div>
          </div>
        </>
      )
    case 'kpis':
      return (
        <>
          <div className="esq-kpis-fila">{repetir(4, (i) => <div key={i} className="esq-tarjeta"><Barra ancho="55%" /><Barra ancho="35%" alto={26} /></div>)}</div>
          <div className="esq-dos">
            <div className="esq-tarjeta esq-alta"><Barra ancho="40%" /><Grafica /></div>
            <div className="esq-tarjeta esq-alta"><Barra ancho="45%" />{repetir(5, (i) => <Barra key={i} ancho={ANCHOS[i]} />)}</div>
          </div>
        </>
      )
    case 'tablero':
      // Mismas clases que el tablero de actividades: tres columnas que llenan el alto
      return <div className="tablero-actividades">{repetir(3, (c) => (
        <div key={c} className="card columna-actividades esq-columna"><Barra ancho="45%" alto={14} />{repetir(c === 1 ? 2 : 3, (i) => <Tarjeta key={i} i={i + c} />)}</div>
      ))}</div>
    case 'actividad':
      // Mismas clases que el detalle real: resumen y entrega a la izquierda, comentarios a la derecha
      return (
        <div className="actividad-cuerpo">
          <div className="actividad-principal">
            <div className="actividad-bloque esq-caja">
              <div className="esq-fila"><Barra ancho="46%" alto={22} /><Barra ancho="16%" alto={18} className="redonda" /></div>
              <div className="esq-fila esq-izq"><Barra ancho="22%" alto={22} className="redonda" /><Barra ancho="16%" alto={22} className="redonda" /></div>
              <Barra ancho="88%" /><Barra ancho="64%" />
              <div className="datos-actividad">{repetir(6, (i) => <div key={i} className="esq-caja esq-dato"><Barra ancho="55%" alto={10} /><Barra ancho="75%" alto={14} /></div>)}</div>
            </div>
            <div className="actividad-bloque esq-caja">
              <Barra ancho="30%" alto={16} />
              <Barra ancho="80%" /><Barra ancho="58%" />
              <div className="esq-pie esq-fila esq-izq"><Barra ancho="100%" alto={40} className="redonda" /></div>
            </div>
          </div>
          <div className="actividad-bloque actividad-comentarios esq-caja">
            <Barra ancho="34%" alto={16} />
            {repetir(3, (i) => (
              <div key={i} className="esq-renglon"><i className="esq-circulo" /><div className="esq-renglon-texto"><Barra ancho="40%" alto={10} /><Barra ancho={ANCHOS[i]} /></div></div>
            ))}
            <div className="esq-pie"><Barra ancho="100%" alto={44} className="redonda" /></div>
          </div>
        </div>
      )
    case 'oficina':
      // Mismas clases que la oficina: el mapa con el botón de reuniones y Recentrar, y la lateral con sus dos tarjetas
      return (
        <div className="oficina-layout">
          <div className="oficina-plano esq-plano">
            <div className="esq-fila esq-plano-barra"><Barra ancho="170px" alto={32} className="redonda" /><Barra ancho="120px" alto={36} className="redonda" /></div>
            <i className="esq-rombo" aria-hidden="true" />
          </div>
          <div className="oficina-lateral">
            <div className="card oficina-tarjeta esq-caja">
              <Barra ancho="40%" alto={16} />
              <div className="esq-fila esq-izq">{repetir(2, (i) => <div key={i} className="esq-renglon esq-mitad"><i className="esq-circulo" /><div className="esq-renglon-texto"><Barra ancho="60%" /><Barra ancho="85%" alto={8} /></div></div>)}</div>
            </div>
            <div className="card oficina-tarjeta oficina-integrantes esq-caja">
              <Barra ancho="55%" alto={16} />
              {repetir(filas ?? 5, (i) => (
                <div key={i} className="esq-renglon"><i className="esq-circulo" /><div className="esq-renglon-texto"><Barra ancho={ANCHOS[i % ANCHOS.length]} /><Barra ancho="50%" alto={8} /></div></div>
              ))}
            </div>
          </div>
        </div>
      )
    case 'tarjetas':
      return <div className="esq-mosaico">{repetir(filas ?? 6, (i) => <TarjetaAlta key={i} i={i} />)}</div>
    case 'tabla':
      return (
        <div className="esq-tabla-cuerpo" style={columnas === 5 ? undefined : { '--esq-plantilla': `2fr repeat(${columnas - 1}, minmax(0, 1fr))` }}>
          <div className="esq-tabla-fila esq-cab">{repetir(columnas, (i) => <Barra key={i} ancho="60%" alto={10} />)}</div>
          {repetir(filas ?? 6, (f) => (
            <div key={f} className={`esq-tabla-fila${avatar ? ' con-avatar' : ''}`}>
              {repetir(columnas, (i) => (i === 0 && avatar
                ? <span key={i} className="esq-celda esq-renglon"><i className="esq-circulo" /><span className="esq-renglon-texto"><Barra ancho={ANCHOS[f % ANCHOS.length]} /><Barra ancho="55%" alto={10} /></span></span>
                : <span key={i} className="esq-celda"><Barra ancho={ANCHOS[(f + i) % ANCHOS.length]} /></span>))}
            </div>
          ))}
        </div>
      )
    case 'detalle':
      return (
        <div className="esq-detalle-cuerpo">
          <Barra ancho="45%" alto={22} />
          <div className="esq-fila esq-izq"><Barra ancho="18%" alto={18} className="redonda" /><Barra ancho="22%" alto={18} className="redonda" /></div>
          {repetir(filas ?? 6, (i) => <Barra key={i} ancho={ANCHOS[i % ANCHOS.length]} />)}
        </div>
      )
    case 'calendario':
      return (
        <div className="esq-calendario">
          <div className="esq-fila esq-izq"><Barra ancho="34px" alto={32} className="redonda" /><Barra ancho="120px" alto={32} className="redonda" /><Barra ancho="80px" alto={32} className="redonda" /><Barra ancho="34px" alto={32} className="redonda" /></div>
          <div className="esq-cal-rejilla">{repetir(35, (i) => (
            <div key={i}><Barra ancho="18px" alto={12} />{i % 4 === 1 && <Barra alto={16} />}{i % 9 === 3 && <Barra ancho="80%" alto={16} />}</div>
          ))}</div>
        </div>
      )
    case 'conversacion':
      return (
        <div className="esq-conversacion">
          {['agente', 'yo', 'agente', 'yo', 'agente'].map((de, i) => (
            <div key={i} className={`esq-burbuja ${de}`}>
              <Barra ancho={ANCHOS[(i + 1) % ANCHOS.length]} />
              {de === 'agente' && <Barra ancho={ANCHOS[(i + 3) % ANCHOS.length]} />}
            </div>
          ))}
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
