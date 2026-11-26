// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Download, FileDown } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

// Conexión con el backend (API)
import { api, descargar } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_ANALIZAR, ANALITICA_EXTRACCION_CSV, ANALITICA_EXTRACCIONES, ANALITICA_RESUMEN_EXTRACCION } from '../../modulos/api'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import Esqueleto from '../../componentes/Esqueleto'
import Flotante from '../../componentes/Flotante'
import { aviso } from '../../componentes/aviso'
import DocumentoConocimiento from './DocumentoConocimiento'
import GenerarReporte from './GenerarReporte'
import { confianza, fechaDe, periodoDe, preguntasDe } from './comun'

// Estilos propios de esta página
import '../conocimiento.css'

const POR_PAGINA = 10

// Detalle de un reporte de conocimiento: a la izquierda, datos y recientes; a la derecha, el documento con el reporte
// como hojas de PDF. El encabezado concentra el periodo, las descargas y el regreso a la lista.
export default function DetalleConocimiento() {
  const { id } = useParams()
  const navegar = useNavigate()
  const cliente = useQueryClient()
  const [verDescargas, setVerDescargas] = useState(false)
  const [cuantos, setCuantos] = useState(POR_PAGINA)
  const { data: resumen, isLoading, error } = useQuery({
    queryKey: ['analitica', 'resumen', id], queryFn: () => api(ANALITICA_RESUMEN_EXTRACCION(id)),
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
    mutationFn: () => descargar(ANALITICA_EXTRACCION_CSV(id), `conocimiento-${id}.csv`),
    onError: (e) => aviso(`No se pudo descargar el CSV: ${e.message}`),
  })

  const extraccion = resumen?.ultima_extraccion
  const reporte = resumen?.reporte
  const [clase, larga] = confianza(resumen?.confiabilidad)
  // Si el reporte abierto está más abajo, se muestran las páginas necesarias para verlo
  const posicion = extracciones.findIndex((e) => String(e.id) === String(id))
  const visibles = Math.max(cuantos, Math.ceil((posicion + 1) / POR_PAGINA) * POR_PAGINA)

  // El nombre del archivo PDF sale del título de la página mientras dura la impresión
  const imprimir = () => {
    if (!extraccion) return
    const anterior = document.title
    document.title = `Analisis-conocimiento-${String(extraccion.fecha_extraccion).slice(0, 10)}`
    const restaurar = () => { document.title = anterior }
    window.addEventListener('afterprint', restaurar, { once: true })
    window.print()
    setTimeout(restaurar, 2000)
  }

  const encabezado = (
    <Encabezado titulo="Conocimiento" sub="Lo que Tmo-T AI aprende de las preguntas que recibe">
      <GenerarReporte generando={analizar.isPending} onGenerar={(d) => analizar.mutate(d)} />
      {extraccion && (
        <Flotante icono={<Download size={19} />} titulo="Descargas" panelEtiqueta="Descargas del reporte"
          clasePanel="panel-descargas" abierto={verDescargas} onCambio={setVerDescargas}>
          {(cerrar) => (
            <>
              <div className="panel-notif-cab">
                <div><b>Descargas</b><span className="sub">Reporte del {fechaDe(extraccion.fecha_extraccion)}</span></div>
              </div>
              <div className="descargas-opciones">
                <button type="button" className="periodo-opcion" onClick={() => { cerrar(); imprimir() }}>
                  <b><FileDown size={15} aria-hidden="true" /> Reporte en PDF</b><small>Las hojas tal como se ven</small>
                </button>
                <button type="button" className="periodo-opcion" disabled={csv.isPending} onClick={() => csv.mutate()}>
                  <b><Download size={15} aria-hidden="true" /> {csv.isPending ? 'Descargando…' : 'Datos en CSV'}</b>
                  <small>Las preguntas del análisis</small>
                </button>
              </div>
              {extraccion.conjuntos?.length > 0 && (
                <ul className="conocimiento-archivos descargas-archivos">
                  {extraccion.conjuntos.map((conjunto) => (
                    <li key={conjunto.id}>
                      <span className="flex1">{conjunto.nombre}<small>{Number(conjunto.cantidad_registros).toLocaleString('es-MX')} registros</small></span>
                      <a className="btn ghost chico" href={conjunto.url} target="_blank" rel="noreferrer" download={conjunto.nombre}>
                        <Download size={15} aria-hidden="true" /> Descargar
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Flotante>
      )}
    </Encabezado>
  )

  const volver = (
    <Link className="conocimiento-volver" to="/consola/conocimiento">
      <ArrowLeft size={16} aria-hidden="true" /> Volver a conocimiento
    </Link>
  )

  if (isLoading) {
    return (
      <div className="conocimiento-detalle">
        {encabezado}
        {volver}
        <Esqueleto forma="detalle" etiqueta="Cargando el análisis" />
      </div>
    )
  }
  if (error) {
    return (
      <div className="conocimiento-detalle">
        {encabezado}
        {volver}
        <div className="card error">{error.status === 404 ? 'Ese análisis ya no existe.' : error.message}</div>
      </div>
    )
  }

  return (
    <div className="conocimiento-detalle">
      {encabezado}
      {volver}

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

          <section className="card columna conocimiento-lateral-bloque">
            <h2>Recientes</h2>
            <ul className="conocimiento-recientes">
              {extracciones.slice(0, visibles).map((e) => {
                const [c, , texto] = confianza(e.confiabilidad)
                const activo = String(e.id) === String(id)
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
            {extracciones.length > visibles && (
              <div className="conocimiento-mas">
                <span className="sub">{visibles} de {extracciones.length}</span>
                <button type="button" className="btn ghost chico" onClick={() => setCuantos(visibles + POR_PAGINA)}>Ver 10 más</button>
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
