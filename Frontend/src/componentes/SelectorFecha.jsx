// Librerías
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Utilidades
import { fechaLarga, hoyIso } from '../utilidades/formato'
import { usePresencia } from '../utilidades/presencia'
import { SALIDA_MS } from './salida'

const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']
const dos = (n) => String(n).padStart(2, '0')
const iso = (a, m, d) => `${a}-${dos(m + 1)}-${dos(d)}`
const mesDe = (fecha) => { const [a, m] = fecha.split('-').map(Number); return { a, m: m - 1 } }

// Selector de fecha de la app (valor "AAAA-MM-DD").
// Con «estados» ({ fecha: clase }) solo se eligen los días marcados y «leyenda» explica sus colores (p. ej. minutas).
// «titulos» da el texto al pasar el mouse por cada clase ('ninguno' para los días sin marca); «opcional» permite dejarlo vacío; «min» y «max» limitan los días.
export default function SelectorFecha({ id, valor, onCambio, min, max, estados, leyenda, opcional = false,
  etiqueta = 'Elegir fecha', titulos = {}, ...resto }) {
  const [abierto, setAbierto] = useState(false)
  const { montado, saliendo } = usePresencia(abierto, SALIDA_MS) // el calendario se queda mientras se encoge
  const [mes, setMes] = useState(() => mesDe(valor || min || hoyIso()))
  const caja = useRef(null)
  const panel = useRef(null)
  const [posicion, setPosicion] = useState(null)

  // El panel flota sobre la pantalla (no lo recorta el scroll del formulario); abre hacia arriba si abajo no cabe
  useLayoutEffect(() => {
    if (!abierto) return
    const colocar = () => {
      const campo = caja.current.getBoundingClientRect()
      const alto = panel.current?.offsetHeight ?? 360
      const arriba = campo.bottom + 6 + alto > window.innerHeight && campo.top - 6 - alto > 0
      const ancho = Math.min(Math.max(campo.width, 280), window.innerWidth - 24)
      setPosicion({ left: Math.max(12, Math.min(campo.left, window.innerWidth - ancho - 12)), width: ancho, top: arriba ? campo.top - 6 - alto : campo.bottom + 6, arriba })
    }
    colocar()
    window.addEventListener('resize', colocar)
    window.addEventListener('scroll', colocar, true)
    return () => { window.removeEventListener('resize', colocar); window.removeEventListener('scroll', colocar, true) }
  }, [abierto])

  useEffect(() => {
    if (!abierto) return
    const fuera = (e) => { if (!caja.current?.contains(e.target) && !panel.current?.contains(e.target)) setAbierto(false) }
    const tecla = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setAbierto(false); caja.current?.querySelector('button')?.focus() } }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla, true)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla, true) }
  }, [abierto])

  const campo = () => caja.current?.querySelector('button')
  const abrir = () => {
    if (abierto) { setAbierto(false); return } // cerrar conserva la posición: así se encoge en su lugar
    setMes(mesDe(valor || min || hoyIso()))
    setPosicion(null)
    setAbierto(true)
  }
  const mover = (delta) => setMes(({ a, m }) => ({ a: a + Math.floor((m + delta) / 12), m: (m + delta + 12) % 12 }))
  const elegir = (d) => { onCambio(d); setAbierto(false); campo()?.focus() }

  const hueco = (new Date(mes.a, mes.m, 1).getDay() + 6) % 7
  const total = new Date(mes.a, mes.m + 1, 0).getDate()
  const nombreMes = new Date(mes.a, mes.m, 1).toLocaleDateString('es-MX', { month: 'long' })
  const titulo = `${nombreMes[0].toUpperCase()}${nombreMes.slice(1)} ${mes.a}`
  const hoy = hoyIso()

  return (
    <div className="sel-fecha" ref={caja}>
      <button type="button" id={id} className="sel-fecha-campo" aria-haspopup="dialog" aria-expanded={abierto} onClick={abrir} {...resto}>
        {valor ? fechaLarga(valor) : <span className="sel-fecha-vacio">Sin fecha</span>} <CalendarDays size={18} />
      </button>
      {montado && (
        <div className={`sel-fecha-panel${posicion?.arriba ? ' hacia-arriba' : ''}${saliendo ? ' saliendo' : ''}`} ref={panel} role="dialog"
          aria-label={etiqueta} inert={saliendo || undefined}
          style={posicion ? { left: posicion.left, width: posicion.width, top: posicion.top } : { visibility: 'hidden' }}>
          <div className="sel-fecha-cab">
            <button type="button" aria-label="Mes anterior" onClick={() => mover(-1)}><ChevronLeft size={18} /></button>
            <b>{titulo}</b>
            <button type="button" aria-label="Mes siguiente" onClick={() => mover(1)}><ChevronRight size={18} /></button>
          </div>
          <div className="sel-fecha-rejilla">
            {DIAS.map((d) => <span key={d} className="sel-fecha-sem">{d}</span>)}
            {Array.from({ length: hueco }, (_, i) => <span key={`h${i}`} />)}
            {Array.from({ length: total }, (_, i) => {
              const d = iso(mes.a, mes.m, i + 1)
              const estado = estados?.[d]
              const fuera = (min && d < min) || (max && d > max) || (estados && !estado)
              return (
                <button key={d} type="button" disabled={fuera} title={titulos[estado || 'ninguno']}
                  className={`sel-fecha-dia${estado ? ` ${estado}` : ''}${d === valor ? ' elegido' : ''}${d === hoy ? ' hoy' : ''}`}
                  onClick={() => elegir(d)}>{i + 1}</button>
              )
            })}
          </div>
          {(leyenda || opcional) && (
            <div className="sel-fecha-pie">
              {leyenda?.map(([clase, texto]) => <span key={clase}><i className={clase} />{texto}</span>)}
              {opcional && valor && <button type="button" className="btn ghost chico" onClick={() => elegir('')}>Quitar fecha</button>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
