// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CornerDownRight, ListChecks, ShieldAlert, Trash2 } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../conexion/cliente'

// Variables de la API (rutas del backend)
import { CONSOLA_APRENDIDO, CONSOLA_APRENDIZAJE, CONSOLA_APRENDIZAJE_BORRAR, CONSOLA_APRENDIZAJE_CONFLICTOS,
         CONSOLA_APRENDIZAJE_DESACTIVAR, CONSOLA_APRENDIZAJE_REVISION } from '../modulos/api'

// Componentes
import { aviso } from '../componentes/aviso'
import { confirmar } from '../componentes/confirmar'
import BarraFiltros, { Alternar, Busqueda } from '../componentes/BarraFiltros'
import Encabezado from '../componentes/Encabezado'
import Selector from '../componentes/Selector'
import TabsRegistro from './TabsRegistro'

// Utilidades
import { fechaCorta } from '../utilidades/formato'
import Esqueleto from '../componentes/Esqueleto'
import EstadoContenido from '../componentes/EstadoContenido'
import { clasePresencia, useListaPresente } from '../modulos/presenciaLista'

const ORIGENES = {
  like: { etiqueta: 'Buena respuesta', clase: 'ok' },
  aclaracion: { etiqueta: 'Aclaración', clase: 'warn' },
  consola: { etiqueta: 'Consola', clase: 'ok' },
  variante: { etiqueta: 'Variante', clase: '' },
}
const TIPOS = { consulta: 'Consulta', intencion: 'Intención' }
const VACIOS = { q: '', origen: '', por_revisar: '' }

// La frase madre puede llegar como id, texto u objeto; se busca en la lista cuando es un id
const fraseMadre = (madre, lista) => {
  if (madre == null) return null
  if (typeof madre === 'object') return madre.frase ?? null
  if (typeof madre === 'number') return lista.find((a) => a.id === madre)?.frase ?? `#${madre}`
  return String(madre)
}
const cuantas = (variantes) => (Array.isArray(variantes) ? variantes.length : Number(variantes) || 0)

// Títulos de lo que encuentra la revisión (agente/revision.py)
const REVISION = {
  fecha_fija: 'Guardó una fecha fija',
  duplicado: 'Posible error de transcripción',
  banco_caduca: 'Banco: datos que cambian',
  banco_signos: 'Banco: signos sueltos',
}
// Los de aprendizaje se pueden seleccionar para borrarlos; los del banco se corrigen en Banco de respuestas
const DE_APRENDIZAJE = new Set(['fecha_fija', 'duplicado'])

