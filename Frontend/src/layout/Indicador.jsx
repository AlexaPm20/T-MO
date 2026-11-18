// Mosaico de indicador: icono en cuadro plano, etiqueta y cifra
export default function Indicador({ icono: Icono, titulo, valor, nota, className = '' }) {
  return (
    <div className={`card kpi sis-kpi${className ? ` ${className}` : ''}`} title={nota}>
      <span className="kpi-tit"><i className="kpi-ico"><Icono size={20} aria-hidden="true" /></i>{titulo}</span>
      <b>{valor}</b>
    </div>
  )
}
