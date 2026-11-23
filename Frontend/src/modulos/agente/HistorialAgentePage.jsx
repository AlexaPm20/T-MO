// Librerías
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, History, X } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { PETICIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import BarraFiltros, { Busqueda } from '../../componentes/BarraFiltros'
import Encabezado from '../../componentes/Encabezado'
import { ESTADOS, Peticion, TIPOS, useEsLider } from './comun'
import Selector from '../../componentes/Selector'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import { clasePresencia, useCambio, useListaPresente } from '../presenciaLista'

const VACIOS = { estado: '', tipo: '', riesgo: '', usuario: '', desde: '', hasta: '', q: '' }

// Historial completo de peticiones al agente con filtros (estado, tipo, riesgo, persona, fechas y texto)
export default function HistorialAgentePage() {
  const { usuario } = useSesion()
  const esLider = useEsLider()
  const [filtros, setFiltros] = useState(VACIOS)
  const cambiar = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }))

  const { data: peticiones = [], isLoading, error } = useQuery({
    queryKey: ['peticiones', filtros], queryFn: () => api(PETICIONES(filtros)), placeholderData: (previo) => previo,
  })
  // Las personas salen de todo el historial (sin filtros) para que el filtro no se vacíe al usarlo
  const { data: todas = [] } = useQuery({ queryKey: ['peticiones', {}], queryFn: () => api(PETICIONES()), enabled: esLider })
  const personas = useMemo(() => [...new Map(todas.map((p) => [p.usuario, p.usuario_nombre])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1])), [todas])
  const hayFiltros = Object.values(filtros).some(Boolean)
  // Al filtrar, lo que deja de coincidir sale y lo nuevo entra (con muchos cambios, cascada normal)
  const filas = useListaPresente(peticiones)
  const cambioCuenta = useCambio(isLoading ? null : peticiones.length)

  return (
    <>
      <Encabezado titulo="Historial del agente" sub={esLider ? 'Tus peticiones y las de las personas de tus proyectos' : 'Todas tus peticiones al agente'}>
        <Link className="btn ghost" to="/agente"><ArrowLeft size={16} /> Volver al agente</Link>
      </Encabezado>


      {/* Los filtros quedan fijos y solo la lista se desplaza dentro de su mosaico */}
      <BarraFiltros className="historial-filtros" etiqueta="Filtros del historial" derecha={<>
        <Busqueda valor={filtros.q} onCambio={(q) => setFiltros((f) => ({ ...f, q }))} placeholder="Buscar en el comando o la respuesta…" />
        {hayFiltros && <button className="btn ghost chico escala-entrada" onClick={() => setFiltros(VACIOS)}><X size={16} aria-hidden="true" /> Limpiar filtros</button>}
      </>}>
        <Selector className="chico" value={filtros.estado} aria-label="Estado" onChange={cambiar('estado')}>
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS).map(([k, [etiqueta]]) => <option key={k} value={k}>{etiqueta}</option>)}
        </Selector>
        <Selector className="chico" value={filtros.tipo} aria-label="Tipo" onChange={cambiar('tipo')}>
          <option value="">Todos los tipos</option>
          {Object.entries(TIPOS).map(([k, etiqueta]) => <option key={k} value={k}>{etiqueta}</option>)}
        </Selector>
        <Selector className="chico" value={filtros.riesgo} aria-label="Riesgo" onChange={cambiar('riesgo')}>
          <option value="">Cualquier riesgo</option>
          <option value="bajo">Riesgo bajo</option>
          <option value="alto">Alto riesgo</option>
        </Selector>
        {esLider && (
          <Selector className="chico" value={filtros.usuario} aria-label="Persona" onChange={cambiar('usuario')}>
            <option value="">Todas las personas</option>
            {personas.map(([id, nombre]) => <option key={id} value={id}>{id === usuario.id ? `${nombre} (tú)` : nombre}</option>)}
          </Selector>
        )}
        <label className="barra-fecha">Desde<input className="campo" type="date" value={filtros.desde} max={filtros.hasta || undefined} onChange={cambiar('desde')} /></label>
        <label className="barra-fecha">Hasta<input className="campo" type="date" value={filtros.hasta} min={filtros.desde || undefined} onChange={cambiar('hasta')} /></label>
      </BarraFiltros>

      <section className="card columna llena historial-tarjeta" aria-busy={isLoading || undefined}>
        <p className="sub" style={{ margin: '0 0 10px' }}>{isLoading ? <Esqueleto forma="linea" /> : <span className={`cifra-mov ${cambioCuenta}`}>{peticiones.length === 1 ? '1 petición' : `${peticiones.length} peticiones`}</span>}</p>
        {error ? <p className="error">{error.message}</p> : isLoading ? <Esqueleto forma="lista" filas={6} etiqueta="Cargando peticiones" /> : filas.length ? (
          <ul className="historial-agente desplaza escalonada">
            {filas.map(({ item: p, clave, ...presencia }) => <Peticion key={clave} peticion={p} fila conUsuario={p.usuario !== usuario.id} clase={clasePresencia(presencia)} />)}
          </ul>
        ) : !isLoading && <EstadoContenido compacto icono={History} className="aparece" titulo={hayFiltros ? 'Ninguna petición coincide con los filtros.' : 'Aún no hay peticiones.'} />}
      </section>
    </>
  )
}
