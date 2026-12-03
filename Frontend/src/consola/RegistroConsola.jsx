// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpenText, ChevronDown, CircleAlert, GraduationCap, MessageSquarePlus, Undo2, X } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_GUIA_OPCIONES, CONSOLA_REGISTRO, CONSOLA_REGISTRO_NO_ENTENDIDA } from '../modulos/api'

// Componentes
import { aviso } from '../componentes/aviso'
import BarraFiltros, { Alternar, Busqueda } from '../componentes/BarraFiltros'
import Encabezado from '../componentes/Encabezado'
import Selector from '../componentes/Selector'
import { VIAS } from '../modulos/agente/vias'
import Calificar from '../modulos/agente/Calificar'
import FormEnsenar from './FormEnsenar'
import FormRespuesta from './FormRespuesta'
import { FormAlias } from './GuiaConsola'

// Utilidades
import { fechaHora } from '../utilidades/formato'
import Esqueleto from '../componentes/Esqueleto'
import EstadoContenido from '../componentes/EstadoContenido'
import { clasePresencia, useListaPresente } from '../modulos/presenciaLista'

const VACIOS = { via: '', canal: '', usuario: '', q: '', desde: '', hasta: '', no_entendida: '' }
// Filas donde conviene enseñarle: no la entendió, no había IA o la calificaron mal
const POR_ENSENAR = new Set(['fuera', 'sin_ia'])
const porEnsenar = (p) => POR_ENSENAR.has(p.via) || p.calificacion === 'dislike'

