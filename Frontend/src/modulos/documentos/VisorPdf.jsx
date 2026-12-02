// Vista rápida del PDF de un documento Word. pdf.js se carga bajo demanda (como SuperDoc) y solo dibuja las páginas
// cercanas a la vista. La hoja queda blanca en ambos temas, como el documento y lo exportado.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MoveHorizontal, ZoomIn, ZoomOut } from 'lucide-react'

import Esqueleto from '../../componentes/Esqueleto'

// Páginas que se adelantan arriba y abajo de la que se está viendo
const ADELANTO = '100px 0px'
// Zoom manual: 100 % es el tamaño real de la hoja (96 ppp frente a los 72 del PDF)
const PASOS = [50, 75, 100, 125, 150, 200, 300]
const PUNTOS_POR_PULGADA = 96 / 72

export default function VisorPdf({ documento, onFallo }) {
  const marco = useRef(null)
  const hojas = useRef(new Map())
  const pendiente = useRef(null)
  const alFallar = useRef(onFallo)
  const [cargando, setCargando] = useState(true)
  const [fallo, setFallo] = useState(false)
  const [pdf, setPdf] = useState(null)
  const [paginas, setPaginas] = useState([])
  const [disponible, setDisponible] = useState(0)
  const [zoom, setZoom] = useState(null) // null = ajustado al ancho

  useEffect(() => { alFallar.current = onFallo }, [onFallo])

  // Lee el PDF y saca la medida de cada página para reservar su lugar desde el principio
  useEffect(() => {
    let vivo = true
    let tarea = null
    ;(async () => {
      try {
        const [pdfjs, trabajador] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ])
        if (!vivo) return
        pdfjs.GlobalWorkerOptions.workerSrc = trabajador.default
        tarea = pdfjs.getDocument({ data: new Uint8Array(await documento.arrayBuffer()), isEvalSupported: false })
        const cargado = await tarea.promise
        const medidas = []
        for (let numero = 1; numero <= cargado.numPages; numero++) {
          const pagina = await cargado.getPage(numero)
          const vista = pagina.getViewport({ scale: 1 })
          medidas.push({ numero, ancho: vista.width, alto: vista.height })
        }
        if (!vivo) return
        setPdf(cargado)
        setPaginas(medidas)
        setCargando(false)
      } catch {
        if (!vivo) return
        setCargando(false)
        setFallo(true)
      }
    })()
    return () => {
      vivo = false
      if (tarea) tarea.destroy().catch(() => undefined)
    }
  }, [documento])

  // El padre decide qué hacer si el PDF no se puede leer (vuelve al documento original)
  useEffect(() => {
    if (fallo) alFallar.current?.()
  }, [fallo])

  // El ancho disponible manda: en «ajustar al ancho» la hoja llena la columna, también en el teléfono
  useEffect(() => {
    if (cargando) return undefined
    const nodo = marco.current
    if (!nodo) return undefined
    const medir = () => {
      const estilo = getComputedStyle(nodo)
      setDisponible(Math.max(0, nodo.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight)))
    }
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(nodo)
    return () => observador.disconnect()
  }, [cargando])

  const baseAncho = paginas.length ? paginas[0].ancho * PUNTOS_POR_PULGADA : 0
  const escala = zoom !== null ? zoom / 100 : (disponible > 0 && baseAncho > 0 ? disponible / baseAncho : 1)
  const valor = escala * 100
  const porcentaje = Math.round(valor)
  const anterior = [...PASOS].reverse().find((paso) => paso < valor - 0.01)
  const siguiente = PASOS.find((paso) => paso > valor + 0.01)

  const registrarHoja = useCallback((numero, nodo) => {
    if (nodo) hojas.current.set(numero, nodo)
    else hojas.current.delete(numero)
  }, [])

  // Guarda qué parte de qué página se está leyendo para devolverla a la vista después del zoom
  const anotarPunto = () => {
    const nodo = marco.current
    if (!nodo || !hojas.current.size) return
    const caja = nodo.getBoundingClientRect()
    const y = caja.top + nodo.clientTop + Math.min(72, nodo.clientHeight / 3)
    let elegida = null
    for (const [numero, hoja] of hojas.current) {
      const cajaHoja = hoja.getBoundingClientRect()
      if (cajaHoja.bottom > y) {
        elegida = { numero, cajaHoja }
        break
      }
    }
    if (!elegida) {
      const ultima = [...hojas.current.entries()].at(-1)
      if (!ultima) return
      elegida = { numero: ultima[0], cajaHoja: ultima[1].getBoundingClientRect() }
    }
    const { numero, cajaHoja } = elegida
    const dentro = Math.min(1, Math.max(0, (y - cajaHoja.top) / cajaHoja.height))
    const x = caja.left + nodo.clientLeft + nodo.clientWidth / 2
    const dentroX = Math.min(1, Math.max(0, (x - cajaHoja.left) / cajaHoja.width))
    pendiente.current = { numero, dentro, dentroX, yVista: y - caja.top - nodo.clientTop }
  }

  const cambiarZoom = (siguienteZoom) => {
    anotarPunto()
    setZoom(siguienteZoom)
  }

  useLayoutEffect(() => {
    const punto = pendiente.current
    if (!punto) return
    pendiente.current = null
    const nodo = marco.current
    const hoja = hojas.current.get(punto.numero)
    if (!nodo || !hoja) return
    nodo.scrollTop = hoja.offsetTop + punto.dentro * hoja.offsetHeight - punto.yVista
    nodo.scrollLeft = hoja.offsetLeft + punto.dentroX * hoja.offsetWidth - nodo.clientWidth / 2
  }, [escala])

  if (fallo) return null
  return (
    <div className="visor-pdf-marco">
      {!cargando && disponible > 0 && (
        <div className="visor-pdf-barra" role="toolbar" aria-label="Zoom de la vista">
          <button type="button" className="btn ghost chico" aria-label="Alejar" title="Alejar"
            disabled={!anterior} onClick={() => cambiarZoom(anterior)}>
            <ZoomOut size={16} aria-hidden="true" />
          </button>
          <span className="visor-pdf-zoom" aria-live="polite" aria-atomic="true">{porcentaje} %</span>
          <button type="button" className="btn ghost chico" aria-label="Acercar" title="Acercar"
            disabled={!siguiente} onClick={() => cambiarZoom(siguiente)}>
            <ZoomIn size={16} aria-hidden="true" />
          </button>
          <button type="button" className="btn ghost chico" aria-label="Ajustar al ancho" title="Ajustar al ancho"
            aria-pressed={zoom === null} disabled={zoom === null} onClick={() => cambiarZoom(null)}>
            <MoveHorizontal size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="visor-pdf" ref={marco} aria-busy={cargando}>
        {cargando ? <Esqueleto forma="detalle" className="esq-con-margen" /> : (
          <div className="visor-pdf-paginas">
            {paginas.map((pagina) => (
              <HojaPdf key={pagina.numero} pdf={pdf} pagina={pagina} raiz={marco} registrar={registrarHoja}
                anchoHoja={disponible > 0 ? pagina.ancho * PUNTOS_POR_PULGADA * escala : 0} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// Una hoja de la vista: reserva su alto con la proporción de la página y dibuja el lienzo solo cuando se acerca a la vista
function HojaPdf({ pdf, pagina, anchoHoja, raiz, registrar }) {
  const hoja = useRef(null)
  const lienzo = useRef(null)
  const [visible, setVisible] = useState(false)
  const registrarNodo = useCallback((nodo) => {
    hoja.current = nodo
    registrar(pagina.numero, nodo)
  }, [registrar, pagina.numero])

  useEffect(() => {
    const nodo = hoja.current
    if (!nodo || !raiz.current) return undefined
    const observador = new IntersectionObserver(([entrada]) => setVisible(entrada.isIntersecting),
      { root: raiz.current, rootMargin: ADELANTO })
    observador.observe(nodo)
    return () => observador.disconnect()
  }, [raiz])

  useEffect(() => {
    const canvas = lienzo.current
    if (!visible || !pdf || !anchoHoja) {
      // Al alejarse de la vista se suelta el lienzo para no acumular memoria en documentos largos
      if (canvas) {
        canvas.width = 0
        canvas.height = 0
        delete canvas.dataset.pintada
      }
      return undefined
    }
    let vivo = true
    let tarea = null
    ;(async () => {
      try {
        const paginaPdf = await pdf.getPage(pagina.numero)
        if (!vivo) return
        const densidad = Math.min(window.devicePixelRatio || 1, 2)
        const vista = paginaPdf.getViewport({ scale: (anchoHoja * densidad) / pagina.ancho })
        if (!canvas) return
        delete canvas.dataset.pintada
        canvas.width = Math.floor(vista.width)
        canvas.height = Math.floor(vista.height)
        tarea = paginaPdf.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vista })
        await tarea.promise
        if (vivo) canvas.dataset.pintada = 'true'
      } catch {
        // Si una página falla, las demás siguen; el visor queda en blanco solo en esa hoja
      }
    })()
    return () => {
      vivo = false
      tarea?.cancel()
    }
  }, [visible, pdf, pagina, anchoHoja])

  return (
    <div className="visor-pdf-hoja" ref={registrarNodo}
      style={{ aspectRatio: `${pagina.ancho} / ${pagina.alto}`, width: anchoHoja || undefined }}>
      <canvas ref={lienzo} role="img" aria-label={`Página ${pagina.numero} de ${pdf?.numPages ?? ''}`} />
    </div>
  )
}
