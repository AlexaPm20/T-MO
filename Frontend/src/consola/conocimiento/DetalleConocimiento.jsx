// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Lightbulb } from 'lucide-react'
import { IconoPdf } from '../../componentes/IconosDocumento'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

// Conexión con el backend (API)
import { api, descargar } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_ANALIZAR, ANALITICA_EXTRACCION_CSV, ANALITICA_EXTRACCIONES, ANALITICA_RESUMEN, ANALITICA_RESUMEN_EXTRACCION } from '../../modulos/api'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import Flotante from '../../componentes/Flotante'
import { aviso } from '../../componentes/aviso'
import DocumentoConocimiento from './DocumentoConocimiento'
import GenerarReporte from './GenerarReporte'
import { confianza, fechaDe, periodoDe, preguntasDe } from './comun'

// Estilos propios de esta página
import '../conocimiento.css'

// Alto de cada renglón de «Recientes» (con su separación): la página muestra los que caben en la tarjeta, sin scroll
const ALTO_RECIENTE = 52

// Cuántos renglones caben en el alto del elemento; se recalcula al cambiar el tamaño de la ventana
function useCaben(alto) {
  const [nodo, ref] = useState(null)
  const [caben, setCaben] = useState(5)
  useEffect(() => {
    if (!nodo) return undefined
    const observador = new ResizeObserver(([e]) => setCaben(Math.max(3, Math.floor((e.contentRect.height + 4) / alto))))
    observador.observe(nodo)
    return () => observador.disconnect()
  }, [nodo, alto])
  return [ref, caben]
}

// Detalle de un reporte de conocimiento: a la izquierda, datos y recientes; a la derecha, el documento con el reporte
// como hojas de PDF. El encabezado concentra el periodo, las descargas y el regreso a la lista.
// «conocimiento36_objetivo.csv» (nombre anterior) se muestra como «objetivo_36.csv», igual que los nuevos
const nombreConjunto = (nombre = '') => nombre.replace(/^conocimiento(\d+)_(.+)\.csv$/, '$2_$1.csv')

