// Librerías
import { SearchX } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_ENSENAR, CONSOLA_ENSENAR_OPCIONES } from '../modulos/api'

// Componentes
import TextoAviso from '../modulos/TextoAviso'
import { useCruce } from '../modulos/presenciaLista'
import { aviso } from '../componentes/aviso'
import Modal from '../componentes/Modal'
import Esqueleto from '../componentes/Esqueleto'
import EstadoContenido from '../componentes/EstadoContenido'
import Selector from '../componentes/Selector'
import { Busqueda } from '../componentes/BarraFiltros'

const AYUDA_TIPO = { numero: 'Número', booleano: 'Sí o no', lista: 'Separa los valores con comas', texto: 'Texto' }

// Convierte lo escrito en el formulario al tipo del argumento; los vacíos no se mandan
function argumentosDe(tool, valores) {
  const datos = {}
  for (const a of tool?.argumentos ?? []) {
    const v = String(valores[a.nombre] ?? '').trim()
    if (!v) continue
    if (a.tipo === 'booleano') datos[a.nombre] = v === 'true'
    else if (a.tipo === 'numero' && /^-?\d+$/.test(v)) datos[a.nombre] = Number(v)
    else datos[a.nombre] = v
  }
  return datos
}

const sinAcentos = (texto = '') => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// Enseñar a Tmo-T AI qué responder a una pregunta del registro: buscar función → opciones
export default function FormEnsenar({ pregunta, onCerrar }) {
  const cliente = useQueryClient()
  const { data: ramas = [], isLoading, error } = useQuery({
    queryKey: ['consola', 'ensenar', 'opciones'], queryFn: () => api(CONSOLA_ENSENAR_OPCIONES), staleTime: 5 * 60 * 1000,
  })
  const [nombreTool, setNombreTool] = useState(null)
  const [q, setQ] = useState('')
  const [valores, setValores] = useState({})
  const [falla, setFalla] = useState('')
  const yaDesplazado = useRef(false)

  const todas = ramas.flatMap((r) => r.tools)
  const coincide = (t) => !q || [t.etiqueta, t.descripcion, t.nombre].some((x) => sinAcentos(x).includes(sinAcentos(q)))
  const grupos = ramas.map((r) => ({ ...r, tools: r.tools.filter(coincide) })).filter((r) => r.tools.length)
  const tool = todas.find((t) => t.nombre === (nombreTool ?? pregunta.tool)) ?? null
  const cruceTool = useCruce(tool?.nombre ?? '') // las opciones de otra función entran con un desvanecido
  const etiquetaOriginal = todas.find((t) => t.nombre === pregunta.tool)?.etiqueta ?? pregunta.tool

  const alElegidaInicial = (nodo) => {
    if (!nodo || yaDesplazado.current) return
    yaDesplazado.current = true
    nodo.scrollIntoView({ block: 'nearest' })
  }
  const elegirTool = (t) => { setNombreTool(t); setValores({}); setFalla('') }
  const cambiar = (nombre) => (e) => { setValores((v) => ({ ...v, [nombre]: e.target.value })); setFalla('') }

  const ensenar = useMutation({
    mutationFn: () => api(CONSOLA_ENSENAR(pregunta.id), {
      metodo: 'POST', datos: { tool: tool.nombre, argumentos: argumentosDe(tool, valores) },
    }),
    onSuccess: (r) => {
      cliente.invalidateQueries({ queryKey: ['consola'] })
      aviso(r?.mensaje ?? 'Tmo-T AI aprendió la pregunta')
      onCerrar()
    },
    onError: (e) => setFalla(e.message),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!tool) return setFalla('Elige la función que responde esta pregunta.')
    ensenar.mutate()
  }

  return (
    <Modal titulo="Enseñar a Tmo-T AI" ancho={760} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate className="ensenar">
        <div className="ensenar-frase">
          <small className="sub">Cuando pregunten</small>
          <p className="comando">«{pregunta.mensaje}»</p>
          {pregunta.tool && <small className="sub">Respondió con: {etiquetaOriginal}</small>}
        </div>

        {error ? <p className="error">{error.message}</p> : isLoading ? (
          <Esqueleto forma="lista" filas={4} etiqueta="Cargando funciones" />
        ) : (
          <>
            <p className="lbl ensenar-paso">1. ¿Qué debe hacer? <small className="sub">({todas.length} funciones)</small></p>
            <Busqueda valor={q} onCambio={setQ} placeholder="Buscar función…" etiqueta="Buscar función" />
            <div className="ensenar-lista" role="radiogroup" aria-label="Función">
              {grupos.map((g) => (
                <div key={g.rama}>
                  <p className="ensenar-rama">{g.rama}</p>
                  {g.tools.map((t) => (
                    <button key={t.nombre} type="button" role="radio" aria-checked={tool?.nombre === t.nombre}
                      className="ensenar-tool" onClick={() => elegirTool(t.nombre)}
                      ref={t.nombre === pregunta.tool ? alElegidaInicial : undefined}>
                      <b>{t.etiqueta}</b>
                      <span className="sub">{t.descripcion}</span>
                      <code className="ensenar-tecnico">{t.nombre}</code>
                      {t.modifica && <span className="tag warn">Acción · pide confirmación</span>}
                    </button>
                  ))}
                </div>
              ))}
              {!grupos.length && <EstadoContenido compacto icono={SearchX} titulo={`Ninguna función coincide con «${q}».`} />}
            </div>

            {tool && (
              <>
                <p className={`lbl ensenar-paso ${cruceTool}`}>
                  2. Opciones <small className="sub">(todas opcionales; el proyecto es siempre el activo)</small>
                </p>
                {tool.argumentos.length ? (
                  <div className={`frm ensenar-argumentos ${cruceTool}`}>
                    {tool.argumentos.map((a) => (
                      <label key={a.nombre}>
                        <span>{a.descripcion || a.nombre}</span>
                        <code className="ensenar-tecnico">{a.nombre}</code>
                        {a.opciones || a.tipo === 'booleano' ? (
                          <Selector value={valores[a.nombre] ?? ''} aria-label={a.nombre} onChange={cambiar(a.nombre)}>
                            <option value="">Sin indicar</option>
                            {a.opciones
                              ? a.opciones.map((o) => <option key={o} value={o}>{o}</option>)
                              : [<option key="true" value="true">Sí</option>,
                                 <option key="false" value="false">No</option>]}
                          </Selector>
                        ) : (
                          <input type={a.tipo === 'numero' ? 'number' : 'text'}
                            inputMode={a.tipo === 'numero' ? 'numeric' : undefined}
                            min={a.tipo === 'numero' ? 1 : undefined} maxLength={200} value={valores[a.nombre] ?? ''}
                            placeholder={AYUDA_TIPO[a.tipo] ?? 'Texto'} onChange={cambiar(a.nombre)} />
                        )}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className={`nota ${cruceTool}`} style={{ margin: 0 }}>
                    {tool.modifica
                      ? 'Tmo-T AI llamará esta acción sin datos: preguntará lo que falte y pedirá confirmación antes de hacer algo.'
                      : 'Esta función no lleva opciones.'}
                  </p>
                )}
              </>
            )}
          </>
        )}

        <p className="error" role="alert"><TextoAviso texto={falla} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={!tool || ensenar.isPending}>{ensenar.isPending ? 'Enseñando…' : 'Enseñar'}</button>
        </div>
      </form>
    </Modal>
  )
}
