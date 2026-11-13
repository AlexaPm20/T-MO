// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUp, ArrowUpRight, Cpu, History, ShieldAlert, X } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_CHAT, AGENTE_SUGERENCIAS, PETICIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import { useCerrarConEscape } from '../../componentes/Modal'
import { Peticion, PeticionPendiente, refrescarTrasAgente, useEsLider } from './comun'
import { MiDispositivo } from './Dispositivo'
import { filtrar, inicio } from './sugerencias'
import Resaltado from '../../componentes/Resaltado'

const RECIENTES = 8

// Agente: un área limpia para pedirle algo y, a la izquierda, un panel que turna el historial, los dispositivos y lo
// que espera aprobación. Lo cotidiano se ejecuta solo; lo de alto riesgo espera a que un líder lo acepte.
export default function AgentePage() {
  const { usuario } = useSesion()
  const esLider = useEsLider()
  const [abierto, setAbierto] = useState(null) // 'historial' | 'dispositivos' | 'pendientes'
  const cerrar = () => setAbierto(null)

  const { data: pendientes = [] } = useQuery({
    queryKey: ['peticiones', { estado: 'pendiente' }], queryFn: () => api(PETICIONES({ estado: 'pendiente' })), enabled: esLider,
  })
  // Solo las que esperan a un líder y no son mías
  const porAprobar = pendientes.filter((p) => p.usuario !== usuario.id)

  return (
    <>
      <Encabezado titulo={esLider ? 'Agente inteligente' : 'Mi agente'}>
        <button className="btn ghost" aria-pressed={abierto === 'historial'} onClick={() => setAbierto(abierto === 'historial' ? null : 'historial')}>
          <History size={16} /> Historial</button>
        <button className="btn ghost" aria-pressed={abierto === 'dispositivos'} onClick={() => setAbierto(abierto === 'dispositivos' ? null : 'dispositivos')}>
          <Cpu size={16} /> Mis dispositivos</button>
        {esLider && (
          <button className={`btn ${porAprobar.length ? '' : 'ghost'}`} aria-pressed={abierto === 'pendientes'}
            onClick={() => setAbierto(abierto === 'pendientes' ? null : 'pendientes')}>
            <ShieldAlert size={16} /> Por aprobar{porAprobar.length > 0 && <span className="contador-boton">{porAprobar.length}</span>}
          </button>
        )}
      </Encabezado>

      {/* El historial, los dispositivos y las peticiones por aprobar se turnan el mismo panel a la izquierda, dentro del contenido */}
      <div className={`agente-area${abierto ? ' con-historial' : ''}`}>
        {abierto === 'historial' && <PanelHistorial esLider={esLider} usuarioId={usuario.id} onCerrar={cerrar} />}
        {abierto === 'dispositivos' && <PanelDispositivos esLider={esLider} onCerrar={cerrar} />}
        {abierto === 'pendientes' && <PanelPorAprobar peticiones={porAprobar} onCerrar={cerrar} />}
        <Conversacion nombre={usuario.nombre_pila ?? usuario.nombre} />
      </div>
    </>
  )
}

