// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ArrowUp, Cpu, History, ShieldAlert, X } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_PROBAR, PETICIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import Modal, { useCerrarConEscape } from '../../componentes/Modal'
import { Peticion, PeticionPendiente, refrescarTrasAgente, useEsLider } from './comun'
import { MiDispositivo } from './Dispositivo'

const SUGERENCIAS = ['¿Qué actividades tengo pendientes?', 'Agenda reunión de seguimiento el viernes a las diez',
  '¿Qué reuniones tengo esta semana?']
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

// Área central: la casilla para pedir algo y las respuestas de esta sesión
function Conversacion({ nombre }) {
  const cliente = useQueryClient()
  const [texto, setTexto] = useState('')
  const [mensajes, setMensajes] = useState([])
  const final = useRef(null)

  const enviar = useMutation({
    mutationFn: (pedido) => api(AGENTE_PROBAR, { metodo: 'POST', datos: { texto: pedido } }),
    onMutate: (pedido) => { setMensajes((m) => [...m, { de: 'yo', texto: pedido }]); setTexto('') },
    onSuccess: (r) => {
      setMensajes((m) => [...m, { de: 'agente', texto: r.respuesta, peticion: r.peticion }])
      if (r.peticion) refrescarTrasAgente(cliente)
    },
    onError: (e) => setMensajes((m) => [...m, { de: 'error', texto: e.message }]),
  })

  useEffect(() => { final.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [mensajes.length, enviar.isPending])

  const pedir = (valor) => { const t = valor.trim(); if (t && !enviar.isPending) enviar.mutate(t) }
  const vacia = !mensajes.length

  return (
    <section className={`agente-chat${vacia ? ' vacia' : ''}`}>
      {vacia ? (
        <div className="agente-bienvenida">
          <h2>Hola, {nombre}</h2>
          <p className="sub">Pídele algo al agente como se lo dirías por voz al dispositivo.</p>
        </div>
      ) : (
        <ol className="agente-hilo" aria-live="polite">
          {mensajes.map((m, i) => (
            <li key={i} className={`burbuja ${m.de}`}>
              <p>{m.texto}</p>
              {m.peticion?.riesgo === 'alto' && <span className="tag bad">Alto riesgo · espera a un líder</span>}
            </li>
          ))}
          {enviar.isPending && <li className="burbuja agente pensando"><span /><span /><span /></li>}
          <li ref={final} aria-hidden="true" />
        </ol>
      )}

      <form className="agente-entrada" onSubmit={(e) => { e.preventDefault(); pedir(texto) }}>
        <input value={texto} maxLength={500} autoFocus placeholder="Escribe tu petición…" aria-label="Petición al agente"
          onChange={(e) => setTexto(e.target.value)} />
        <button className="btn" aria-label="Enviar" disabled={enviar.isPending || !texto.trim()}><ArrowUp size={18} /></button>
      </form>
      {vacia && (
        <div className="agente-sugerencias">
          {SUGERENCIAS.map((s) => <button key={s} className="chip chico" onClick={() => pedir(s)}>{s}</button>)}
        </div>
      )}
    </section>
  )
}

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
