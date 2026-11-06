// Librerías
import { useRef } from 'react'

// Separa los miles con comas
function agrupar(valor) {
  const [entero, decimal] = String(valor ?? '').split('.')
  const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return decimal === undefined ? miles : `${miles}.${decimal}`
}

// Campo de pesos con separador de miles y hasta dos decimales
export default function CampoMoneda({ id, valor, onChange, disabled }) {
  const campo = useRef(null)
  const cambiar = (e) => {
    const escrito = e.target.value
    let limpio = escrito.replace(/[^\d.]/g, '')
    if (!/^\d*(\.\d{0,2})?$/.test(limpio)) return
    limpio = limpio.replace(/^0+(?=\d)/, '')
    if (limpio.startsWith('.')) limpio = `0${limpio}`
    if (limpio.split('.')[0].length > 10) return
    const significativos = escrito.slice(0, e.target.selectionStart).replace(/[^\d.]/g, '').length
    onChange(limpio)
    const formateado = agrupar(limpio)
    let posicion = 0, vistos = 0
    while (posicion < formateado.length && vistos < significativos) {
      if (/[\d.]/.test(formateado[posicion])) vistos++
      posicion++
    }
    requestAnimationFrame(() => {
      if (campo.current === document.activeElement) campo.current.setSelectionRange(posicion, posicion)
    })
  }
  return <div className="campo-moneda"><span aria-hidden="true">$</span><input ref={campo} id={id} type="text" inputMode="decimal" autoComplete="off" required disabled={disabled}
    value={agrupar(valor)} onChange={cambiar} onFocus={(e) => e.target.select()}
    onBlur={() => { if (valor !== '' && Number.isFinite(Number(valor))) onChange(Number(valor).toFixed(2)) }} />
    <span aria-hidden="true">MXN</span></div>
}
