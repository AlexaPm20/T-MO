// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cpu, Ellipsis, Gauge, History, MessageSquare, Pencil, Plus, ShieldAlert, Trash2, X } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_CONVERSACION, AGENTE_CONVERSACIONES, PETICIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import Modal, { useCerrarConEscape } from '../../componentes/Modal'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import { PeticionPendiente, useEsLider } from './comun'
import Conversacion from './Conversacion'
import { MiDispositivo } from './Dispositivo'
import './conversaciones.css'

// Agente: un área limpia para pedirle algo y, a la izquierda, un panel que turna el historial, los dispositivos y lo
// que espera aprobación. Lo cotidiano se ejecuta solo; lo de alto riesgo espera a que un líder lo acepte.
export default function AgentePage() {
  const { usuario } = useSesion()
  return <VistaAgente key={usuario.id} usuario={usuario} />
}

function VistaAgente({ usuario }) {
  const esLider = useEsLider()
  const cliente = useQueryClient()
  const [editando, setEditando] = useState(null)
  const clave = `tmo.agente.conversacion.${usuario.id}`
  const [abierto, setAbierto] = useState('historial')
  const [chat, setChat] = useState(() => {
    try {
      const id = localStorage.getItem(clave)
      return id === null ? null : { idInicial: id || null, idActivo: id || null, vista: 0 }
    } catch {
      return null
    }
  })
  const listaChats = ['agente-conversaciones', usuario.id]
  const historial = useQuery({
    queryKey: listaChats, queryFn: () => api(AGENTE_CONVERSACIONES),
  })
  if (chat === null && !historial.isPending) {
    const id = historial.data?.[0]?.id ?? null
    setChat({ idInicial: id, idActivo: id, vista: 0 })
  }
  useEffect(() => {
    if (!chat) return
    try {
      localStorage.setItem(clave, chat.idActivo ?? '')
    } catch {
      // Con el almacenamiento bloqueado, la selección dura mientras esté abierta la vista.
    }
  }, [chat, clave])

  const cerrar = () => setAbierto(null)
  const abrirChat = (id) => {
    setChat((previo) => id && previo?.idActivo === id
      ? previo
      : { idInicial: id, idActivo: id, vista: (previo?.vista ?? 0) + 1 })
  }
  const guardarChat = (id) => {
    const vista = chat.vista
    setChat((previo) => previo?.vista === vista && previo.idActivo !== id ? { ...previo, idActivo: id } : previo)
  }

  const tituloChat = useMutation({
    mutationFn: ({ id, titulo }) => api(AGENTE_CONVERSACION(id), { metodo: 'PATCH', datos: { titulo } }),
    onSuccess: async (actualizada) => {
      await cliente.cancelQueries({ queryKey: listaChats })
      cliente.setQueryData(listaChats, (lista) => lista?.map((p) => p.id === actualizada.id ? actualizada : p))
      cliente.setQueryData(['agente-conversacion', usuario.id, actualizada.id],
        (detalle) => detalle ? { ...detalle, titulo: actualizada.titulo } : detalle)
      cliente.invalidateQueries({ queryKey: listaChats })
      setEditando(null)
      aviso('Nombre de la conversación actualizado')
    },
    onError: (e) => aviso(e.message),
  })
  const eliminarChat = useMutation({
    mutationFn: (id) => api(AGENTE_CONVERSACION(id), { metodo: 'DELETE' }),
    onSuccess: async (_, id) => {
      await cliente.cancelQueries({ queryKey: listaChats })
      const restantes = cliente.setQueryData(listaChats, (lista = []) => lista.filter((p) => p.id !== id))
      setChat((previo) => {
        if (previo?.idActivo !== id) return previo
        const siguiente = restantes[0]?.id ?? null
        return { idInicial: siguiente, idActivo: siguiente, vista: previo.vista + 1 }
      })
      cliente.removeQueries({ queryKey: ['agente-conversacion', usuario.id, id], exact: true })
      cliente.invalidateQueries({ queryKey: listaChats })
      aviso('Conversación eliminada')
    },
    onError: (e) => aviso(e.message),
  })
  const solicitarEliminar = async (p) => {
    if (await confirmar({
      titulo: 'Eliminar conversación',
      mensaje: `¿Eliminar «${p.titulo}» y sus mensajes? Esta acción es permanente.`,
      aceptar: 'Eliminar', peligro: true,
    })) eliminarChat.mutate(p.id)
  }

  const { data: pendientes = [] } = useQuery({
    queryKey: ['peticiones', { estado: 'pendiente' }], queryFn: () => api(PETICIONES({ estado: 'pendiente' })), enabled: esLider,
  })
  // Solo las que esperan a un líder y no son mías
  const porAprobar = pendientes.filter((p) => p.usuario !== usuario.id)

  return (
    <div className="agente-pagina">
      <Encabezado titulo={esLider ? 'Agente inteligente' : 'Mi agente'} enCabeceraMovil>
        <div className="row agente-acciones" role="group" aria-label="Acciones del agente">
          {usuario.admin_agente && <Link className="btn ghost" to="/consola" aria-label="Consola" title="Dashboard, banco de respuestas y registro de preguntas"><Gauge size={16} /> <span className="agente-accion-label">Consola</span></Link>}
          <button className="btn ghost" onClick={() => abrirChat(null)} aria-label="Nueva conversación" title="Nueva conversación"><Plus size={16} /> <span className="agente-accion-label">Nueva conversación</span></button>
          <button className="btn ghost" aria-label="Historial" title="Historial" aria-pressed={abierto === 'historial'} onClick={() => setAbierto(abierto === 'historial' ? null : 'historial')}>
            <History size={16} /> <span className="agente-accion-label">Historial</span></button>
          <button className="btn ghost" aria-label="Mis dispositivos" title="Mis dispositivos" aria-pressed={abierto === 'dispositivos'} onClick={() => setAbierto(abierto === 'dispositivos' ? null : 'dispositivos')}>
            <Cpu size={16} /> <span className="agente-accion-label">Mis dispositivos</span></button>
          {esLider && (
            <button className={`btn ${porAprobar.length ? '' : 'ghost'}`} aria-label={porAprobar.length ? `Por aprobar, ${porAprobar.length} pendientes` : 'Por aprobar'} title="Por aprobar" aria-pressed={abierto === 'pendientes'}
              onClick={() => setAbierto(abierto === 'pendientes' ? null : 'pendientes')}>
              <ShieldAlert size={16} /> <span className="agente-accion-label">Por aprobar</span>{porAprobar.length > 0 && <span className="contador-boton">{porAprobar.length}</span>}
            </button>
          )}
        </div>
      </Encabezado>

      {/* El historial, los dispositivos y las peticiones por aprobar se turnan el mismo panel a la izquierda, dentro del contenido */}
      <div className={`agente-area${abierto ? ' con-historial' : ''}`}>
        {abierto === 'historial' && <PanelHistorial consulta={historial} idActivo={chat?.idActivo} onAbrir={abrirChat} onCerrar={cerrar}
          onEditar={setEditando} onEliminar={solicitarEliminar} ocupado={eliminarChat.isPending || tituloChat.isPending} />}
        {abierto === 'dispositivos' && <PanelDispositivos esLider={esLider} onCerrar={cerrar} />}
        {abierto === 'pendientes' && <PanelPorAprobar peticiones={porAprobar} onCerrar={cerrar} />}
        {chat ? (
          <Conversacion key={chat.vista} nombre={usuario.nombre_pila ?? usuario.nombre}
            usuarioId={usuario.id} idInicial={chat.idInicial} onGuardar={guardarChat} />
        ) : <p className="sub agente-cargando" role="status">Abriendo conversación…</p>}
      </div>
      {editando && <EditarConversacion conversacion={editando} guardando={tituloChat.isPending}
        onGuardar={(titulo) => tituloChat.mutate({ id: editando.id, titulo })}
        onCerrar={() => { if (!tituloChat.isPending) setEditando(null) }} />}
    </div>
  )
}

