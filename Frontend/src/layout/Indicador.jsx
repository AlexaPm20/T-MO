// Mosaico de indicador (tarjeta KPI): ícono en cuadro plano, etiqueta y cifra. Lo usan la consola, el dashboard y el
// presupuesto (pendientes.md, paso 3).
// claseValor: resalta la cifra (p. ej. «pill-warn» o «pill-bad»). children: algo debajo de la cifra, como una barra.
// base: clase de estilo del mosaico; «sis-kpi» es el de la consola y el módulo analítico, '' usa el de las pantallas de trabajo.
export default function Indicador({ icono: Icono, titulo, valor, nota, claseValor = '', base = 'sis-kpi', className = '', children }) {
  return (
    <div className={['card kpi', base, className].filter(Boolean).join(' ')} title={nota}>
      <span className="kpi-tit"><i className="kpi-ico"><Icono size={20} aria-hidden="true" /></i>{titulo}</span>
      <b className={claseValor || undefined}>{valor}</b>
      {children}
    </div>
  )
}