// Registro de preguntas: cada mensaje del chat con su respuesta y cómo se resolvió. «Enseñar» le dice al agente qué
// función responde la pregunta; «Respuesta fija» crea la respuesta en el banco
export default function RegistroConsola() {
  const [params] = useSearchParams()
  const [filtros, setFiltros] = useState(() => ({ ...VACIOS, via: params.get('via') ?? '' }))
  const [ensenando, setEnsenando] = useState(null)
  const [fijando, setFijando] = useState(null)
  const [guiando, setGuiando] = useState(null)
  const cliente = useQueryClient()
  const { data, isLoading, error } = useQuery({
    queryKey: ['consola', 'registro', filtros], queryFn: () => api(CONSOLA_REGISTRO(filtros)), placeholderData: (previo) => previo,
  })
  const { data: opcionesGuia = [] } = useQuery({
    queryKey: ['consola', 'guias', 'opciones'], queryFn: () => api(CONSOLA_GUIA_OPCIONES), staleTime: Infinity,
  })
  const marcarNoEntendida = useMutation({
    mutationFn: ({ id, no_entendida }) => api(CONSOLA_REGISTRO_NO_ENTENDIDA(id), {
      metodo: 'PATCH', datos: { no_entendida },
    }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['consola', 'registro'] }),
    onError: (e) => aviso(e.message),
  })
  const preguntas = data?.preguntas ?? []
  const filas = useListaPresente(preguntas) // al filtrar, lo que deja de coincidir sale y lo nuevo entra
  const cambiar = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }))
  const hayFiltros = Object.values(filtros).some(Boolean)
  const cerrarMenu = (e) => {
    const menu = e.currentTarget.closest('details')
    if (menu) menu.open = false
  }

  return (
    <>
      <Encabezado titulo="Registro de preguntas" sub="Lo que le preguntan a Tmo-T AI y cómo lo resolvió; califica sus respuestas y enséñale lo que no entendió" />

      <BarraFiltros className="barra-filtros-densa" etiqueta="Filtros del registro" derecha={<>
        <Busqueda valor={filtros.q} onCambio={(q) => setFiltros((f) => ({ ...f, q }))} placeholder="Buscar…" />
        {hayFiltros && <button className="btn ghost chico" onClick={() => setFiltros(VACIOS)}><X size={16} aria-hidden="true" /> Limpiar filtros</button>}
      </>}>
        <Selector className="chico" value={filtros.via} aria-label="Cómo se resolvió" onChange={cambiar('via')}>
          <option value="">Vías</option>
          {Object.entries(VIAS).map(([clave, v]) => <option key={clave} value={clave} data-color={v.color}>{v.etiqueta}</option>)}
        </Selector>
        <Selector className="chico" value={filtros.usuario} aria-label="Persona" onChange={cambiar('usuario')}>
          <option value="">Personas</option>
          {(data?.usuarios ?? []).map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
        </Selector>
        <Selector className="chico" value={filtros.canal} aria-label="Canal" onChange={cambiar('canal')}>
          <option value="">Canales</option>
          <option value="web">Chat web</option>
          <option value="consola">Consola</option>
          <option value="voz">Voz del Stick</option>
        </Selector>
        <Alternar activo={filtros.no_entendida === '1'} icono={CircleAlert} etiqueta="Solo no entendidas"
          titulo="Ver solo las preguntas marcadas como no entendidas"
          onCambio={(activo) => setFiltros((f) => ({ ...f, no_entendida: activo ? '1' : '' }))} />
        <span className="rango-fechas">
          <label className="barra-fecha">Desde<input className="campo" type="date" value={filtros.desde} max={filtros.hasta || undefined} onChange={cambiar('desde')} /></label>
          <label className="barra-fecha">Hasta<input className="campo" type="date" value={filtros.hasta} min={filtros.desde || undefined} onChange={cambiar('hasta')} /></label>
        </span>
      </BarraFiltros>

      <section className="card columna llena historial-tarjeta" aria-busy={isLoading || undefined}>
        <p className="sub consola-cuenta">
          {isLoading ? <Esqueleto forma="linea" /> : `${preguntas.length === 1 ? '1 pregunta' : `${preguntas.length} preguntas`}${preguntas.length >= (data?.limite ?? Infinity) ? ` (las ${data.limite} más recientes)` : ''}`}
        </p>
        {error ? <EstadoContenido error compacto titulo="No se pudo cargar el registro de preguntas"
          descripcion="Revisa tu conexión y vuelve a intentarlo." /> : isLoading ? <Esqueleto forma="consola-registro" etiqueta="Cargando preguntas" /> : filas.length ? (
          <ul className="historial-agente desplaza escalonada">
            {filas.map(({ item: p, clave, ...presencia }) => (
              <li key={clave} className={`peticion-fila registro-fila${clasePresencia(presencia)}`}>
                <div className="flex1">
                  <p className="comando">{p.mensaje}</p>
                  <p className="sub registro-respuesta">{p.respuesta}</p>
                </div>
                <div className="registro-meta">
                  <span className="tag" style={{ '--color': VIAS[p.via]?.color }}><i className="punto-via" />{VIAS[p.via]?.etiqueta ?? p.via_etiqueta}</span>
                  {p.no_entendida && <span className="tag bad">No entendida</span>}
                  {p.tool && <small className="sub">{p.tool}</small>}
                  <small className="sub">{p.usuario_nombre}, {fechaHora(p.fecha_registro)}</small>
                  <small className="sub">{(p.milisegundos / 1000).toFixed(1)} s{p.tokens_salida ? `, ${p.tokens_entrada + p.tokens_salida} tokens` : ''}{p.canal === 'consola' ? ', consola' : ''}{p.canal === 'voz' ? `, voz ${((p.ms_transcripcion ?? 0) / 1000).toFixed(1)} s audio + ${((p.ms_habla ?? 0) / 1000).toFixed(1)} s` : ''}</small>
                  <Calificar key={`${p.id}-${p.calificacion ?? ''}`} pregunta={p.id} valor={p.calificacion ?? null} />
                </div>
                <div className="registro-acciones">
                  <details className="menu-ensenar">
                    <summary className={`btn chico${porEnsenar(p) ? '' : ' ghost'}`}
                      title="Elegir cómo enseñarle a Tmo-T AI a responder esta pregunta">
                      <GraduationCap size={15} /> Enseñar <ChevronDown size={14} aria-hidden="true" />
                    </summary>
                    <div className="menu-ensenar-lista">
                      <button type="button" onClick={(e) => { cerrarMenu(e); setEnsenando(p) }}>
                        <GraduationCap size={15} /> Enseñar función
                      </button>
                      {p.guia_posible && (
                        <button type="button" onClick={(e) => { cerrarMenu(e); setGuiando(p) }}>
                          <BookOpenText size={15} /> Enseñar guía
                        </button>
                      )}
                      {!p.en_banco && (
                        <button type="button" onClick={(e) => {
                          cerrarMenu(e)
                          setFijando({ pregunta: p.mensaje, respuesta: p.via === 'fuera' ? '' : p.respuesta })
                        }}>
                          <MessageSquarePlus size={15} /> Respuesta fija
                        </button>
                      )}
                    </div>
                  </details>
                  {p.en_banco && <span className="tag ok">En el banco</span>}
                  <button className={`btn ghost chico${p.no_entendida ? '' : ' peligro-suave'}`}
                    title={p.no_entendida ? 'Quitar la marca de no entendida' : 'Marcar como no entendida sin borrarla'}
                    disabled={marcarNoEntendida.isPending}
                    onClick={() => marcarNoEntendida.mutate({ id: p.id, no_entendida: !p.no_entendida })}>
                    {p.no_entendida ? <Undo2 size={15} /> : <CircleAlert size={15} />}
                    {p.no_entendida ? 'Sí entendida' : 'No entendida'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : !isLoading && <EstadoContenido compacto
          titulo={hayFiltros ? 'Ninguna pregunta coincide con los filtros.' : 'Aún no hay preguntas registradas.'}
          descripcion={hayFiltros ? 'Prueba con otros filtros.' : 'Aparecerán aquí cuando uses el chat o la voz.'} />}
      </section>
      {ensenando && <FormEnsenar pregunta={ensenando} onCerrar={() => setEnsenando(null)} />}
      {fijando && <FormRespuesta inicial={fijando} onCerrar={() => setFijando(null)} />}
      {guiando && <FormAlias alias={{ frase: guiando.mensaje }} opciones={opcionesGuia}
        onCerrar={() => setGuiando(null)} />}
    </>
  )
}