function PanelHistorial({ consulta, idActivo, onAbrir, onCerrar, onEditar, onEliminar, ocupado }) {
  useCerrarConEscape(() => {
    if (!document.querySelector('.chat-menu:popover-open')) onCerrar()
  })
  useEffect(() => {
    const cerrarMenu = () => document.querySelector('.chat-menu:popover-open')?.hidePopover()
    document.addEventListener('scroll', cerrarMenu, true)
    window.addEventListener('resize', cerrarMenu)
    return () => {
      document.removeEventListener('scroll', cerrarMenu, true)
      window.removeEventListener('resize', cerrarMenu)
    }
  }, [])
  const { data: recientes = [], isLoading, error } = consulta
  return (
    <section className="cajon cajon-historial" aria-label="Historial de conversaciones">
      <div className="row entre cajon-cab">
        <div>
          <h2 className="titulo">Historial de conversaciones</h2>
          <p className="sub">Retoma tus chats cuando quieras.</p>
        </div>
        <button className="btn ghost" onClick={onCerrar} aria-label="Cerrar"><X size={18} /></button>
      </div>
      <div className="cajon-cuerpo">
        {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : recientes.length ? (
          <ul className="peticiones">
            {recientes.map((p) => (
              <FilaConversacion key={p.id} conversacion={p} activa={p.id === idActivo} ocupado={ocupado}
                onAbrir={onAbrir} onEditar={onEditar} onEliminar={onEliminar} />
            ))}
          </ul>
        ) : <p className="vacio" style={{ padding: '28px 0' }}>Envía un mensaje para guardar tu primera conversación.</p>}
      </div>
      <Link className="cajon-pie" to="/agente/historial">Ver registro de peticiones</Link>
    </section>
  )
}

