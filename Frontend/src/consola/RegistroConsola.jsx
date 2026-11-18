// Librerías
import { useQuery } from '@tanstack/react-query'
import { BookOpenCheck, CircleHelp, GraduationCap, MessagesSquare, Users } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_REGISTRO } from '../modulos/api'

// Componentes
import Encabezado from '../componentes/Encabezado'
import Indicador from '../layout/Indicador'
import Selector from '../componentes/Selector'
import { VIAS } from '../modulos/agente/vias'
import FormRespuesta from './FormRespuesta'

// Utilidades
import { fechaHora } from '../utilidades/formato'

const VACIOS = { via: '', canal: '', usuario: '', q: '', desde: '', hasta: '' }

// Registro de preguntas: cada mensaje del chat con su respuesta y cómo se resolvió; «Enseñar» crea la respuesta en el banco
export default function RegistroConsola() {
  const [params] = useSearchParams()
  const [filtros, setFiltros] = useState(() => ({ ...VACIOS, via: params.get('via') ?? '' }))
  const [ensenando, setEnsenando] = useState(null)
  const { data, isLoading, error } = useQuery({
    queryKey: ['consola', 'registro', filtros], queryFn: () => api(CONSOLA_REGISTRO(filtros)), placeholderData: (previo) => previo,
  })
  const preguntas = data?.preguntas ?? []
  const cambiar = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }))
  const hayFiltros = Object.values(filtros).some(Boolean)

  return (
    <>
      <Encabezado titulo="Registro de preguntas" sub="Lo que le preguntan a Tmo-T AI y cómo lo resolvió; enséñale lo que no entendió" />
      <div className="sis-bento kpis-compactas">
        <Indicador className="s-3" acento icono={MessagesSquare} titulo="Preguntas" valor={preguntas.length} />
        <Indicador className="s-3" icono={CircleHelp} titulo="No entendidas" valor={preguntas.filter((p) => p.via === 'fuera').length} />
        <Indicador className="s-3" icono={BookOpenCheck} titulo="En el banco" valor={preguntas.filter((p) => p.en_banco).length} />
        <Indicador className="s-3" icono={Users} titulo="Personas" valor={data?.usuarios?.length ?? 0} />
      </div>

      <section className="card sis-filtros">
        <div className="filtros-historial">
          <input className="campo" type="search" value={filtros.q} placeholder="Buscar en la pregunta o la respuesta…" aria-label="Buscar" onChange={cambiar('q')} />
          <Selector className="campo" value={filtros.via} aria-label="Cómo se resolvió" onChange={cambiar('via')}>
            <option value="">Todas las vías</option>
            {Object.entries(VIAS).map(([clave, v]) => <option key={clave} value={clave} data-color={v.color}>{v.etiqueta}</option>)}
          </Selector>
          <Selector className="campo" value={filtros.usuario} aria-label="Persona" onChange={cambiar('usuario')}>
            <option value="">Todas las personas</option>
            {(data?.usuarios ?? []).map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
          </Selector>
          <Selector className="campo" value={filtros.canal} aria-label="Canal" onChange={cambiar('canal')}>
            <option value="">Web y consola</option>
            <option value="web">Chat web</option>
            <option value="consola">Consola</option>
          </Selector>
          <label className="filtro-fecha">Desde<input className="campo" type="date" value={filtros.desde} max={filtros.hasta || undefined} onChange={cambiar('desde')} /></label>
          <label className="filtro-fecha">Hasta<input className="campo" type="date" value={filtros.hasta} min={filtros.desde || undefined} onChange={cambiar('hasta')} /></label>
          {hayFiltros && <button className="btn ghost chico" onClick={() => setFiltros(VACIOS)}>Limpiar filtros</button>}
        </div>
      </section>

      <section className="card columna llena historial-tarjeta">
        <p className="sub" style={{ margin: '0 0 10px' }}>
          {isLoading ? 'Cargando…' : `${preguntas.length === 1 ? '1 pregunta' : `${preguntas.length} preguntas`}${preguntas.length >= (data?.limite ?? Infinity) ? ` (las ${data.limite} más recientes)` : ''}`}
        </p>
        {error ? <p className="error">{error.message}</p> : preguntas.length ? (
          <ul className="historial-agente desplaza">
            {preguntas.map((p) => (
              <li key={p.id} className="peticion-fila registro-fila">
                <div className="flex1">
                  <p className="comando">{p.mensaje}</p>
                  <p className="sub registro-respuesta">{p.respuesta}</p>
                </div>
                <div className="registro-meta">
                  <span className="tag" style={{ '--color': VIAS[p.via]?.color }}><i className="punto-via" />{VIAS[p.via]?.etiqueta ?? p.via_etiqueta}</span>
                  {p.tool && <small className="sub">{p.tool}</small>}
                  <small className="sub">{p.usuario_nombre} · {fechaHora(p.fecha_registro)}</small>
                  <small className="sub">{(p.milisegundos / 1000).toFixed(1)} s{p.tokens_salida ? ` · ${p.tokens_entrada + p.tokens_salida} tokens` : ''}{p.canal === 'consola' ? ' · consola' : ''}</small>
                </div>
                {p.en_banco ? <span className="tag ok">En el banco</span> : (
                  <button className="btn ghost chico" title="Crear la respuesta correcta en el banco"
                    onClick={() => setEnsenando({ pregunta: p.mensaje, respuesta: p.via === 'fuera' ? '' : p.respuesta })}>
                    <GraduationCap size={15} /> Enseñar
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : !isLoading && <p className="vacio" style={{ padding: '32px 0' }}>{hayFiltros ? 'Ninguna pregunta coincide con los filtros.' : 'Aún no hay preguntas registradas.'}</p>}
      </section>
      {ensenando && <FormRespuesta inicial={ensenando} onCerrar={() => setEnsenando(null)} />}
    </>
  )
}