// Aprendizaje: frases que Tmo-T AI aprendió de las calificaciones (likes, aclaraciones y sus variantes)
export default function AprendizajeConsola() {
  const cliente = useQueryClient()
  const [filtros, setFiltros] = useState(VACIOS)
  const { data, isLoading, error } = useQuery({
    queryKey: ['consola', 'aprendizaje', filtros], queryFn: () => api(CONSOLA_APRENDIZAJE(filtros)), placeholderData: (previo) => previo,
  })
  const lista = Array.isArray(data) ? data : data?.results ?? []
  const filas = useListaPresente(lista)
  const cambiar = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }))
  const hayFiltros = Object.values(filtros).some(Boolean)
  const [elegidas, setElegidas] = useState(() => new Set())
  const [verRevision, setVerRevision] = useState(false)
  const { data: hallazgos = [] } = useQuery({
    queryKey: ['consola', 'aprendizaje', 'revision'], queryFn: () => api(CONSOLA_APRENDIZAJE_REVISION),
  })
  const [verConflictos, setVerConflictos] = useState(false)
  const { data: choques = [] } = useQuery({
    queryKey: ['consola', 'aprendizaje', 'conflictos'], queryFn: () => api(CONSOLA_APRENDIZAJE_CONFLICTOS),
  })
  const desactivarChoques = useMutation({
    mutationFn: (ids) => api(CONSOLA_APRENDIZAJE_DESACTIVAR, { metodo: 'POST', datos: { ids } }),
    onSuccess: (r) => {
      cliente.invalidateQueries({ queryKey: ['consola'] })
      setVerConflictos(false)
      aviso(`Se apagaron ${r?.aprendidas ?? 0} frases conflictivas`)
    },
    onError: (e) => aviso(e.message),
  })
  const pedirDesactivarChoques = async () => {
    const ids = choques.filter((c) => c.tipo === 'aprendida').map((c) => c.id)
    if (!ids.length) return aviso('Solo hay respuestas del banco: corrígelas en Banco de respuestas.')
    if (await confirmar({ titulo: 'Desactivar frases conflictivas',
      mensaje: `¿Apagar ${ids.length} ${ids.length === 1 ? 'frase aprendida' : 'frases aprendidas'} que el sistema ya cubre? No se borran.`,
      aceptar: 'Desactivar', peligro: true })) desactivarChoques.mutate(ids)
  }
  const alternar = (id) => setElegidas((previas) => {
    const nuevas = new Set(previas)
    if (nuevas.has(id)) nuevas.delete(id)
    else nuevas.add(id)
    return nuevas
  })
  const borrarVarias = useMutation({
    mutationFn: (ids) => api(CONSOLA_APRENDIZAJE_BORRAR, { metodo: 'POST', datos: { ids } }),
    onSuccess: (r) => {
      cliente.invalidateQueries({ queryKey: ['consola'] })
      setElegidas(new Set())
      aviso(r?.borradas === 1 ? 'Se borró 1 frase' : `Se borraron ${r?.borradas ?? 0} frases`)
    },
    onError: (e) => aviso(e.message),
  })
  const pedirBorrarVarias = async () => {
    const n = elegidas.size
    if (await confirmar({ titulo: 'Eliminar frases seleccionadas',
      mensaje: `¿Eliminar ${n === 1 ? 'la frase seleccionada' : `las ${n} frases seleccionadas`}? También se borran sus variantes.`,
      aceptar: 'Eliminar', peligro: true })) borrarVarias.mutate([...elegidas])
  }

  const activar = useMutation({
    mutationFn: ({ id, activa }) => api(CONSOLA_APRENDIDO(id), { metodo: 'PATCH', datos: { activa } }),
    onSuccess: (_, { activa, aprobar }) => {
      cliente.invalidateQueries({ queryKey: ['consola'] })
      if (activa && aprobar) aviso('Variante aprobada: Tmo-T AI ya la usa')
    },
    onError: (e) => aviso(e.message),
  })
  const borrar = useMutation({
    mutationFn: (a) => api(CONSOLA_APRENDIDO(a.id), { metodo: 'DELETE' }),
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['consola'] }); aviso('Frase eliminada') },
    onError: (e) => aviso(e.message),
  })
  const pedirBorrar = async (a) => {
    const n = cuantas(a.variantes)
    const extra = n ? ` También se borrarán ${n === 1 ? 'su variante' : `sus ${n} variantes`}.` : ''
    if (await confirmar({ titulo: 'Eliminar frase aprendida', mensaje: `¿Eliminar «${a.frase}»? Tmo-T AI dejará de usarla.${extra}`,
      aceptar: 'Eliminar', peligro: true })) borrar.mutate(a)
  }

  return (
    <>
      <Encabezado titulo="Aprendizaje" sub="Frases que Tmo-T AI aprendió de las respuestas bien calificadas y de las aclaraciones" />
      <TabsRegistro />

      <BarraFiltros etiqueta="Filtros del aprendizaje" derecha={<>
        {hayFiltros && <button className="btn ghost chico escala-entrada" onClick={() => setFiltros(VACIOS)}>Limpiar filtros</button>}
        {elegidas.size > 0 && (
          <button className="btn chico peligro escala-entrada" disabled={borrarVarias.isPending} aria-busy={borrarVarias.isPending}
            onClick={pedirBorrarVarias}><Trash2 size={16} /> Borrar {elegidas.size}</button>
        )}
      </>}>
        <Busqueda valor={filtros.q} onCambio={(q) => setFiltros((f) => ({ ...f, q }))} placeholder="Buscar frase o herramienta…" />
        <Selector className="chico" value={filtros.origen} aria-label="Origen" onChange={cambiar('origen')}>
          <option value="">Todos los orígenes</option>
          {Object.entries(ORIGENES).map(([clave, o]) => <option key={clave} value={clave}>{o.etiqueta}</option>)}
        </Selector>
        <Alternar activo={!!filtros.por_revisar} icono={ListChecks} etiqueta="Por revisar"
          titulo="Variantes que propuso la IA y nadie ha aprobado"
          onCambio={(activo) => setFiltros((f) => ({ ...f, por_revisar: activo ? '1' : '' }))} />
        {hallazgos.length > 0 && (
          <Alternar activo={verRevision} icono={ShieldAlert} etiqueta={`Sospechosas ${hallazgos.length}`}
            titulo="Lo que parece mal aprendido: fechas fijas, errores de transcripción y respuestas fijas con datos que cambian"
            onCambio={setVerRevision} />
        )}
        {choques.length > 0 && (
          <Alternar activo={verConflictos} icono={ShieldAlert} etiqueta={`Conflictos ${choques.length}`}
            titulo="Frases activas que el sistema ya cubre: lo aprendido nunca gana a una guía, un atajo o una consulta"
            onCambio={setVerConflictos} />
        )}
      </BarraFiltros>

      {verRevision && hallazgos.length > 0 && (
        <section className="card aprendizaje-revision">
          <p className="sub">Revisa estas frases: selecciona las de aprendizaje que estén mal y bórralas con «Borrar». Las del banco se corrigen en Banco de respuestas.</p>
          <ul className="consola-lista">
            {hallazgos.map((h) => (
              <li key={`${h.tipo}-${h.id}`}>
                {DE_APRENDIZAJE.has(h.tipo) && (
                  <input type="checkbox" aria-label={`Seleccionar ${h.texto}`} checked={elegidas.has(h.id)} onChange={() => alternar(h.id)} />
                )}
                <div className="flex1">
                  <b>{h.texto}</b>
                  <small className="sub" style={{ display: 'block', marginTop: 4 }}>{h.detalle}</small>
                </div>
                <span className="tag warn">{REVISION[h.tipo] ?? h.tipo}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {verConflictos && choques.length > 0 && (
        <section className="card aprendizaje-revision">
          <p className="sub">Estas frases ya las cubre el sistema; lo aprendido nunca gana. Puedes apagar las aprendidas sin borrarlas.</p>
          {choques.some((c) => c.tipo === 'aprendida') && (
            <button className="btn chico peligro" disabled={desactivarChoques.isPending} aria-busy={desactivarChoques.isPending}
              onClick={pedirDesactivarChoques}>Desactivar conflictos aprendidos</button>
          )}
          <ul className="consola-lista">
            {choques.map((c) => (
              <li key={`${c.tipo}-${c.id}`}>
                <div className="flex1">
                  <b>{c.frase}</b>
                  <small className="sub" style={{ display: 'block', marginTop: 4 }}>{c.motivo}</small>
                </div>
                <span className={`tag ${c.estado === 'conflicto' ? 'bad' : 'warn'}`}>{c.estado === 'conflicto' ? 'Conflicto' : 'Redundante'}</span>
                <span className="tag">{c.tipo === 'banco' ? 'Banco' : 'Aprendida'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card columna llena sis-tabla-mosaico">
        <p className="sub consola-cuenta">
          {isLoading ? <Esqueleto forma="linea" /> : lista.length === 1 ? '1 frase' : `${lista.length} frases`}
        </p>

        {error ? <EstadoContenido error compacto titulo="No se pudo cargar el aprendizaje"
          descripcion="Revisa tu conexión y vuelve a intentarlo." /> : isLoading ? <Esqueleto forma="lista" filas={6} etiqueta="Cargando frases" /> : filas.length ? (
          <ul className="consola-lista aprendizaje desplaza escalonada">
            {filas.map(({ item: a, clave, ...presencia }) => {
              const origen = ORIGENES[a.origen]
              const madre = a.origen === 'variante' ? fraseMadre(a.madre, lista) : null
              const n = cuantas(a.variantes)
              return (
                <li key={clave} className={`${a.activa ? '' : 'apagada'}${clasePresencia(presencia)}`.trim() || undefined}>
                  <input type="checkbox" className="aprendizaje-elegir" aria-label={`Seleccionar ${a.frase}`}
                    checked={elegidas.has(a.id)} onChange={() => alternar(a.id)} />
                  <div className="flex1">
                    <b className="aprendizaje-frase">{a.frase}</b>
                    {madre && (
                      <small className="sub" style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                        <CornerDownRight size={13} aria-hidden="true" /> Variante de «{madre}»
                      </small>
                    )}
                    <div className="aprendizaje-meta">
                      <span className={`tag ${origen?.clase ?? ''}`}>{origen?.etiqueta ?? a.origen}</span>
                      {a.por_revisar && <span className="tag warn" title="La propuso la IA; actívala para aprobarla">Por revisar</span>}
                      <span className="tag">{TIPOS[a.tipo] ?? a.tipo}</span>
                      {a.tool && <code title="Herramienta">{a.tool}</code>}
                      <small className="sub">
                        {a.usos} {a.usos === 1 ? 'uso' : 'usos'}
                        {n > 0 && `, ${n === 1 ? '1 variante' : `${n} variantes`}`}
                        {`, ${a.creada_por_nombre ?? 'Sin autor'}, ${fechaCorta(a.fecha_registro)}`}
                      </small>
                    </div>
                  </div>
                  <label className="interruptor" title={a.por_revisar ? 'Activar para aprobar la variante' : a.activa ? 'Activa' : 'Apagada'}>
                    <input type="checkbox" checked={a.activa} disabled={activar.isPending}
                      onChange={(e) => activar.mutate({ id: a.id, activa: e.target.checked, aprobar: a.por_revisar })} />
                    <span>{a.por_revisar ? 'Aprobar' : a.activa ? 'Activa' : 'Apagada'}</span>
                  </label>
                  <span className="acciones-fila">
                    <button className="btn ghost chico" aria-label={`Eliminar ${a.frase}`} title="Eliminar" disabled={borrar.isPending} aria-busy={borrar.isPending}
                      onClick={() => pedirBorrar(a)}><Trash2 size={16} /></button>
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <EstadoContenido compacto
            titulo={filtros.por_revisar && !filtros.q && !filtros.origen ? 'No hay variantes por revisar.'
              : hayFiltros ? 'Ninguna frase coincide con los filtros.' : 'Tmo-T AI aún no aprende frases.'}
            descripcion={filtros.por_revisar && !filtros.q && !filtros.origen
              ? 'Cuando la IA proponga variantes, aparecerán aquí para aprobarlas.'
              : hayFiltros ? 'Prueba con otros filtros.' : 'Califica sus respuestas en el chat o en el registro de preguntas.'} />
        )}
      </section>
    </>
  )
}
