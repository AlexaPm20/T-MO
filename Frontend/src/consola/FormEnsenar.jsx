// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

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
import Selector from '../componentes/Selector'
import { Interruptor } from '../componentes/BarraFiltros'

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

// Enseñar a Tmo-T AI qué responder a una pregunta del registro: rama → función → opciones (todas opcionales)
export default function FormEnsenar({ pregunta, onCerrar }) {
  const cliente = useQueryClient()
  const { data: ramas = [], isLoading, error } = useQuery({
    queryKey: ['consola', 'ensenar', 'opciones'], queryFn: () => api(CONSOLA_ENSENAR_OPCIONES), staleTime: 5 * 60 * 1000,
  })
  // Sin elegir todavía: la rama y la función con las que respondió el agente, si están en el catálogo
  const [rama, setRama] = useState(null)
  const [nombreTool, setNombreTool] = useState(null)
  const [valores, setValores] = useState({})
  const [falla, setFalla] = useState('')

  const deRegistro = ramas.find((r) => r.tools.some((t) => t.nombre === pregunta.tool))
  const ramaActual = ramas.find((r) => r.rama === rama) ?? deRegistro ?? ramas[0]
  const tool = ramaActual?.tools.find((t) => t.nombre === (nombreTool ?? pregunta.tool)) ?? null
  const cruceTool = useCruce(tool?.nombre ?? '') // las opciones de otra función entran con un desvanecido

  const elegirRama = (r) => { setRama(r); setNombreTool(''); setValores({}); setFalla('') }
  const elegirTool = (t) => { setRama(ramaActual.rama); setNombreTool(t); setValores({}); setFalla('') }
  const cambiar = (nombre) => (e) => { setValores((v) => ({ ...v, [nombre]: e.target.value })); setFalla('') }

  const ensenar = useMutation({
    mutationFn: () => api(CONSOLA_ENSENAR(pregunta.id), { metodo: 'POST', datos: { tool: tool.nombre, argumentos: argumentosDe(tool, valores) } }),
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
          {pregunta.tool && <small className="sub">Respondió con {pregunta.tool}</small>}
        </div>

        {error ? <p className="error">{error.message}</p> : isLoading ? <Esqueleto forma="lista" filas={4} etiqueta="Cargando funciones" /> : (
          <>
            <p className="lbl ensenar-paso">1. Rama</p>
            <Interruptor className="interruptor-blanco chico" etiqueta="Rama" valor={ramaActual?.rama} onCambio={elegirRama}
              opciones={ramas.map((r) => ({ valor: r.rama, etiqueta: r.rama }))} />

            <p className="lbl ensenar-paso">2. Función</p>
            <ul className="ensenar-tools" role="radiogroup" aria-label="Función">
              {ramaActual?.tools.map((t) => (
                <li key={t.nombre}>
                  <button type="button" role="radio" aria-checked={tool?.nombre === t.nombre} className="ensenar-tool" onClick={() => elegirTool(t.nombre)}>
                    <code>{t.nombre}</code>
                    <span className="sub">{t.descripcion}</span>
                    {t.modifica && <span className="tag warn">Acción: solo aprende la intención y siempre pide confirmación</span>}
                  </button>
                </li>
              ))}
            </ul>

            {tool && (
              <>
                <p className={`lbl ensenar-paso ${cruceTool}`}>3. Opciones <small className="sub">(todas opcionales; el proyecto es siempre el activo)</small></p>
                {tool.argumentos.length ? (
                  <div className={`frm ensenar-argumentos ${cruceTool}`}>
                    {tool.argumentos.map((a) => (
                      <label key={a.nombre}>
                        <code>{a.nombre}</code>
                        {a.opciones || a.tipo === 'booleano' ? (
                          <Selector value={valores[a.nombre] ?? ''} aria-label={a.nombre} onChange={cambiar(a.nombre)}>
                            <option value="">Sin indicar</option>
                            {a.opciones
                              ? a.opciones.map((o) => <option key={o} value={o}>{o}</option>)
                              : [<option key="true" value="true">Sí</option>, <option key="false" value="false">No</option>]}
                          </Selector>
                        ) : (
                          <input type={a.tipo === 'numero' ? 'number' : 'text'} inputMode={a.tipo === 'numero' ? 'numeric' : undefined}
                            min={a.tipo === 'numero' ? 1 : undefined} maxLength={200} value={valores[a.nombre] ?? ''}
                            placeholder={AYUDA_TIPO[a.tipo] ?? 'Texto'} onChange={cambiar(a.nombre)} />
                        )}
                        {a.descripcion && <small className="sub">{a.descripcion}</small>}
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
