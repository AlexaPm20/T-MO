// Librerías
import { Search } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Barra de filtros única de la app: una tarjeta de un renglón. A la izquierda «qué ver» (Interruptor y menús Selector
// con className="chico"); a la derecha «buscar y cómo verlo» (Busqueda, Alternar y el Interruptor de vista).
// En pantallas angostas pasa a dos renglones.
export default function BarraFiltros({ children, derecha, className = '', etiqueta = 'Filtros' }) {
  return (
    <div className={`card barra-filtros ${className}`} role="search" aria-label={etiqueta}>
      <div className="barra-filtros-izq">{children}</div>
      {derecha && <div className="barra-filtros-der">{derecha}</div>}
    </div>
  )
}

// Opciones dentro de una pista redondeada, como un switch. opciones: [{ valor, etiqueta, icono, cuenta, alerta, titulo }].
// Con soloIcono muestra solo el ícono (la etiqueta queda como texto accesible y de ayuda).
// Una pastilla de fondo se desliza hasta la opción elegida; si cambia el ancho de una opción (por su contador) o la pista
// pasa a dos renglones, se reacomoda.
// Con `pestanas` se anuncia como pestañas (tablist / tab) en lugar de un grupo de botones.
export function Interruptor({ opciones, valor, onCambio, etiqueta, soloIcono = false, pestanas = false, className = '' }) {
  const pista = useRef(null)
  const [pastilla, setPastilla] = useState(null)
  const [bordes, setBordes] = useState({ izq: false, der: false })
  const valorPrevio = useRef(valor)
  const cambioEn = useRef(0) // cuándo cambió la opción la persona: mientras se desliza, nada lo interrumpe

  useLayoutEffect(() => {
    const caja = pista.current
    if (!caja) return undefined
    // Se desliza cuando la persona cambia de opción, aunque la barra se reacomode a la mitad (por ejemplo, al recargar
    // la lista). Si la barra se acomoda sola (al entrar a la página o al cambiar el tamaño de la ventana), la pastilla
    // salta a su lugar sin animación.
    const medir = (animar) => {
      const activa = caja.querySelector('.chip[aria-pressed="true"]')
      if (!activa) { setPastilla(null); return }
      const nueva = { x: activa.offsetLeft, y: activa.offsetTop, ancho: activa.offsetWidth, alto: activa.offsetHeight }
      setPastilla((previa) => {
        if (previa && previa.x === nueva.x && previa.y === nueva.y && previa.ancho === nueva.ancho && previa.alto === nueva.alto) return previa
        return { ...nueva, animar: animar || performance.now() - cambioEn.current < 450 }
      })
    }
    // En pantallas angostas la pista se desliza: la opción elegida se queda a la vista
    const dejarVisible = (animar) => {
      const activa = caja.querySelector('.chip[aria-pressed="true"]')
      if (!activa || caja.scrollWidth <= caja.clientWidth + 1) return
      const cajaRect = caja.getBoundingClientRect()
      const activaRect = activa.getBoundingClientRect()
      const inicio = activaRect.left - cajaRect.left + caja.scrollLeft
      const fin = inicio + activaRect.width
      const margen = 30
      const suave = animar && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto'
      if (inicio - margen < caja.scrollLeft) caja.scrollTo({ left: Math.max(0, inicio - margen), behavior: suave })
      else if (fin + margen > caja.scrollLeft + caja.clientWidth) caja.scrollTo({ left: fin + margen - caja.clientWidth, behavior: suave })
    }
    // Desvanecidos de la orilla: indican que hay más opciones hacia ese lado
    const medirBordes = () => {
      const izq = caja.scrollLeft > 2
      const der = caja.scrollLeft + caja.clientWidth < caja.scrollWidth - 2
      setBordes((b) => (b.izq === izq && b.der === der ? b : { izq, der }))
    }
    const cambio = valorPrevio.current !== valor
    if (cambio) cambioEn.current = performance.now()
    medir(cambio)
    dejarVisible(cambio)
    medirBordes()
    valorPrevio.current = valor
    let cuadro = 0
    const alDesplazar = () => { cancelAnimationFrame(cuadro); cuadro = requestAnimationFrame(medirBordes) }
    caja.addEventListener('scroll', alDesplazar, { passive: true })
    let anchoCaja = caja.clientWidth
    const observador = new ResizeObserver(() => {
      // Si cambia el ancho de la barra (por ejemplo, al girar el teléfono), la opción elegida vuelve a quedar a la vista
      if (caja.clientWidth !== anchoCaja) { anchoCaja = caja.clientWidth; dejarVisible(false) }
      medir(false)
      medirBordes()
    })
    observador.observe(caja)
    caja.querySelectorAll('.chip').forEach((chip) => observador.observe(chip))
    return () => {
      cancelAnimationFrame(cuadro)
      caja.removeEventListener('scroll', alDesplazar)
      observador.disconnect()
    }
  }, [valor, opciones.length])

  return (
    <div ref={pista} className={`interruptor${pastilla ? ' con-pastilla' : ''}${bordes.izq ? ' pista-izq' : ''}${bordes.der ? ' pista-der' : ''} ${className}`} role={pestanas ? 'tablist' : 'group'} aria-label={etiqueta}>
      {pastilla && <span className={`interruptor-pastilla${pastilla.animar ? '' : ' quieta'}`} aria-hidden="true"
        style={{ width: pastilla.ancho, height: pastilla.alto, transform: `translate(${pastilla.x}px, ${pastilla.y}px)` }} />}
      {opciones.map((o) => {
        const Icono = o.icono
        return (
          <button key={String(o.valor)} type="button" aria-pressed={valor === o.valor} onClick={() => onCambio(o.valor)}
            role={pestanas ? 'tab' : undefined} aria-selected={pestanas ? valor === o.valor : undefined}
            className={`chip${soloIcono ? ' chip-icono' : ''}${o.alerta ? ' alerta' : ''}`}
            title={soloIcono ? o.etiqueta : o.titulo} aria-label={soloIcono ? o.etiqueta : undefined}>
            {Icono && <Icono size={soloIcono ? 16 : 14} aria-hidden="true" />}
            {!soloIcono && o.etiqueta}
            {!soloIcono && o.cuenta != null && <Cuenta valor={o.cuenta} />}
          </button>
        )
      })}
    </div>
  )
}

// Contador de una opción: late una vez cuando cambia el número (no al aparecer por primera vez)
function Cuenta({ valor }) {
  const anterior = useRef(valor)
  const [pulso, setPulso] = useState(0)
  useEffect(() => {
    if (anterior.current !== valor && anterior.current != null) setPulso((n) => n + 1)
    anterior.current = valor
  }, [valor])
  return <span key={pulso} className={`cuenta${pulso ? ' pulso' : ''}`}>{valor}</span>
}

// Campo de búsqueda de la barra
export function Busqueda({ valor, onCambio, placeholder = 'Buscar…', etiqueta = 'Buscar' }) {
  return (
    <label className="filtro buscar"><Search size={16} aria-hidden="true" />
      <input type="search" aria-label={etiqueta} value={valor} onChange={(e) => onCambio(e.target.value)} placeholder={placeholder} />
    </label>
  )
}

// Botón con ícono que se activa y desactiva (por ejemplo «Archivados»). titulo: ayuda opcional al pasar el cursor
export function Alternar({ activo, onCambio, icono: Icono, etiqueta, titulo }) {
  return (
    <button type="button" className="chip alternar" aria-pressed={activo} onClick={() => onCambio(!activo)} title={titulo ?? etiqueta}>
      {Icono && <Icono size={15} aria-hidden="true" />}{etiqueta}
    </button>
  )
}
