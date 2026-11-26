// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lightbulb, Sparkles } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_ANALIZAR, ANALITICA_DATOS, ANALITICA_MODELOS, ANALITICA_RESUMEN } from '../modulos/api'

// Componentes
import Encabezado from '../componentes/Encabezado'
import Esqueleto from '../componentes/Esqueleto'
import Selector from '../componentes/Selector'
import { aviso } from '../componentes/aviso'
import DetallesAnalisis from './conocimiento/DetallesAnalisis'
import TarjetaIA from './conocimiento/TarjetaIA'
import TarjetaTemas from './conocimiento/TarjetaTemas'

// Utilidades
import { fechaCorta, hoyIso } from '../utilidades/formato'

// Estilos propios de esta página
import './conocimiento.css'

const PERIODOS = { 30: 'Últimos 30 días', 90: 'Últimos 90 días', anio: 'Este año' }
const CONFIANZA = {
  buena: ['ok', 'Confiabilidad buena'],
  regular: ['warn', 'Confiabilidad regular'],
  baja: ['bad', 'Confiabilidad baja'],
}

const inicioDe = (clave) => {
  const fecha = new Date()
  if (clave === 'anio') return `${fecha.getFullYear()}-01-01`
  fecha.setDate(fecha.getDate() - Number(clave))
  return fecha.toISOString().slice(0, 10)
}

// Conocimiento: un solo análisis, conclusiones en lenguaje simple y detalles técnicos en pestañas
export default function ConocimientoConsola() {
  const cliente = useQueryClient()
  const [periodo, setPeriodo] = useState('90')
  const [ajustes, setAjustes] = useState({ porcentaje_prueba: 30, max_depth: 4, n_clusters: 4 })
  const [pestana, setPestana] = useState('datos')
  const { data: resumen, isLoading, error } = useQuery({
    queryKey: ['analitica', 'resumen'], queryFn: () => api(ANALITICA_RESUMEN),
  })
  const { data: modelos = [] } = useQuery({
    queryKey: ['analitica', 'modelos'], queryFn: () => api(ANALITICA_MODELOS),
  })
  const { data: datos = [], isLoading: cargandoDatos } = useQuery({
    queryKey: ['analitica', 'datos'], queryFn: () => api(ANALITICA_DATOS), enabled: pestana === 'datos',
  })
  const analizar = useMutation({
    mutationFn: () => api(ANALITICA_ANALIZAR, { metodo: 'POST', datos: {
      periodo_inicio: inicioDe(periodo), periodo_fin: hoyIso(),
      porcentaje_prueba: Number(ajustes.porcentaje_prueba),
      max_depth: Number(ajustes.max_depth), n_clusters: Number(ajustes.n_clusters),
    } }),
    onSuccess: () => {
      cliente.invalidateQueries({ queryKey: ['analitica'], refetchType: 'all' })
      aviso('Análisis listo')
    },
    onError: (e) => aviso(e.message),
  })

  const extraccion = resumen?.ultima_extraccion
  const supervisado = resumen?.supervisado
  const noSupervisado = resumen?.no_supervisado
  const preguntas = extraccion ? (extraccion.estructura?.registros_utiles ?? extraccion.cantidad_registros ?? 0) : 0
  const anioAnalisis = extraccion ? new Date(extraccion.fecha_extraccion).getFullYear() : ''
  const cambiarAjuste = (campo) => (e) => setAjustes({ ...ajustes, [campo]: e.target.value })

  const encabezado = (
    <Encabezado titulo="Conocimiento" sub="Lo que Tmo-T AI aprende de las preguntas que recibe">
      <Selector className="chico" value={periodo} onChange={(e) => setPeriodo(e.target.value)} aria-label="Periodo">
        {Object.entries(PERIODOS).map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
      </Selector>
      <button className="btn" disabled={analizar.isPending} onClick={() => analizar.mutate()}>
        <Sparkles size={16} aria-hidden="true" /> {analizar.isPending ? 'Analizando…' : 'Analizar'}
      </button>
    </Encabezado>
  )

  if (isLoading) return <>{encabezado}<Esqueleto forma="kpis" etiqueta="Cargando el conocimiento" /></>
  if (error) return <>{encabezado}<div className="card error">{error.message}</div></>

  return (
    <>
      {encabezado}
      {!supervisado && !noSupervisado ? (
        <div className="card vacio mt">
          Aún no hay análisis. Pulsa <b>Analizar</b> para que Tmo-T AI revise las preguntas que ha recibido.
        </div>
      ) : (
        <>
          <section className="card columna mt">
            <h2>Conclusiones</h2>
            <ul className="conclusiones">
              {(resumen.conclusiones ?? []).map((frase) => (
                <li key={frase}><Lightbulb size={15} aria-hidden="true" /><span>{frase}</span></li>
              ))}
            </ul>
            {resumen.confiabilidad && <span className={`tag ${CONFIANZA[resumen.confiabilidad]?.[0] ?? 'warn'}`}>
              {CONFIANZA[resumen.confiabilidad]?.[1] ?? 'Confiabilidad regular'}
            </span>}
            {extraccion && <p className="sub">
              Último análisis: {fechaCorta(extraccion.fecha_extraccion)} {anioAnalisis}, con {Number(preguntas).toLocaleString('es-MX')} {preguntas === 1 ? 'pregunta' : 'preguntas'}.
            </p>}
          </section>

          <div className="conocimiento-resultados mt">
            <section className="card columna">
              <h2>¿Qué preguntas terminan en la IA?</h2>
              {supervisado ? <TarjetaIA modelo={supervisado} /> : <p className="sub vacio">Sin modelo supervisado.</p>}
            </section>
            <section className="card columna">
              <h2>¿De qué pregunta la gente?</h2>
              {noSupervisado ? <TarjetaTemas modelo={noSupervisado} /> : <p className="sub vacio">Sin modelo de temas.</p>}
            </section>
          </div>

          <DetallesAnalisis
            extraccion={extraccion} supervisado={supervisado} noSupervisado={noSupervisado}
            modelos={modelos} datos={datos} cargandoDatos={cargandoDatos}
            ajustes={ajustes} cambiarAjuste={cambiarAjuste}
            onAnalizar={() => analizar.mutate()} analizando={analizar.isPending}
            pestana={pestana} setPestana={setPestana}
          />
        </>
      )}
    </>
  )
}
