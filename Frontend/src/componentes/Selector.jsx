// Librerías
import { Check, ChevronDown, Search } from 'lucide-react'
import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// Utilidades
import { usePresencia } from '../utilidades/presencia'
import { SALIDA_MS } from './salida'

const CON_BUSCADOR = 8 // con más opciones aparece un buscador arriba de la lista
const sinAcentos = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Convierte los <option> hijos en datos: así se reemplaza un <select> sin reescribir sus opciones
function leerOpciones(hijos) {
  const lista = []
  Children.forEach(hijos, (h) => {
    if (!isValidElement(h)) return
    if (h.type === 'option') {
      const { value, children, disabled, 'data-detalle': detalle, 'data-color': color } = h.props
      lista.push({ valor: String(value ?? children), texto: Children.toArray(children).join(''), disabled: !!disabled, detalle, color })
    } else if (h.props?.children) lista.push(...leerOpciones(h.props.children))
  })
  return lista
}

// Lista desplegable de la app con el mismo uso que un <select>: recibe <option> como hijos (con data-detalle y
// data-color opcionales) y llama onChange({ target: { value } }). La opción vacía y deshabilitada es el texto de ayuda.
// className «chico» lo deja compacto (filtros y tablas). Teclado: flechas, Enter, Escape y escribir para buscar.
export default function Selector({ value, onChange, children, disabled, className = '', id, ...resto }) {
  const opciones = leerOpciones(children)
  const ayuda = opciones.find((o) => o.valor === '' && o.disabled)
  const elegibles = opciones.filter((o) => o !== ayuda)
  const actual = opciones.find((o) => o.valor === String(value ?? ''))
  const [abierto, setAbierto] = useState(false)
  const { montado, saliendo } = usePresencia(abierto, SALIDA_MS) // la lista se queda mientras se encoge
  const [buscar, setBuscar] = useState('')
  const [marcada, setMarcada] = useState(0)
  const [posicion, setPosicion] = useState(null)
  const caja = useRef(null)
  const panel = useRef(null)
  const lista = useRef(null)
  const anchoNatural = useRef(0)
  const idLista = useId()
  const compacto = /(^|\s)chico(\s|$)/.test(className) && !/(^|\s)campo(\s|$)/.test(className)

  const visibles = buscar ? elegibles.filter((o) => sinAcentos(`${o.texto} ${o.detalle ?? ''}`).includes(sinAcentos(buscar))) : elegibles

  // El panel flota sobre la pantalla (no lo recorta el scroll de un modal); abre hacia arriba si abajo no cabe
  useLayoutEffect(() => {
    if (!abierto) return
    const colocar = () => {
      const campo = caja.current.getBoundingClientRect()
      const el = panel.current, ul = lista.current
      // Medidas naturales de la lista completa (sin recorte): así se decide el tamaño y no aparece barra si cabe
      const natural = el ? el.offsetHeight - (ul?.clientHeight ?? 0) + (ul?.scrollHeight ?? 0) : 280
      // Sin ancho fijo todavía (recién abierto) el panel toma el de su opción más larga: se guarda para las demás colocaciones
      if (el && !el.style.width) anchoNatural.current = el.offsetWidth + 1 // offsetWidth: sin la escala de la animación de entrada
      // Límites: el área de contenido (sin su padding) del modal o de la página, y nunca a menos de 12 px de la pantalla
      const zona = caja.current.closest('.modal, .dlg, main')
      const z = zona?.getBoundingClientRect(), cs = zona && getComputedStyle(zona)
      const minX = Math.max(12, z ? z.left + parseFloat(cs.paddingLeft) : 0)
      const maxX = Math.min(window.innerWidth - 12, z ? z.right - parseFloat(cs.paddingRight) : window.innerWidth)
      // Al menos el ancho del campo, o el de su opción más larga si es mayor, sin pasar los márgenes del contenido
      const ancho = Math.min(Math.max(campo.width, anchoNatural.current), maxX - minX)
      const left = Math.max(minX, Math.min(campo.left, maxX - ancho))
      // Alto: toda la lista si cabe abajo (o arriba); si no, el lado con más espacio y solo ahí se desplaza
      const abajo = window.innerHeight - campo.bottom - 18, encima = campo.top - 18
      const arriba = natural > abajo && encima > abajo
      const alto = Math.min(natural, arriba ? encima : abajo)
      setPosicion({ left, width: ancho, alto, top: arriba ? campo.top - 6 - alto : campo.bottom + 6, arriba })
    }
    colocar()
    window.addEventListener('resize', colocar)
    window.addEventListener('scroll', colocar, true)
    return () => { window.removeEventListener('resize', colocar); window.removeEventListener('scroll', colocar, true) }
  }, [abierto, visibles.length])

  useEffect(() => {
    if (!abierto) return
    const fuera = (e) => { if (!caja.current?.contains(e.target) && !panel.current?.contains(e.target)) setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  useEffect(() => { if (abierto) lista.current?.querySelector('.marcada')?.scrollIntoView({ block: 'nearest' }) }, [marcada, abierto])

  const abrir = () => {
    if (disabled) return
    setBuscar('')
    setPosicion(null)
    setMarcada(Math.max(0, elegibles.findIndex((o) => o === actual)))
    setAbierto(true)
  }
  const elegir = (o) => {
    if (!o || o.disabled) return
    setAbierto(false)
    caja.current?.querySelector('button')?.focus()
    if (o.valor !== String(value ?? '')) onChange?.({ target: { value: o.valor } })
  }
  const teclas = (e) => {
    if (!abierto) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); abrir() }
      return
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAbierto(false); caja.current?.querySelector('button')?.focus() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setMarcada((i) => Math.min(i + 1, visibles.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setMarcada((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); elegir(visibles[marcada]) }
    else if (e.key === 'Tab') setAbierto(false)
    else if (elegibles.length <= CON_BUSCADOR && e.key.length === 1) {
      // Sin buscador: escribir salta a la primera opción que empieza con esa letra
      const i = visibles.findIndex((o) => sinAcentos(o.texto).startsWith(sinAcentos(e.key)))
      if (i >= 0) setMarcada(i)
    }
  }

  return (
    <div className={`selector ${className}`} ref={caja} onKeyDown={teclas}>
      <button type="button" id={id} className="selector-campo" disabled={disabled} aria-haspopup="listbox" aria-expanded={abierto}
        title={actual && actual !== ayuda ? actual.texto : undefined}
        aria-controls={abierto ? idLista : undefined} onClick={() => (abierto ? setAbierto(false) : abrir())} {...resto}>
        {actual?.color && <i className="selector-punto" style={{ background: actual.color }} />}
        {compacto ? (
          /* En filtros el campo mide lo que su opción más larga: así abarca lo mismo que la lista al abrirse */
          <span className="selector-texto">
            <span className={actual && actual !== ayuda ? 'selector-valor' : 'selector-vacio'}>{actual?.texto ?? ayuda?.texto ?? 'Elige…'}</span>
            {opciones.map((o) => <span key={o.valor} className={`selector-medida${o.color ? ' con-punto' : ''}`} aria-hidden="true">{o.texto}</span>)}
          </span>
        ) : <span className={actual && actual !== ayuda ? 'selector-valor' : 'selector-vacio'}>{actual?.texto ?? ayuda?.texto ?? 'Elige…'}</span>}
        <ChevronDown size={16} className="selector-flecha" />
      </button>
      {/* La lista va sobre el body: así no la recorta ni la desplaza un contenedor con overflow, filter o transform */}
      {montado && createPortal(
        /* preventDefault: dentro de un <label>, el clic en una opción no debe volver a abrir la lista */
        <div className={`selector-panel${posicion?.arriba ? ' hacia-arriba' : ''}${saliendo ? ' saliendo' : ''}`} ref={panel} inert={saliendo || undefined}
          style={posicion ? { left: posicion.left, width: posicion.width, top: posicion.top, maxHeight: posicion.alto } : { visibility: 'hidden', left: 0, top: 0 }} onClick={(e) => e.preventDefault()}>
          {elegibles.length > CON_BUSCADOR && (
            <label className="selector-buscar"><Search size={15} />
              <input autoFocus value={buscar} placeholder="Buscar…" aria-label="Buscar opción"
                onChange={(e) => { setBuscar(e.target.value); setMarcada(0) }} />
            </label>
          )}
          <ul role="listbox" id={idLista} ref={lista} aria-activedescendant={visibles[marcada] ? `${idLista}-${marcada}` : undefined}>
            {visibles.map((o, i) => (
              <li key={o.valor} id={`${idLista}-${i}`} role="option" aria-selected={o === actual} aria-disabled={o.disabled}
                className={`${i === marcada ? 'marcada' : ''}${o.disabled ? ' deshabilitada' : ''}`}
                onMouseEnter={() => setMarcada(i)} onMouseDown={(e) => { e.preventDefault(); elegir(o) }}>
                {o.color && <i className="selector-punto" style={{ background: o.color }} />}
                <span><span>{o.texto}</span>{o.detalle && <small>{o.detalle}</small>}</span>
                {o === actual && <Check size={16} className="selector-check" />}
              </li>
            ))}
            {!visibles.length && <li className="selector-nada">Sin coincidencias</li>}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  )
}
