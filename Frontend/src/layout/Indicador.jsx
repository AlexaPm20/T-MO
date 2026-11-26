// Tarjeta de indicador (KPI): ícono, etiqueta, cifra y una nota visible debajo. La usan la consola, el dashboard y el
// presupuesto. claseValor: resalta la cifra (p. ej. «pill-warn» o «pill-bad»). children: algo debajo de la cifra, como una barra.
export default function Indicador({ icono: Icono, titulo, valor, nota, claseValor = '', className = '', children }) {
  return (
    <div className={['card kpi', className].filter(Boolean).join(' ')}>
      <span className="kpi-tit"><i className="kpi-ico"><Icono size={20} aria-hidden="true" /></i>{titulo}</span>
      <b className={['kpi-cifra', claseValor].filter(Boolean).join(' ')}>{valor}</b>
      {nota && <small className="kpi-nota">{nota}</small>}
      {children}
    </div>
  )
}