export default function DetalleConocimiento() {
  const { id } = useParams()
  const navegar = useNavigate()
  const cliente = useQueryClient()
  const [verDescargas, setVerDescargas] = useState(false)
  const [elegida, setPagina] = useState(null)
  const [refRecientes, porPagina] = useCaben(ALTO_RECIENTE)
  // Sin id en la ruta (/consola/conocimiento) se abre el último reporte generado
  const { data: resumen, isLoading, error } = useQuery({
    queryKey: ['analitica', 'resumen', id ?? 'ultimo'],
    queryFn: () => api(id ? ANALITICA_RESUMEN_EXTRACCION(id) : ANALITICA_RESUMEN),
  })
  const { data: extracciones = [] } = useQuery({
    queryKey: ['analitica', 'extracciones'], queryFn: () => api(ANALITICA_EXTRACCIONES),
  })
  const analizar = useMutation({
    mutationFn: (dias) => api(ANALITICA_ANALIZAR, { metodo: 'POST', datos: { dias } }),
    onSuccess: (nuevo) => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso('Reporte listo')
      const nuevoId = nuevo?.ultima_extraccion?.id
      if (nuevoId) navegar(`/consola/conocimiento/${nuevoId}`)
    },
    onError: (e) => aviso(e.message),
  })
  const csv = useMutation({
    mutationFn: () => descargar(ANALITICA_EXTRACCION_CSV(actual), `conocimiento-${actual}.csv`),
    onError: (e) => aviso(`No se pudo descargar el CSV: ${e.message}`),
  })

  const extraccion = resumen?.ultima_extraccion
  const actual = id ?? extraccion?.id
  const reporte = resumen?.reporte
  const [clase, larga] = confianza(resumen?.confiabilidad)
  // Mientras no se cambie de página a mano, se muestra la que contiene el reporte abierto
  const posicion = extracciones.findIndex((e) => String(e.id) === String(actual))
  const paginas = Math.max(1, Math.ceil(extracciones.length / porPagina))
  const pagina = Math.min(paginas - 1, elegida ?? Math.max(0, Math.floor(posicion / porPagina)))
  const enPagina = extracciones.slice(pagina * porPagina, (pagina + 1) * porPagina)

  // «Reporte en PDF»: se arma con los datos (pdfConocimiento.js, que se carga al pulsar) y se descarga directo
  const pdf = useMutation({
    mutationFn: async () => {
      const { descargarConocimiento } = await import('./pdfConocimiento')
      await descargarConocimiento(resumen, extraccion)
    },
    onError: (e) => aviso(`No se pudo generar el PDF: ${e.message}`),
  })
  const imprimir = () => {
    if (extraccion && !pdf.isPending) pdf.mutate()
  }

  const encabezado = (
    <Encabezado titulo="Conocimiento" sub="Lo que Tmo-T AI aprende de las preguntas que recibe">
      <GenerarReporte generando={analizar.isPending} onGenerar={(d) => analizar.mutate(d)} />
      {extraccion && (
        <Flotante icono={<><Download size={16} aria-hidden="true" /> Descargar</>} titulo="Descargar" etiqueta="Descargar"
          panelEtiqueta="Descargar" claseBoton="btn sec" clasePanel="panel-descargas" abierto={verDescargas} onCambio={setVerDescargas}>
          {(cerrar) => (
            <>
              <div className="panel-notif-cab">
                <div><b>Descargar</b><span className="sub">Reporte del {fechaDe(extraccion.fecha_extraccion)}</span></div>
              </div>
              <div className="descargas-opciones">
                <button type="button" className="periodo-opcion" onClick={() => { cerrar(); imprimir() }}>
                  <b><IconoPdf size={15} /> Reporte en PDF</b><small>Hoja carta, lista para compartir</small>
                </button>
                <button type="button" className="periodo-opcion" disabled={csv.isPending} onClick={() => csv.mutate()}>
                  <b><Download size={15} aria-hidden="true" /> {csv.isPending ? 'Descargando…' : 'Datos en CSV'}</b>
                  <small>Las preguntas del análisis</small>
                </button>
              </div>
              {extraccion.conjuntos?.length > 0 && (
                <div className="descargas-opciones descargas-archivos">
                  {extraccion.conjuntos.map((conjunto) => (
                    <a key={conjunto.id} className="periodo-opcion" href={conjunto.url} target="_blank" rel="noreferrer"
                      download={nombreConjunto(conjunto.nombre)} onClick={cerrar}>
                      <b><FileSpreadsheet size={15} aria-hidden="true" /> {nombreConjunto(conjunto.nombre)}</b>
                      <small>{Number(conjunto.cantidad_registros).toLocaleString('es-MX')} registros</small>
                    </a>
                  ))}
                </div>
              )}
            </>
          )}
        </Flotante>
      )}
    </Encabezado>
  )

  if (isLoading) {
    return (
      <div className="conocimiento-detalle">
        {encabezado}
        <Esqueleto forma="consola-conocimiento" etiqueta="Cargando el análisis" />
      </div>
    )
  }
  if (error) {
    return (
      <div className="conocimiento-detalle">
        {encabezado}
        <div className="card error">{error.status === 404 ? 'Ese análisis ya no existe.' : error.message}</div>
      </div>
    )
  }

  if (!extraccion) {
    return (
      <div className="conocimiento-detalle">
        {encabezado}
        <EstadoContenido icono={Lightbulb} titulo="Aún no hay reportes"
          descripcion="Genera el primero con «Generar reporte»: elige 7, 15 o 30 días y se arma con las preguntas de ese periodo." />
      </div>
    )
  }

  return (
    <div className="conocimiento-detalle">
      {encabezado}

      <div className="conocimiento-columnas">
        <div className="conocimiento-lateral" aria-label="Datos y opciones del análisis">
          <section className="card columna conocimiento-lateral-bloque">
            <h2>Análisis seleccionado</h2>
            <dl className="conocimiento-datos">
              <div><dt>Fecha</dt><dd>{fechaDe(extraccion?.fecha_extraccion)}</dd></div>
              <div><dt>Periodo</dt><dd>{reporte?.dias ? `${reporte.dias} días · ` : ''}{periodoDe(extraccion)}</dd></div>
              <div><dt>Preguntas</dt><dd>{(reporte?.cifras?.preguntas ?? preguntasDe(extraccion)).toLocaleString('es-MX')}</dd></div>
            </dl>
            <span className={`tag ${clase}`}>{larga}</span>
          </section>

          <section className="card columna conocimiento-lateral-bloque conocimiento-recientes-bloque">
            <h2>Recientes</h2>
            <ul ref={refRecientes} className="conocimiento-recientes">
              {enPagina.map((e) => {
                const [c, , texto] = confianza(e.confiabilidad)
                const activo = String(e.id) === String(actual)
                const nDias = e.estructura?.reporte?.dias
                const nPreguntas = e.estructura?.reporte?.cifras?.preguntas ?? preguntasDe(e)
                return (
                  <li key={e.id}>
                    <Link to={`/consola/conocimiento/${e.id}`} className={activo ? 'activo' : undefined} aria-current={activo ? 'page' : undefined}>
                      <span><b>{fechaDe(e.fecha_extraccion)}</b><small>{nDias ? `${nDias} días · ` : ''}{nPreguntas.toLocaleString('es-MX')} preguntas</small></span>
                      <span className={`tag ${c}`}>{texto}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
            {paginas > 1 && (
              <div className="conocimiento-mas">
                <button type="button" className="chip chip-icono" aria-label="Página anterior" disabled={pagina === 0}
                  onClick={() => setPagina(pagina - 1)}><ChevronLeft size={16} /></button>
                <span className="sub">Página {pagina + 1} de {paginas}</span>
                <button type="button" className="chip chip-icono" aria-label="Página siguiente" disabled={pagina >= paginas - 1}
                  onClick={() => setPagina(pagina + 1)}><ChevronRight size={16} /></button>
              </div>
            )}
          </section>

        </div>

        <div className="conocimiento-visor">
          <DocumentoConocimiento resumen={resumen} extraccion={extraccion} />
        </div>
      </div>
    </div>
  )
}
