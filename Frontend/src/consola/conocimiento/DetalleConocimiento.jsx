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
import Selector from '../../componentes/Selector'
import { aviso } from '../../componentes/aviso'
import DocumentoConocimiento from './DocumentoConocimiento'
import { confianza, fechaDe, inicioDe, periodoDe, PERIODOS, preguntasDe } from './comun'

// Utilidades
import { hoyIso } from '../../utilidades/formato'

// Estilos propios de esta página
import '../conocimiento.css'

// Detalle de un análisis de conocimiento: a la izquierda, datos, descargas, recientes y ajustes; a la derecha, el
// documento con el análisis como hojas de PDF.
export default function DetalleConocimiento() {
  const { id } = useParams()
  const navegar = useNavigate()
  const cliente = useQueryClient()
  const [periodo, setPeriodo] = useState('90')
  const [ajustes, setAjustes] = useState({ porcentaje_prueba: 30, max_depth: 4, n_clusters: 4 })
  const { data: resumen, isLoading, error } = useQuery({
    queryKey: ['analitica', 'resumen', id], queryFn: () => api(ANALITICA_RESUMEN_EXTRACCION(id)),
  })
  const { data: extracciones = [] } = useQuery({
    queryKey: ['analitica', 'extracciones'], queryFn: () => api(ANALITICA_EXTRACCIONES),
  })
  const analizar = useMutation({
    mutationFn: () => api(ANALITICA_ANALIZAR, { metodo: 'POST', datos: {
      periodo_inicio: inicioDe(periodo), periodo_fin: hoyIso(),
      porcentaje_prueba: Number(ajustes.porcentaje_prueba),
      max_depth: Number(ajustes.max_depth), n_clusters: Number(ajustes.n_clusters),
    } }),
    onSuccess: (nuevo) => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso('Análisis listo')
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
  const [clase, larga] = confianza(resumen?.confiabilidad)
  const cambiarAjuste = (campo) => (e) => setAjustes({ ...ajustes, [campo]: e.target.value })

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
              <div><dt>Periodo</dt><dd>{periodoDe(extraccion)}</dd></div>
              <div><dt>Preguntas</dt><dd>{preguntasDe(extraccion).toLocaleString('es-MX')}</dd></div>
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
                return (
                  <li key={e.id}>
                    <Link to={`/consola/conocimiento/${e.id}`} className={activo ? 'activo' : undefined} aria-current={activo ? 'page' : undefined}>
                      <span><b>{fechaDe(e.fecha_extraccion)}</b><small>{preguntasDe(e).toLocaleString('es-MX')} preguntas</small></span>
                      <span className={`tag ${c}`}>{texto}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="card columna conocimiento-lateral-bloque">
            <h2>Nuevo análisis</h2>
            <div className="frm conocimiento-form">
              <label>Periodo
                <Selector value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
                  {Object.entries(PERIODOS).map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
                </Selector>
              </label>
              <label>Detalle del árbol
                <Selector value={ajustes.max_depth} onChange={cambiarAjuste('max_depth')}>
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
                </Selector>
                <span className="sub">Más alto aprende más detalle.</span>
              </label>
              <label>Número de temas
                <Selector value={ajustes.n_clusters} onChange={cambiarAjuste('n_clusters')}>
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
                </Selector>
                <span className="sub">Cuántos grupos de preguntas formar.</span>
              </label>
              <label>% para prueba
                <Selector value={ajustes.porcentaje_prueba} onChange={cambiarAjuste('porcentaje_prueba')}>
                  {[10, 20, 30, 40, 50].map((n) => <option key={n} value={n}>{n} %</option>)}
                </Selector>
                <span className="sub">Parte que se reserva para calificar.</span>
              </label>
            </div>
            <button type="button" className="btn conocimiento-analizar" disabled={analizar.isPending} aria-busy={analizar.isPending} onClick={() => analizar.mutate()}>
              <Sparkles size={16} aria-hidden="true" /> {analizar.isPending ? 'Analizando…' : 'Analizar'}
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