// Área central: la conversación con Tmo-T AI. Al abrirla, el agente da el resumen de pendientes y avisos. El
// «contexto» que regresa cada respuesta (tool a medias, acción por confirmar) se manda con el siguiente mensaje.
function Conversacion({ nombre }) {
  const cliente = useQueryClient()
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [mensajes, setMensajes] = useState([])
  const contexto = useRef({})
  const final = useRef(null)
  const caja = useRef(null)
  const [marcada, setMarcada] = useState(-1) // sugerencia resaltada con las flechas

  // Sin el ESP puente conectado el agente no atiende: se revisa cada 15 s
  const { data: estado } = useQuery({ queryKey: ['agente-activo'], queryFn: () => api(AGENTE_CHAT), refetchInterval: 15000 })
  const activo = estado?.activo ?? false
  // Todas las sugerencias del usuario (atajos y sus datos) en una sola petición; se filtran aquí en cada tecla
  const { data: banco } = useQuery({ queryKey: ['agente-sugerencias'], queryFn: () => api(AGENTE_SUGERENCIAS), enabled: activo, staleTime: 60000 })
  const todas = banco?.sugerencias ?? []
  const coinciden = activo ? filtrar(todas, texto) : []

  const enviar = useMutation({
    // pedido: texto, o {mensaje, sugerencia} cuando se eligió una sugerencia (se atiende sin IA)
    mutationFn: (pedido) => api(AGENTE_CHAT, {
      metodo: 'POST', datos: { ...(typeof pedido === 'string' ? { mensaje: pedido } : pedido), contexto: contexto.current },
    }),
    onMutate: (pedido) => {
      const visible = typeof pedido === 'string' ? pedido : pedido.mensaje
      if (visible) setMensajes((m) => [...m.map(sinBotones), { de: 'yo', texto: visible }])
      setTexto('')
      setMarcada(-1)
    },
    onSuccess: (r) => {
      if (r.codigo === 'agente_inactivo') { cliente.invalidateQueries({ queryKey: ['agente-activo'] }); return }
      contexto.current = r.contexto ?? {}
      setMensajes((m) => [...m, { de: 'agente', texto: r.respuesta, accion: r.accion, opciones: r.opciones, sugerencias: r.sugerencias,
        enlaces: r.datos?.enlaces }])
      if (r.tool === 'confirmar_accion' || r.tool === 'marcar_avisos_leidos') refrescarTrasAgente(cliente)
      if (r.tool === 'confirmar_accion') cliente.invalidateQueries({ queryKey: ['agente-sugerencias'] })
    },
    onError: (e) => setMensajes((m) => [...m, { de: 'error', texto: e.message }]),
  })

  // Resumen al abrir el chat (mensaje vacío), en cuanto el agente está activo
  const { mutate } = enviar
  const saludado = useRef(false)
  useEffect(() => {
    if (saludado.current || !activo) return
    saludado.current = true
    mutate('')
  }, [mutate, activo])
  // Solo se desplaza la conversación (no la página): la caja de texto queda siempre abajo
  useEffect(() => {
    const hilo = final.current?.parentElement
    if (hilo) hilo.scrollTo({ top: hilo.scrollHeight, behavior: 'smooth' })
  }, [mensajes.length, enviar.isPending])

  const pedir = (valor) => { const t = valor.trim(); if (t && activo && !enviar.isPending) enviar.mutate(t) }
  // «enviar» se manda tal cual (sin IA); «completar» llena la caja para que el usuario termine la frase
  const elegir = (s) => {
    if (!activo || enviar.isPending) return
    if (s.modo === 'completar') { setTexto(s.texto); setMarcada(-1); caja.current?.focus(); return }
    enviar.mutate({ mensaje: s.texto, sugerencia: s.id })
  }
  const teclas = (e) => {
    if (!coinciden.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const paso = e.key === 'ArrowDown' ? 1 : -1
      // Recorre -1 (la caja) → 0 … n-1 → -1
      setMarcada((i) => { const n = i + paso; return n >= coinciden.length ? -1 : n < -1 ? coinciden.length - 1 : n })
    } else if (e.key === 'Enter' && marcada >= 0 && coinciden[marcada]) {
      e.preventDefault(); elegir(coinciden[marcada])
    } else if (e.key === 'Tab' && coinciden[Math.max(marcada, 0)]) {
      e.preventDefault(); setTexto(coinciden[Math.max(marcada, 0)].texto); setMarcada(-1)
    } else if (e.key === 'Escape') setMarcada(-1)
  }
  const soloResumen = mensajes.length <= 1
  const ultima = mensajes.length - 1

  return (
    <section className="agente-chat">
      <div className="agente-bienvenida">
        <h2>Hola, {nombre}</h2>
        <p className="sub">Soy Tmo-T AI. Pídeme lo que necesites; antes de cambiar algo te pido confirmación.</p>
      </div>
      {estado && !activo && (
        <p className="agente-inactivo" role="status">
          Tmo-T AI no está disponible porque su dispositivo puente no está conectado. En cuanto se conecte podrás usarlo.
        </p>
      )}
      <ol className="agente-hilo" aria-live="polite">
        {mensajes.map((m, i) => (
          <li key={i} className={`burbuja ${m.de}`}>
            <p><Resaltado texto={m.texto} /></p>
            {m.enlaces?.length > 0 && (
              <div className="row envuelve agente-botones" aria-label="Ir a la actividad">
                {m.enlaces.map((e) => (
                  <button key={e.ruta} className="chip chico agente-enlace" onClick={() => navegar(e.ruta)} title={`Abrir en ${e.proyecto}`}>
                    <ArrowUpRight size={14} /> {e.texto}<small>{e.proyecto}</small>
                  </button>
                ))}
              </div>
            )}
            {m.accion?.propuesta && <span className="tag warn">Propuesta · la aprueba un líder</span>}
            {m.accion && (
              <div className="row agente-botones">
                <button className="btn ghost chico" disabled={enviar.isPending} onClick={() => pedir('no')}>Cancelar</button>
                <button className="btn chico" disabled={enviar.isPending} onClick={() => pedir('sí')}>Sí</button>
              </div>
            )}
            {m.opciones?.length > 0 && (
              <div className="row envuelve agente-botones">
                {m.opciones.map((o) => (
                  <button key={o.id} className="chip chico" disabled={enviar.isPending} onClick={() => pedir(o.texto)}><Resaltado texto={o.texto} /></button>
                ))}
              </div>
            )}
            {i === ultima && m.sugerencias?.length > 0 && (
              <div className="row envuelve agente-botones" aria-label="Siguientes pasos">
                {m.sugerencias.map((s) => (
                  <button key={s.id} className="chip chico sugerida" disabled={enviar.isPending} onClick={() => elegir(s)}><Resaltado texto={s.texto} /></button>
                ))}
              </div>
            )}
          </li>
        ))}
        {enviar.isPending && <li className="burbuja agente pensando"><span /><span /><span /></li>}
        <li ref={final} aria-hidden="true" />
      </ol>

      <form className="agente-entrada" onSubmit={(e) => { e.preventDefault(); pedir(texto) }}>
        {coinciden.length > 0 && (
          <ul className="agente-autocompletar" role="listbox" id="agente-sugerencias" aria-label="Sugerencias">
            {coinciden.map((s, i) => (
              <li key={s.id} id={`sugerencia-${i}`} role="option" aria-selected={i === marcada}
                className={i === marcada ? 'marcada' : ''} onMouseDown={(e) => { e.preventDefault(); elegir(s) }}>
                <span><Resaltado texto={s.texto} /></span>
                <small>{TIPO_SUGERENCIA[s.tipo]}</small>
              </li>
            ))}
          </ul>
        )}
        <input ref={caja} value={texto} maxLength={500} autoFocus placeholder={activo ? 'Escribe tu petición…' : 'Agente no disponible'}
          aria-label="Petición al agente" disabled={!activo} role="combobox" aria-expanded={coinciden.length > 0}
          aria-controls="agente-sugerencias" aria-autocomplete="list"
          aria-activedescendant={marcada >= 0 ? `sugerencia-${marcada}` : undefined}
          onKeyDown={teclas} onChange={(e) => { setTexto(e.target.value); setMarcada(-1) }} />
        <button className="btn" aria-label="Enviar" disabled={!activo || enviar.isPending || !texto.trim()}><ArrowUp size={18} /></button>
      </form>
      {soloResumen && activo && !texto && (
        <div className="agente-sugerencias">
          {inicio(todas).map((s) => <button key={s.id} className="chip chico" onClick={() => elegir(s)}><Resaltado texto={s.texto} /></button>)}
        </div>
      )}
    </section>
  )
}

