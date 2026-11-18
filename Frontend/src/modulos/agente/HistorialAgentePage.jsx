// Librerías
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CircleCheck, MessagesSquare, ShieldAlert, TriangleAlert } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { PETICIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import Indicador from '../../layout/Indicador'
import { ESTADOS, Peticion, TIPOS, useEsLider } from './comun'
import Selector from '../../componentes/Selector'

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

  return (
    <>
      <Encabezado titulo="Historial del agente" sub={esLider ? 'Tus peticiones y las de las personas de tus proyectos' : 'Todas tus peticiones al agente'}>
        <Link className="btn ghost" to="/agente"><ArrowLeft size={16} /> Volver al agente</Link>
      </Encabezado>

      <div className="sis-bento kpis-compactas">
        <Indicador className="s-3" acento icono={MessagesSquare} titulo="Peticiones" valor={peticiones.length} />
        <Indicador className="s-3" icono={CircleCheck} titulo="Ejecutadas" valor={peticiones.filter((p) => ['ejecutada', 'aprobada'].includes(p.estado)).length} />
        <Indicador className="s-3" icono={ShieldAlert} titulo="Por aprobar" valor={peticiones.filter((p) => p.estado === 'pendiente').length} />
        <Indicador className="s-3" icono={TriangleAlert} titulo="Alto riesgo" valor={peticiones.filter((p) => p.riesgo === 'alto').length} />
      </div>

      {/* Los filtros quedan fijos y solo la lista se desplaza dentro de su mosaico */}
      <section className="card sis-filtros">
        <div className="filtros-historial">
          <input className="campo" type="search" value={filtros.q} placeholder="Buscar en el comando o la respuesta…"
            aria-label="Buscar" onChange={cambiar('q')} />
          <Selector className="campo" value={filtros.estado} aria-label="Estado" onChange={cambiar('estado')}>
            <option value="">Todos los estados</option>
            {Object.entries(ESTADOS).map(([k, [etiqueta]]) => <option key={k} value={k}>{etiqueta}</option>)}
          </Selector>
          <Selector className="campo" value={filtros.tipo} aria-label="Tipo" onChange={cambiar('tipo')}>
            <option value="">Todos los tipos</option>
            {Object.entries(TIPOS).map(([k, etiqueta]) => <option key={k} value={k}>{etiqueta}</option>)}
          </Selector>
          <Selector className="campo" value={filtros.riesgo} aria-label="Riesgo" onChange={cambiar('riesgo')}>
            <option value="">Cualquier riesgo</option>
            <option value="bajo">Riesgo bajo</option>
            <option value="alto">Alto riesgo</option>
          </Selector>
          {esLider && (
            <Selector className="campo" value={filtros.usuario} aria-label="Persona" onChange={cambiar('usuario')}>
              <option value="">Todas las personas</option>
              {personas.map(([id, nombre]) => <option key={id} value={id}>{id === usuario.id ? `${nombre} (tú)` : nombre}</option>)}
            </Selector>
          )}
          <label className="filtro-fecha">Desde<input className="campo" type="date" value={filtros.desde} max={filtros.hasta || undefined} onChange={cambiar('desde')} /></label>
          <label className="filtro-fecha">Hasta<input className="campo" type="date" value={filtros.hasta} min={filtros.desde || undefined} onChange={cambiar('hasta')} /></label>
          {hayFiltros && <button className="btn ghost chico" onClick={() => setFiltros(VACIOS)}>Limpiar filtros</button>}
        </div>
      </section>

      <section className="card columna llena historial-tarjeta">
        <p className="sub" style={{ margin: '0 0 10px' }}>{isLoading ? 'Cargando…' : peticiones.length === 1 ? '1 petición' : `${peticiones.length} peticiones`}</p>
        {error ? <p className="error">{error.message}</p> : peticiones.length ? (
          <ul className="historial-agente desplaza">
            {peticiones.map((p) => <Peticion key={p.id} peticion={p} fila conUsuario={p.usuario !== usuario.id} />)}
          </ul>
        ) : !isLoading && <p className="vacio" style={{ padding: '32px 0' }}>{hayFiltros ? 'Ninguna petición coincide con los filtros.' : 'Aún no hay peticiones.'}</p>}
      </section>
    </>
  )
}
