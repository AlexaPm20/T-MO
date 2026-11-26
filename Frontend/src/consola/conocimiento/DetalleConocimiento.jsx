// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Download, FileDown, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

// Conexión con el backend (API)
import { api, descargar } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_ANALIZAR, ANALITICA_EXTRACCION_CSV, ANALITICA_EXTRACCIONES, ANALITICA_RESUMEN_EXTRACCION } from '../../modulos/api'

// Componentes
import Esqueleto from '../../componentes/Esqueleto'
import { Interruptor } from '../../componentes/BarraFiltros'
import { aviso } from '../../componentes/aviso'
import DocumentoConocimiento from './DocumentoConocimiento'
import { DIAS, confianza, fechaDe, periodoDe, preguntasDe } from './comun'

// Estilos propios de esta página
import '../conocimiento.css'

// Detalle de un reporte de conocimiento: a la izquierda, datos, descargas, recientes y periodo; a la derecha, el
// documento con el reporte como hojas de PDF.
export default function DetalleConocimiento() {
  const { id } = useParams()
  const navegar = useNavigate()
  const cliente = useQueryClient()
  const [dias, setDias] = useState(7)
  const { data: resumen, isLoading, error } = useQuery({
    queryKey: ['analitica', 'resumen', id], queryFn: () => api(ANALITICA_RESUMEN_EXTRACCION(id)),
  })
  const { data: extracciones = [] } = useQuery({
    queryKey: ['analitica', 'extracciones'], queryFn: () => api(ANALITICA_EXTRACCIONES),
  })
  const analizar = useMutation({
    mutationFn: () => api(ANALITICA_ANALIZAR, { metodo: 'POST', datos: { dias } }),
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

  const volver = (
    <Link className="conocimiento-volver" to="/consola/conocimiento">
      <ArrowLeft size={16} aria-hidden="true" /> Volver a conocimiento
    </Link>
  )

  if (isLoading) {
    return (
      <div className="conocimiento-detalle">
        {volver}
        <Esqueleto forma="detalle" etiqueta="Cargando el análisis" />
      </div>
    )
  }
  if (error) {
    return (
      <div className="conocimiento-detalle">
        {volver}
        <div className="card error">{error.status === 404 ? 'Ese análisis ya no existe.' : error.message}</div>
      </div>
    )
  }

  return (
    <div className="conocimiento-detalle">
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
            <h2>Descargas</h2>
            <div className="conocimiento-descargas">
              <button type="button" className="btn ghost" disabled={!extraccion} onClick={imprimir}>
                <FileDown size={16} aria-hidden="true" /> Descargar PDF
              </button>
              <button type="button" className="btn ghost" disabled={!extraccion || csv.isPending} aria-busy={csv.isPending} onClick={() => csv.mutate()}>
                <Download size={16} aria-hidden="true" /> {csv.isPending ? 'Descargando…' : 'Descargar CSV'}
              </button>
            </div>
            {extraccion?.conjuntos?.length > 0 && (
              <ul className="conocimiento-archivos">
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
          </section>

          <section className="card columna conocimiento-lateral-bloque">
            <h2>Recientes</h2>
            <ul className="conocimiento-recientes">
              {extracciones.map((e) => {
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
          </section>

          <section className="card columna conocimiento-lateral-bloque">
            <h2>Nuevo reporte</h2>
            <div className="conocimiento-form">
              <span className="lbl">Periodo</span>
              <Interruptor etiqueta="Periodo del reporte" valor={dias} onCambio={(valor) => setDias(Number(valor))}
                opciones={DIAS.map((d) => ({ valor: d, etiqueta: `${d} días` }))} />
              <span className="sub">El periodo termina hoy y empieza {dias - 1} días atrás.</span>
            </div>
            <button type="button" className="btn conocimiento-analizar" disabled={analizar.isPending} aria-busy={analizar.isPending} onClick={() => analizar.mutate()}>
              <Sparkles size={16} aria-hidden="true" /> {analizar.isPending ? 'Generando…' : 'Generar reporte'}
            </button>
          </section>
        </div>

        <div className="conocimiento-visor">
          <DocumentoConocimiento resumen={resumen} extraccion={extraccion} />
        </div>
      </div>
    </div>
  )
}