// Los botones de confirmar u opciones solo sirven en la última respuesta
const sinBotones = (m) => (m.accion || m.opciones ? { ...m, accion: undefined, opciones: undefined } : m)

const TIPO_SUGERENCIA = { consulta: 'Consulta', accion: 'Pide confirmar', respuesta: 'Respuesta', completar: 'Completa la frase' }

// Panel izquierdo (dentro del contenido) con las peticiones más recientes y el enlace al historial completo
function PanelHistorial({ esLider, usuarioId, onCerrar }) {
  useCerrarConEscape(onCerrar)
  const { data: recientes = [], isLoading, error } = useQuery({
    queryKey: ['peticiones', { limite: RECIENTES }], queryFn: () => api(PETICIONES({ limite: RECIENTES })),
  })
  return (
    <section className="cajon" aria-label="Historial reciente">
      <div className="row entre cajon-cab">
        <div><h2 className="titulo">Historial</h2><p className="sub">Tus peticiones más recientes{esLider ? ' y las de tu equipo' : ''}</p></div>
        <button className="btn ghost" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      <div className="cajon-cuerpo">
        {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : recientes.length ? (
          <ul className="peticiones">
            {recientes.map((p) => <Peticion key={p.id} peticion={p} compacta conUsuario={p.usuario !== usuarioId} />)}
          </ul>
        ) : <p className="vacio" style={{ padding: '28px 0' }}>Aún no hay peticiones.</p>}
      </div>
      <Link className="cajon-pie" to="/agente/historial">Ver historial completo</Link>
    </section>
  )
}

// Panel izquierdo (el mismo lugar que el historial) con el M5Stack vinculado
function PanelDispositivos({ esLider, onCerrar }) {
  useCerrarConEscape(onCerrar)
  return (
    <section className="cajon" aria-label="Mis dispositivos">
      <div className="row entre cajon-cab">
        <div><h2 className="titulo">Mis dispositivos</h2><p className="sub">El M5Stack con el que le hablas a Tmo-T AI</p></div>
        <button className="btn ghost" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      <div className="cajon-cuerpo"><MiDispositivo esLider={esLider} /></div>
    </section>
  )
}

// Panel izquierdo (el mismo lugar que el historial) con las acciones de alto riesgo que esperan a un líder
function PanelPorAprobar({ peticiones, onCerrar }) {
  useCerrarConEscape(onCerrar)
  return (
    <section className="cajon" aria-label="Peticiones por aprobar">
      <div className="row entre cajon-cab">
        <div><h2 className="titulo">Por aprobar</h2><p className="sub">Acciones de alto riesgo de tu equipo; al aceptarlas se ejecutan con tus permisos</p></div>
        <button className="btn ghost" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      <div className="cajon-cuerpo">
        {peticiones.length ? (
          <ul className="peticiones">
            {peticiones.map((p) => <PeticionPendiente key={p.id} peticion={p} />)}
          </ul>
        ) : <p className="vacio" style={{ padding: '28px 0' }}>No hay peticiones esperando tu aprobación.</p>}
      </div>
    </section>
  )
}
