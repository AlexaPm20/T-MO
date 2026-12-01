// Librerías
import { LoaderCircle, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'

// Utilidades
import { rutaDe } from '../utilidades/word'
import { useArchivoLocal } from '../utilidades/cacheArchivos'

const MAX_FILAS = 300
const MAX_COLUMNAS = 40

// Deja la celda como texto corto; las fechas y números ya vienen formateados por SheetJS
const texto = (valor) => String(valor ?? '').replace(/\s+/g, ' ').trim()

// Vista previa de una hoja de cálculo (xlsx, xls, csv u ods) sin salir de la app
export default function VistaPreviaHoja({ archivo }) {
  const [estado, setEstado] = useState('cargando')
  const [error, setError] = useState('')
  const [hojas, setHojas] = useState([])
  const [activa, setActiva] = useState(0)
  const url = useArchivoLocal(archivo.url)

  useEffect(() => {
    let activo = true
    const control = new AbortController()
    ;(async () => {
      try {
        const respuesta = await fetch(rutaDe(url), { signal: control.signal })
        if (!respuesta.ok) throw new Error('No se pudo descargar el archivo.')
        const modulo = await import('xlsx')
        const XLSX = modulo.default ?? modulo
        const libro = XLSX.read(new Uint8Array(await respuesta.arrayBuffer()), { type: 'array' })
        if (!activo) return
        const nombres = libro.SheetNames.slice(0, 12)
        const siguientes = nombres.map((nombre) => {
          const filas = XLSX.utils.sheet_to_json(libro.Sheets[nombre], {
            header: 1, raw: false, defval: '', blankrows: false,
          })
          return {
            nombre,
            filas: filas.slice(0, MAX_FILAS).map((fila) => fila.slice(0, MAX_COLUMNAS).map(texto)),
            totalFilas: filas.length,
          }
        })
        setHojas(siguientes)
        setEstado('listo')
      } catch (e) {
        if (!activo || e.name === 'AbortError') return
        setError(e.message || 'No se pudo leer la hoja de cálculo.')
        setEstado('error')
      }
    })()
    return () => { activo = false; control.abort() }
  }, [url])

  if (estado === 'cargando') {
    return <div className="vista-previa-hoja-cargando" role="status"><LoaderCircle className="gira" size={26} />
      <b>Preparando la hoja…</b><span className="sub">Leyendo filas y columnas</span></div>
  }
  if (estado === 'error') {
    return <div className="vista-previa-hoja-error"><TriangleAlert size={28} />
      <b>No se pudo mostrar la hoja</b><span className="sub">{error}</span>
      <span className="sub">Puedes descargarla con el botón de arriba.</span></div>
  }
  const hoja = hojas[activa]
  if (!hoja || !hoja.filas.length) {
    return <div className="vista-previa-hoja-error"><b>La hoja está vacía.</b>
      <span className="sub">No hay filas para mostrar.</span></div>
  }

  return (
    <div className="vista-previa-hoja">
      {hojas.length > 1 && <div className="hoja-pestanas" role="tablist" aria-label="Hojas del archivo">
        {hojas.map((h, i) => <button key={h.nombre} type="button" role="tab" aria-selected={i === activa}
          className={i === activa ? 'activa' : ''} onClick={() => setActiva(i)}>{h.nombre}</button>)}
      </div>}
      <div className="hoja-tabla-envoltura">
        <table className="hoja-tabla">
          <tbody>
            {hoja.filas.map((fila, i) => <tr key={i}>
              {fila.map((celda, j) => <td key={j}>{celda}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
      {(hoja.totalFilas > MAX_FILAS || hoja.filas.some((fila) => fila.length >= MAX_COLUMNAS)) && (
        <p className="hoja-aviso">Vista parcial: se muestran hasta {MAX_FILAS} filas y {MAX_COLUMNAS} columnas.</p>
      )}
    </div>
  )
}
