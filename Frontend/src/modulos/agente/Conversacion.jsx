// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUp, ArrowUpRight, Bot } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_CHAT, AGENTE_CONVERSACION, AGENTE_SUGERENCIAS, CONSOLA_CHAT } from '../api'

// Componentes
import Resaltado from '../../componentes/Resaltado'
import TextoAgente from './TextoAgente'
import Esqueleto from '../../componentes/Esqueleto'
import { useAparece } from '../../componentes/cargaSuave'
import { usePresencia } from '../../utilidades/presencia'
import { refrescarTrasAgente } from './comun'
import { filtrar, inicio, palabraClave } from './sugerencias'
import { VIAS } from './vias'
import { useProyectoActivo } from '../../layout/proyectoActivo'
import Microfono from './Microfono'
import Calificar from './Calificar'

// Área central: la conversación con Tmo-T AI. Al abrirla, el agente da el resumen de pendientes y avisos. El
// «contexto» que regresa cada respuesta (tool a medias, acción por confirmar) se manda con el siguiente mensaje.
export default function Conversacion({ nombre, ruta = AGENTE_CHAT, mostrarVia = false, usuarioId, idInicial = null, onGuardar }) {
  const cliente = useQueryClient()
  const proyecto = useProyectoActivo()?.proyecto
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [dictando, setDictando] = useState(false)
  const [nuevos, setMensajes] = useState([])
  const contexto = useRef({})
  // Pregunta con «Mala respuesta» cuya aclaración se pidió: solo el siguiente mensaje la lleva en «aclara»
  const aclara = useRef(null)
  const [aclarando, setAclarando] = useState(false)
  const conversacion = useRef(idInicial)
  // El chat de la consola también guarda su conversación, para probar lo mismo que vive la persona
  const persistente = (ruta === AGENTE_CHAT && usuarioId != null) || ruta === CONSOLA_CHAT
  const { data: guardada, isPending: cargandoChat, isError: falloChat, refetch: cargarChat } = useQuery({
    queryKey: ['agente-conversacion', usuarioId, idInicial], queryFn: () => api(AGENTE_CONVERSACION(idInicial)),
    enabled: Boolean(persistente && idInicial), staleTime: Infinity,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  })
  const historial = (guardada?.turnos ?? []).flatMap((turno) => [
    { de: 'yo', texto: turno.mensaje }, mensajeAgente(turno.resultado),
  ])
  const mensajes = [...historial.map((m, i) => !nuevos.length && i === historial.length - 1 ? m : sinBotones(m)), ...nuevos]
  const abriendo = Boolean(idInicial && cargandoChat)
  const entrada = useAparece(abriendo)
  const hilo = useRef(null)
  const caja = useRef(null)
  const [marcada, setMarcada] = useState(-1) // sugerencia resaltada con las flechas

  const { data: estado, isPending: consultandoEstado, isError: falloEstado, refetch: consultarEstado } = useQuery({ queryKey: ['agente-activo', ruta], queryFn: () => api(ruta), refetchInterval: 15000 })
  const activo = Boolean(estado?.activo && (!idInicial || guardada))
  // Todas las sugerencias del usuario (atajos y sus datos) en una sola petición; se filtran aquí en cada tecla
  const { data: banco } = useQuery({ queryKey: ['agente-sugerencias', proyecto?.id ?? null], queryFn: () => api(AGENTE_SUGERENCIAS(proyecto?.id)), enabled: activo, staleTime: 60000 })
  const todas = banco?.sugerencias ?? []
  const coinciden = activo && !dictando && !texto.includes('\n') ? filtrar(todas, texto) : []
  // Las sugerencias mientras se escribe se van con su última lista (no se vacían de golpe antes de salir)
  const autocompletar = usePresencia(coinciden.length > 0)
  const firmaCoinciden = coinciden.map((s) => s.id).join()
  const [ultimasCoinciden, setUltimasCoinciden] = useState({ firma: '', lista: [] })
  if (coinciden.length && firmaCoinciden !== ultimasCoinciden.firma) setUltimasCoinciden({ firma: firmaCoinciden, lista: coinciden })
  const listaSugerida = coinciden.length ? coinciden : ultimasCoinciden.lista

  const enviar = useMutation({
    // pedido: texto, o {mensaje, sugerencia} cuando se eligió una sugerencia (se atiende sin IA)
    mutationFn: (pedido) => {
      const visible = typeof pedido === 'string' ? pedido : pedido.mensaje
      const aclarada = visible ? aclara.current : null
      if (aclarada) aclara.current = null
      return api(ruta, {
        metodo: 'POST', datos: {
          ...(typeof pedido === 'string' ? { mensaje: pedido } : pedido),
          ...(persistente && pedido
            ? { conversacion: conversacion.current, proyecto_activo: proyecto?.id ?? null }
            : { contexto: contexto.current }),
          ...(aclarada ? { aclara: aclarada } : {}),
        },
      })
    },
    onMutate: (pedido) => {
      const visible = typeof pedido === 'string' ? pedido : pedido.mensaje
      if (visible) setAclarando(false)
      if (visible) setMensajes((m) => [...m.map(sinBotones), { de: 'yo', texto: visible }])
      if (visible) setTexto('')
      setMarcada(-1)
    },
    onSuccess: (r) => {
      if (r.codigo === 'agente_inactivo') { cliente.invalidateQueries({ queryKey: ['agente-activo'] }); return }
      contexto.current = r.contexto ?? {}
      setMensajes((m) => [...m, mensajeAgente(r)])
      if (r.conversacion) {
        conversacion.current = r.conversacion.id
        onGuardar?.(r.conversacion.id)
        cliente.invalidateQueries({ queryKey: ['agente-conversaciones', usuarioId] })
        // Conserva el hilo renderizado y fuerza una lectura nueva cuando se vuelva a abrir.
        cliente.invalidateQueries({ queryKey: ['agente-conversacion', usuarioId, r.conversacion.id], refetchType: 'none' })
      }
      if (r.tool === 'confirmar_accion' || r.tool === 'marcar_avisos_leidos') refrescarTrasAgente(cliente)
      if (r.tool === 'confirmar_accion') cliente.invalidateQueries({ queryKey: ['agente-sugerencias'] })
    },
    onError: (e) => setMensajes((m) => [...m, { de: 'error', texto: e.message }]),
  })

  // Resumen al abrir el chat (mensaje vacío), en cuanto el agente está activo
  const { mutate } = enviar
  const saludado = useRef(false)
  useEffect(() => {
    if (saludado.current || !activo || idInicial) return
    saludado.current = true
    mutate('')
  }, [mutate, activo, idInicial])
  // Ubica el último mensaje antes de pintar el hilo para que los mensajes anteriores no desfilen al abrirlo.
  useLayoutEffect(() => {
    const lista = hilo.current
    if (lista) lista.scrollTop = lista.scrollHeight
  }, [mensajes.length, enviar.isPending, guardada])

  useLayoutEffect(() => {
    const campo = caja.current
    const ajustar = () => {
      campo.style.height = 'auto'
      campo.style.height = `${campo.scrollHeight}px`
    }
    ajustar()
    let ancho = campo.clientWidth
    const observer = new ResizeObserver(() => {
      if (campo.clientWidth === ancho) return
      ajustar()
      ancho = campo.clientWidth
    })
    observer.observe(campo)
    return () => observer.disconnect()
  }, [texto])

  const pedir = (valor) => { const t = valor.trim(); if (t && activo && !dictando && !enviar.isPending) enviar.mutate(t) }
  // «enviar» se manda tal cual (sin IA); «completar» llena la caja para que el usuario termine la frase
  const elegir = (s) => {
    if (!activo || dictando || enviar.isPending) return
    if (s.modo === 'completar') { setTexto(s.texto); setMarcada(-1); caja.current?.focus(); return }
    enviar.mutate({ mensaje: s.texto, sugerencia: s.id })
  }
  // Una palabra clave dictada se atiende de inmediato y sin IA; lo demás queda en la caja para revisarlo antes de enviar
  const alDictar = (transcripcion) => {
    const ultimo = mensajes.at(-1)
    const enEspera = ultimo?.accion || ultimo?.opciones || contexto.current.pendiente || contexto.current.accion
    const clave = activo && !texto.trim() && !enEspera && !enviar.isPending ? palabraClave(todas, transcripcion) : null
    if (clave) {
      enviar.mutate({ mensaje: transcripcion, sugerencia: clave.id })
      return
    }
    setTexto((previo) => [previo.trim(), transcripcion].filter(Boolean).join(' ').slice(0, 500))
    setMarcada(-1)
    requestAnimationFrame(() => caja.current?.focus())
  }
  const teclas = (e) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') {
      if (e.shiftKey) return
      e.preventDefault()
      if (marcada >= 0 && coinciden[marcada]) elegir(coinciden[marcada])
      else pedir(texto)
      return
    }
    if (!coinciden.length || e.shiftKey) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const paso = e.key === 'ArrowDown' ? 1 : -1
      // Recorre -1 (la caja) → 0 … n-1 → -1
      setMarcada((i) => { const n = i + paso; return n >= coinciden.length ? -1 : n < -1 ? coinciden.length - 1 : n })
    } else if (e.key === 'Tab' && marcada >= 0 && coinciden[marcada]) {
      e.preventDefault(); setTexto(coinciden[marcada].texto); setMarcada(-1)
    } else if (e.key === 'Escape') setMarcada(-1)
  }
  // «Mala respuesta» con aclaración: el agente la pide y el siguiente mensaje se manda como aclaración
  const alCalificar = (pregunta) => (r, valor) => {
    if (valor !== 'dislike' || !r.aclarar) return
    aclara.current = pregunta
    setAclarando(true)
    setMensajes((m) => [...m.map(sinBotones), { de: 'agente', texto: r.aclarar }])
    requestAnimationFrame(() => caja.current?.focus())
  }
  const soloResumen = mensajes.length <= 1
  // Las sugerencias para seguir viven fuera de la burbuja, encima de la caja de escribir.
  const ultimoMensaje = mensajes.at(-1)
  const sugerenciasFinales = activo && !dictando && !texto
    ? (ultimoMensaje?.de === 'agente' && ultimoMensaje.sugerencias?.length
        ? ultimoMensaje.sugerencias
        : soloResumen ? inicio(todas) : [])
    : []

  return (
    <section className="agente-chat aparece">
      <div className="agente-bienvenida">
        <i className="kpi-ico"><Bot size={20} aria-hidden="true" /></i>
        <div>
          <h2>Hola, {nombre}</h2>
          <p className="sub">Soy Tmo-T AI. Pídeme lo que necesites; antes de cambiar algo te pido confirmación.</p>
        </div>
      </div>
      {/* Solo para lectores de pantalla: un renglón visible que luego desaparece movería todo el chat */}
      {consultandoEstado && <p className="oculto" role="status">Comprobando la conexión con el agente…</p>}
      {idInicial && falloChat && (
        <p className="sub" role="alert">No se pudo abrir la conversación. <button type="button" className="chip chico" onClick={() => cargarChat()}>Reintentar</button></p>
      )}
      {falloEstado && (
        <p className="sub" role="alert">No se pudo consultar el agente. <button type="button" className="chip chico" onClick={() => consultarEstado()}>Reintentar</button></p>
      )}
      {estado && !estado.activo && (
        <p className="agente-inactivo aparece" role="status">
          Tmo-T AI no está disponible en este momento.
        </p>
      )}
      <ol ref={hilo} className={`agente-hilo ${entrada}`} aria-live="polite" aria-busy={abriendo}>
        {/* Mientras se abre una conversación guardada: burbujas grises en el lugar de los mensajes */}
        {abriendo && <li><Esqueleto forma="conversacion" etiqueta="Abriendo conversación" /></li>}
        {mensajes.map((m, i) => (
          <li key={i} className={`burbuja ${m.de}${i >= historial.length ? ' burbuja-entra' : ''}`}>
            {m.de === 'agente' ? <TextoAgente texto={m.texto} /> : <p>{m.de === 'yo' ? m.texto : <Resaltado texto={m.texto} />}</p>}
            {mostrarVia && m.via && (
              <span className="via-chat" title={m.tool ? `Herramienta: ${m.tool}` : undefined}>
                {VIAS[m.via]?.etiqueta ?? m.via}{m.tokens?.salida ? `, ${m.tokens.entrada + m.tokens.salida} tokens` : ''}
              </span>
            )}
            {m.de === 'agente' && m.pregunta != null && <Calificar pregunta={m.pregunta} onCalificado={alCalificar(m.pregunta)} />}
            {m.enlaces?.length > 0 && (
              <div className="agente-accesos-msg" aria-label="Abrir en la aplicación">
                <span className="agente-bloque-titulo"><ArrowUpRight size={13} /> Abrir en la aplicación</span>
                <div className="row envuelve agente-botones">
                  {m.enlaces.map((e) => (
                    <button key={e.ruta} className="chip chico agente-enlace" onClick={() => navegar(e.ruta)}
                      title={e.proyecto ? `Abrir en ${e.proyecto}` : e.texto}>
                      <ArrowUpRight size={14} /> {e.texto}{e.proyecto && <small>{e.proyecto}</small>}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {m.accion?.propuesta && <span className="tag warn">Propuesta; la aprueba un líder</span>}
            {m.accion && (
              <div className="row agente-botones">
                <button className="btn ghost chico" disabled={enviar.isPending} aria-busy={enviar.isPending} onClick={() => pedir('no')}>Cancelar</button>
                <button className="btn chico" disabled={enviar.isPending} aria-busy={enviar.isPending} onClick={() => pedir('sí')}>Sí</button>
              </div>
            )}
            {m.opciones?.length > 0 && (
              <div className="row envuelve agente-botones">
                {m.opciones.map((o) => (
                  <button key={o.id} className="chip chico" disabled={enviar.isPending} onClick={() => pedir(o.texto)}><Resaltado texto={o.texto} /></button>
                ))}
              </div>
            )}
          </li>
        ))}
        {enviar.isPending && <li className="burbuja agente pensando burbuja-entra"><span /><span /><span /></li>}
      </ol>

      {sugerenciasFinales.length > 0 && (
        <div className="agente-sugerencias-bloque" aria-label="Sugerencias para continuar">
          <span className="agente-bloque-titulo">Sugerencias</span>
          <div className="agente-sugerencias">
            {sugerenciasFinales.map((s) => (
              <button key={s.id} className="chip chico" disabled={enviar.isPending} onClick={() => elegir(s)}><Resaltado texto={s.texto} /></button>
            ))}
          </div>
        </div>
      )}

      <form className="agente-entrada" onSubmit={(e) => { e.preventDefault(); pedir(texto) }}>
        {autocompletar.montado && listaSugerida.length > 0 && (
          <ul className={`agente-autocompletar${autocompletar.saliendo ? ' cerrando' : ''}`} role="listbox" id="agente-sugerencias" aria-label="Sugerencias">
            {listaSugerida.map((s, i) => (
              <li key={s.id} id={`sugerencia-${i}`} role="option" aria-selected={i === marcada}
                className={i === marcada ? 'marcada' : ''} onMouseDown={(e) => { e.preventDefault(); elegir(s) }}>
                <span><Resaltado texto={s.texto} /></span>
                <small>{TIPO_SUGERENCIA[s.tipo]}</small>
              </li>
            ))}
          </ul>
        )}
        <textarea ref={caja} rows={1} value={texto} maxLength={500} autoFocus={!persistente} placeholder={!activo ? 'Agente no disponible' : aclarando ? 'Escribe tu aclaración…' : 'Escribe tu petición…'}
          aria-label="Petición al agente" disabled={!activo || dictando} role="combobox" aria-expanded={coinciden.length > 0}
          aria-controls="agente-sugerencias" aria-autocomplete="list"
          aria-activedescendant={marcada >= 0 ? `sugerencia-${marcada}` : undefined}
          onKeyDown={teclas} onChange={(e) => { setTexto(e.target.value); setMarcada(-1) }} />
        <Microfono bloqueo={!activo ? 'El agente aún no está disponible. Comprueba que la web esté conectada al backend actualizado.' : ''} onOcupado={setDictando} onTexto={alDictar} />
        <button className="btn" aria-label="Enviar" disabled={!activo || dictando || enviar.isPending || !texto.trim()}><ArrowUp size={18} /></button>
      </form>
    </section>
  )
}

// Los botones de confirmar u opciones solo sirven en la última respuesta
const sinBotones = (m) => (m.accion || m.opciones ? { ...m, accion: undefined, opciones: undefined } : m)

const mensajeAgente = (r) => ({
  de: 'agente', texto: r.respuesta, accion: r.accion, opciones: r.opciones, sugerencias: r.sugerencias,
  enlaces: r.datos?.enlaces, via: r.via, tool: r.tool, tokens: r.tokens, pregunta: r.pregunta ?? null,
})

const TIPO_SUGERENCIA = { consulta: 'Consulta', accion: 'Pide confirmar', respuesta: 'Respuesta', completar: 'Completa la frase' }
