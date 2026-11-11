// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ArrowUp, Cpu, History, ShieldAlert, X } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_CHAT, PETICIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import Modal, { useCerrarConEscape } from '../../componentes/Modal'
import { Peticion, PeticionPendiente, refrescarTrasAgente, useEsLider } from './comun'
import { MiDispositivo } from './Dispositivo'

const SUGERENCIAS = ['¿Qué vence esta semana?', 'Agenda reunión de seguimiento el viernes a las diez',
  '¿Qué puedes hacer?']
const RECIENTES = 8

// Agente: un área limpia para pedirle algo y, aparte, el historial (panel izquierdo), los dispositivos y lo que
// espera aprobación (modales). Lo cotidiano se ejecuta solo; lo de alto riesgo espera a que un líder lo acepte.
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
        <button className="btn ghost" onClick={() => setAbierto('historial')}><History size={16} /> Historial</button>
        <button className="btn ghost" onClick={() => setAbierto('dispositivos')}><Cpu size={16} /> Mis dispositivos</button>
        {esLider && (
          <button className={`btn ${porAprobar.length ? '' : 'ghost'}`} onClick={() => setAbierto('pendientes')}>
            <ShieldAlert size={16} /> Por aprobar{porAprobar.length > 0 && <span className="contador-boton">{porAprobar.length}</span>}
          </button>
        )}
      </Encabezado>

      <Conversacion nombre={usuario.nombre_pila ?? usuario.nombre} />

      {abierto === 'historial' && <PanelHistorial esLider={esLider} usuarioId={usuario.id} onCerrar={cerrar} />}
      {abierto === 'dispositivos' && (
        <Modal titulo="Mis dispositivos" ancho={560} onCerrar={cerrar}><MiDispositivo esLider={esLider} /></Modal>
      )}
      {abierto === 'pendientes' && (
        <Modal titulo="Peticiones por aprobar" ancho={640} onCerrar={cerrar}>
          <p className="sub" style={{ marginTop: 0 }}>
            Acciones de alto riesgo que pidió alguien de tu equipo. Al aceptarlas se ejecutan con tus permisos.
          </p>
          {porAprobar.length ? (
            <ul className="peticiones" style={{ marginTop: 14 }}>
              {porAprobar.map((p) => <PeticionPendiente key={p.id} peticion={p} />)}
            </ul>
          ) : <p className="vacio" style={{ padding: '28px 0' }}>No hay peticiones esperando tu aprobación.</p>}
        </Modal>
      )}
    </>
  )
}

// Área central: la conversación con Tmo-T AI. Al abrirla, el agente da el resumen de pendientes y avisos. El
// «contexto» que regresa cada respuesta (tool a medias, acción por confirmar) se manda con el siguiente mensaje.
function Conversacion({ nombre }) {
  const cliente = useQueryClient()
  const [texto, setTexto] = useState('')
  const [mensajes, setMensajes] = useState([])
  const contexto = useRef({})
  const final = useRef(null)

  // Sin el ESP puente conectado el agente no atiende: se revisa cada 15 s
  const { data: estado } = useQuery({ queryKey: ['agente-activo'], queryFn: () => api(AGENTE_CHAT), refetchInterval: 15000 })
  const activo = estado?.activo ?? false

  const enviar = useMutation({
    mutationFn: (pedido) => api(AGENTE_CHAT, { metodo: 'POST', datos: { mensaje: pedido, contexto: contexto.current } }),
    onMutate: (pedido) => {
      if (pedido) setMensajes((m) => [...m.map(sinBotones), { de: 'yo', texto: pedido }])
      setTexto('')
    },
    onSuccess: (r) => {
      if (r.codigo === 'agente_inactivo') { cliente.invalidateQueries({ queryKey: ['agente-activo'] }); return }
      contexto.current = r.contexto ?? {}
      setMensajes((m) => [...m, { de: 'agente', texto: r.respuesta, accion: r.accion, opciones: r.opciones }])
      if (r.tool === 'confirmar_accion' || r.tool === 'marcar_avisos_leidos') refrescarTrasAgente(cliente)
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
  useEffect(() => { final.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [mensajes.length, enviar.isPending])

  const pedir = (valor) => { const t = valor.trim(); if (t && activo && !enviar.isPending) enviar.mutate(t) }
  const soloResumen = mensajes.length <= 1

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
            <p>{m.texto}</p>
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
                  <button key={o.id} className="chip chico" disabled={enviar.isPending} onClick={() => pedir(o.texto)}>{o.texto}</button>
                ))}
              </div>
            )}
          </li>
        ))}
        {enviar.isPending && <li className="burbuja agente pensando"><span /><span /><span /></li>}
        <li ref={final} aria-hidden="true" />
      </ol>

      <form className="agente-entrada" onSubmit={(e) => { e.preventDefault(); pedir(texto) }}>
        <input value={texto} maxLength={500} autoFocus placeholder={activo ? 'Escribe tu petición…' : 'Agente no disponible'}
          aria-label="Petición al agente" disabled={!activo} onChange={(e) => setTexto(e.target.value)} />
        <button className="btn" aria-label="Enviar" disabled={!activo || enviar.isPending || !texto.trim()}><ArrowUp size={18} /></button>
      </form>
      {soloResumen && activo && (
        <div className="agente-sugerencias">
          {SUGERENCIAS.map((s) => <button key={s} className="chip chico" onClick={() => pedir(s)}>{s}</button>)}
        </div>
      )}
    </section>
  )
}

// Los botones de confirmar u opciones solo sirven en la última respuesta
const sinBotones = (m) => (m.accion || m.opciones ? { ...m, accion: undefined, opciones: undefined } : m)

// Panel izquierdo con las peticiones más recientes y el enlace al historial completo
function PanelHistorial({ esLider, usuarioId, onCerrar }) {
  useCerrarConEscape(onCerrar)
  const { data: recientes = [], isLoading, error } = useQuery({
    queryKey: ['peticiones', { limite: RECIENTES }], queryFn: () => api(PETICIONES({ limite: RECIENTES })),
  })
  // Va en el body (como los modales) para quedar sobre la barra superior
  return createPortal(
    <div className="cajon-fondo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <section className="cajon" role="dialog" aria-modal="true" aria-label="Historial reciente">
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
    </div>,
    document.body,
  )
}