function FilaConversacion({ conversacion, activa, ocupado, onAbrir, onEditar, onEliminar }) {
  const { id, titulo, actualizada } = conversacion
  const menu = useRef(null)
  const menuId = `acciones-chat-${id}`
  const colocar = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const arriba = innerHeight - rect.bottom < 110
    Object.assign(menu.current.style, {
      right: `${Math.max(8, innerWidth - rect.right)}px`,
      top: arriba ? 'auto' : `${rect.bottom + 4}px`,
      bottom: arriba ? `${innerHeight - rect.top + 4}px` : 'auto',
    })
  }
  const elegir = (accion) => {
    menu.current.hidePopover()
    accion(conversacion)
  }

  return (
    <li className="chat-fila">
      <button type="button" className="chat-guardado" aria-current={activa ? 'true' : undefined} onClick={() => onAbrir(id)}>
        <MessageSquare size={16} aria-hidden="true" />
        <span>{titulo}<small>{new Date(actualizada).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
      </button>
      <button type="button" className="btn ghost chat-menu-boton" aria-label={`Opciones de ${titulo}`}
        title="Opciones de conversación" popoverTarget={menuId} onClick={colocar} disabled={ocupado}><Ellipsis size={18} /></button>
      <div ref={menu} id={menuId} popover="auto" className="chat-menu" aria-label={`Acciones para ${titulo}`}>
        <button type="button" onClick={() => elegir(onEditar)}><Pencil size={15} /> Editar</button>
        <button type="button" onClick={() => elegir(onEliminar)}><Trash2 size={15} /> Eliminar</button>
      </div>
    </li>
  )
}

function EditarConversacion({ conversacion, guardando, onGuardar, onCerrar }) {
  const [titulo, setTitulo] = useState(conversacion.titulo)
  return (
    <Modal titulo="Editar conversación" ancho={420} onCerrar={onCerrar}>
      <form className="frm" onSubmit={(e) => {
        e.preventDefault()
        if (!guardando && titulo.trim()) onGuardar(titulo.trim())
      }}>
        <label className="w">Nombre de la conversación
          <input autoFocus required maxLength={90} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </label>
        <div className="acciones w">
          <button type="button" className="btn ghost" disabled={guardando} onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardando || !titulo.trim()}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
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
