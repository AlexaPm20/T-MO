// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cpu, Ellipsis, Gauge, History, MessageSquare, MessagesSquare, Palette, PartyPopper, Pencil, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_CONVERSACION, AGENTE_CONVERSACIONES, AGENTE_OFICINA, AGENTE_OFICINA_DIA_LIBRE, AGENTE_OFICINA_PROYECTO, PETICIONES } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Encabezado from '../../componentes/Encabezado'
import Modal from '../../componentes/Modal'
import ErrorCampo from '../../componentes/ErrorCampo'
import Selector from '../../componentes/Selector'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import { PeticionPendiente, useEsLider } from './comun'
import { clasePresencia, useCambio, useListaPresente } from '../presenciaLista'
import Conversacion from './Conversacion'
import { MiDispositivo } from './Dispositivo'
import Esqueleto from '../../componentes/Esqueleto'
import { invalido, useErrores } from '../../utilidades/validacion'
import { obligatorio } from '../../utilidades/reglas'
import EstadoContenido from '../../componentes/EstadoContenido'
import { Interruptor } from '../../componentes/BarraFiltros'

// La oficina usa Three.js: se descarga solo al abrirla.
const OficinaAgente = lazy(() => import('../oficina/OficinaAgente'))
// El modal también usa el monito 3D: se descarga solo al abrirlo.
const PersonalizarAgente = lazy(() => import('../oficina/PersonalizarAgente'))

const CLAVE_OFICINA = 'tmo-oficina-proyecto'

function leerOficinaGuardada() {
  try {
    return Number(localStorage.getItem(CLAVE_OFICINA)) || null
  } catch {
    return null
  }
}

// Agente en bento: el chat como mosaico principal y, a un lado, los accesos y el panel (siempre abierto) que turna el historial, los
// dispositivos y lo que espera aprobación. Lo cotidiano se ejecuta solo; lo de alto riesgo espera a que un líder lo acepte.
export default function AgentePage() {
  const { usuario } = useSesion()
  return <VistaAgente key={usuario.id} usuario={usuario} />
}

function VistaAgente({ usuario }) {
  const esLider = useEsLider()
  const activo = useProyectoActivo()?.proyecto?.id ?? null
  const [vista, setVista] = useState('chat')
  const [oficinaElegida, setOficinaElegida] = useState(leerOficinaGuardada)
  const cliente = useQueryClient()
  // Siempre hay un panel abierto; al entrar, el historial
  const [panel, setPanel] = useState('historial') // 'historial' | 'dispositivos' | 'pendientes'
  const [personalizando, setPersonalizando] = useState(false)
  const [cambiandoDiaLibre, setCambiandoDiaLibre] = useState(false)
  const [editando, setEditando] = useState(null)
  const clave = `tmo.agente.conversacion.${usuario.id}`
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
    queryKey: listaChats, queryFn: () => api(AGENTE_CONVERSACIONES), refetchInterval: 3000,
  })
  if (chat === null && !historial.isPending) {
    const id = historial.data?.[0]?.id ?? null
    setChat({ idInicial: id, idActivo: id, vista: 0 })
  }
  // El Stick guarda sus turnos en un hilo diario «Stick · fecha». Al detectar que ese hilo cambió, lo abrimos y
  // refrescamos el detalle; así el mensaje aparece sin recargar y sin depender del SSE de la oficina.
  const ultimaStick = useRef(null)
  useEffect(() => {
    const lista = Array.isArray(historial.data) ? historial.data : []
    const stick = lista.find((c) => (c.titulo ?? '').startsWith('Stick ·'))
    if (!stick) return
    const actualizada = Date.parse(stick.actualizada)
    if (Number.isNaN(actualizada) || ultimaStick.current === stick.actualizada) return
    ultimaStick.current = stick.actualizada
    // Al abrir el chat, un hilo viejo no debe robar la conversación; solo los turnos recientes.
    if (Date.now() - actualizada > 10 * 60 * 1000) return
    if (chat?.idActivo === stick.id) {
      cliente.invalidateQueries({ queryKey: ['agente-conversacion', usuario.id, stick.id] })
      return
    }
    cliente.invalidateQueries({ queryKey: ['agente-conversacion', usuario.id, stick.id] })
    setChat({ idInicial: stick.id, idActivo: stick.id, vista: (chat?.vista ?? 0) + 1 })
  }, [historial.data, chat, cliente, usuario.id])
  useEffect(() => {
    if (!chat) return
    try {
      localStorage.setItem(clave, chat.idActivo ?? '')
    } catch {
      // Con el almacenamiento bloqueado, la selección dura mientras esté abierta la vista.
    }
  }, [chat, clave])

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

  const { data: pendientes = [], isLoading: cargandoPendientes } = useQuery({
    queryKey: ['peticiones', { estado: 'pendiente' }], queryFn: () => api(PETICIONES({ estado: 'pendiente' })), enabled: esLider,
  })
  // Solo las que esperan a un líder y no son mías
  const porAprobar = pendientes.filter((p) => p.usuario !== usuario.id)
  const cambioPorAprobar = useCambio(porAprobar.length)

  // Proyectos de la oficina: se cargan al abrir la pestaña, no mientras se usa el chat.
  const { data: listaOficina, isLoading: cargandoOficina, error: errorOficina, dataUpdatedAt: oficinaActualizada } = useQuery({
    queryKey: ['agente', 'oficina'], queryFn: () => api(AGENTE_OFICINA), staleTime: 5 * 60 * 1000,
    enabled: vista === 'oficina',
  })
  const proyectosOficina = useMemo(() => listaOficina?.proyectos ?? [], [listaOficina])
  const proyectoOficinaId = [oficinaElegida, activo].find((id) => proyectosOficina.some((p) => p.id === id))
    ?? proyectosOficina[0]?.id ?? null
  const desfaseOficina = listaOficina?.ahora ? Date.parse(listaOficina.ahora) - oficinaActualizada : 0
  // La misma consulta que usa la oficina, para el botón del día libre sin pedirla dos veces.
  const { data: datosOficina } = useQuery({
    queryKey: ['agente', 'oficina', proyectoOficinaId],
    queryFn: () => api(AGENTE_OFICINA_PROYECTO(proyectoOficinaId)),
    enabled: vista === 'oficina' && !!proyectoOficinaId,
  })
  const diaLibre = Boolean(datosOficina?.dia_libre)
  const esLiderDeLaOficina = Boolean(datosOficina?.integrantes?.some((i) => i.id === usuario.id && i.rol === 'lider'))
  const alternarDiaLibre = async () => {
    if (!proyectoOficinaId || cambiandoDiaLibre) return
    if (!diaLibre) {
      const aceptado = await confirmar({
        titulo: 'Dar día libre',
        mensaje: 'Hoy los agentes del proyecto dejarán sus escritorios y harán fiesta. Termina solo a la medianoche.',
        aceptar: 'Dar día libre',
      })
      if (!aceptado) return
    }
    setCambiandoDiaLibre(true)
    try {
      await api(AGENTE_OFICINA_DIA_LIBRE(proyectoOficinaId), { metodo: diaLibre ? 'DELETE' : 'POST' })
      aviso(diaLibre ? 'Se quitó el día libre' : '¡Día libre! El equipo está de fiesta')
      cliente.invalidateQueries({ queryKey: ['agente', 'oficina', proyectoOficinaId] })
    } catch (e) {
      aviso(e.message)
    } finally {
      setCambiandoDiaLibre(false)
    }
  }
  const elegirOficina = (id) => {
    setOficinaElegida(id)
    try {
      localStorage.setItem(CLAVE_OFICINA, String(id))
    } catch {
      // sin almacenamiento: la elección dura lo que la pestaña
    }
  }

  return (
    <div className="agente-pagina">
      <Encabezado titulo={vista === 'oficina' ? 'Oficina' : esLider ? 'Agente inteligente' : 'Mi agente'}
        sub={vista === 'oficina' ? 'Lo que pasa en cada proyecto, en un solo lugar' : undefined}>
        {usuario.admin_agente && <Link className="btn ghost" to="/consola" title="Dashboard, banco de respuestas y registro de preguntas"><Gauge size={16} /> Consola</Link>}
        {vista === 'chat' && <button className="btn ghost" onClick={() => abrirChat(null)}><Plus size={16} /> Nueva conversación</button>}
      </Encabezado>

      {/* Barra blanca como la de Actividades: las pestañas siempre y el proyecto solo en Oficina */}
      <div className="card barra-filtros agente-barra" role="group" aria-label="Vista del agente">
        <div className="barra-filtros-izq">
          <Interruptor pestanas className="agente-pestanas" etiqueta="Vista del agente" valor={vista} onCambio={setVista}
            opciones={[{ valor: 'chat', etiqueta: 'Chat' }, { valor: 'oficina', etiqueta: 'Oficina' }]} />
        </div>
        {vista === 'oficina' && proyectosOficina.length > 0 && (
          <div className="barra-filtros-der agente-barra-oficina">
            <button type="button" className="btn ghost chico" onClick={() => setPersonalizando(true)}>
              <Palette size={16} aria-hidden="true" /> Personalizar mi agente
            </button>
            {esLiderDeLaOficina && (
              <button type="button" className={`btn chico ${diaLibre ? 'sec' : 'ghost'}`} onClick={alternarDiaLibre}
                disabled={cambiandoDiaLibre} aria-pressed={diaLibre}>
                <PartyPopper size={16} aria-hidden="true" /> {diaLibre ? 'Quitar día libre' : 'Dar día libre'}
              </button>
            )}
            <Selector className="chico" value={proyectoOficinaId ?? ''} aria-label="Proyecto de la oficina"
              onChange={(e) => elegirOficina(Number(e.target.value))}>
              {proyectosOficina.map((p) => (
                <option key={p.id} value={p.id} data-detalle={`${p.integrantes} integrantes${p.archivado ? ' · archivado' : ''}`}>
                  {p.nombre}
                </option>
              ))}
            </Selector>
          </div>
        )}
      </div>

      {vista === 'oficina' ? (
        <Suspense fallback={<Esqueleto forma="oficina" etiqueta="Preparando la oficina" />}>
          <OficinaAgente proyectoId={proyectoOficinaId} proyectos={proyectosOficina} desfase={desfaseOficina}
            cargandoLista={cargandoOficina} errorLista={errorOficina} />
        </Suspense>
      ) : (
      /* El historial, los dispositivos y las peticiones por aprobar se turnan el mismo panel, bajo sus accesos */
      <div className="agente-bento">
        {chat ? (
          <Conversacion key={chat.vista} nombre={usuario.nombre_pila ?? usuario.nombre}
            usuarioId={usuario.id} idInicial={chat.idInicial} onGuardar={guardarChat} />
        ) : <section className="agente-chat"><Esqueleto forma="conversacion" className="llena" etiqueta="Abriendo conversación" /></section>}
        <div className="agente-lateral">
          <div className="agente-accesos">
            <button className="agente-acceso" aria-pressed={panel === 'historial'} onClick={() => setPanel('historial')}>
              <i className="kpi-ico"><History size={20} /></i><b>Historial</b>
            </button>
            <button className="agente-acceso" aria-pressed={panel === 'dispositivos'} onClick={() => setPanel('dispositivos')}>
              <i className="kpi-ico"><Cpu size={20} /></i><b>Mis dispositivos</b>
            </button>
            {esLider && (
              <button className={`agente-acceso${porAprobar.length ? ' con-pendientes' : ''}`} aria-pressed={panel === 'pendientes'} onClick={() => setPanel('pendientes')}>
                <i className="kpi-ico"><ShieldAlert size={20} /></i>
                <b>Por aprobar{porAprobar.length > 0 && <span className={`contador-boton ${cambioPorAprobar}`}>{porAprobar.length}</span>}</b>
              </button>
            )}
          </div>
          {panel === 'historial' && <PanelHistorial consulta={historial} idActivo={chat?.idActivo} onAbrir={abrirChat}
            onEditar={setEditando} onEliminar={solicitarEliminar} ocupado={eliminarChat.isPending || tituloChat.isPending} />}
          {panel === 'dispositivos' && <PanelDispositivos esLider={esLider} />}
          {panel === 'pendientes' && <PanelPorAprobar peticiones={porAprobar} cargando={cargandoPendientes} />}
        </div>
      </div>
      )}
      {editando && <EditarConversacion conversacion={editando} guardando={tituloChat.isPending}
        onGuardar={(titulo) => tituloChat.mutate({ id: editando.id, titulo })}
        onCerrar={() => { if (!tituloChat.isPending) setEditando(null) }} />}
      {personalizando && (
        <Suspense fallback={null}>
          <PersonalizarAgente onCerrar={() => setPersonalizando(false)} />
        </Suspense>
      )}
    </div>
  )
}

// Panel lateral (dentro del contenido) con las conversaciones guardadas y el enlace al registro de peticiones
function PanelHistorial({ consulta, idActivo, onAbrir, onEditar, onEliminar, ocupado }) {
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
  const filas = useListaPresente(recientes) // la conversación nueva entra y la eliminada sale
  return (
    <section className="cajon cajon-historial aparece" aria-label="Historial de conversaciones">
      <div className="row entre cajon-cab">
        <div>
          <h2 className="titulo">Historial de conversaciones</h2>
          <p className="sub">Retoma tus chats cuando quieras.</p>
        </div>
      </div>
      <div className="cajon-cuerpo">
        {error ? <p className="error">{error.message}</p> : isLoading ? <Esqueleto forma="lista" filas={4} etiqueta="Cargando conversaciones" /> : filas.length ? (
          <ul className="peticiones escalonada">
            {filas.map(({ item: p, clave, ...presencia }) => (
              <FilaConversacion key={clave} clase={clasePresencia(presencia)} conversacion={p} activa={p.id === idActivo} ocupado={ocupado}
                onAbrir={onAbrir} onEditar={onEditar} onEliminar={onEliminar} />
            ))}
          </ul>
        ) : <EstadoContenido compacto icono={MessagesSquare} className="aparece" titulo="Envía un mensaje para guardar tu primera conversación." />}
      </div>
      <Link className="cajon-pie" to="/agente/historial">Ver registro de peticiones</Link>
    </section>
  )
}

function FilaConversacion({ conversacion, activa, ocupado, onAbrir, onEditar, onEliminar, clase = '' }) {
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
    <li className={`chat-fila${clase}`}>
      <button type="button" className="chat-guardado" aria-current={activa ? 'true' : undefined} onClick={() => onAbrir(id)}>
        <MessageSquare size={16} aria-hidden="true" />
        <span>{titulo}<small>{new Date(actualizada).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
      </button>
      <button type="button" className="btn ghost chat-menu-boton" aria-label={`Opciones de ${titulo}`}
        title="Opciones de conversación" popoverTarget={menuId} onClick={colocar} disabled={ocupado}><Ellipsis size={18} /></button>
      <div ref={menu} id={menuId} popover="auto" className="chat-menu" aria-label={`Acciones para ${titulo}`}>
        <button type="button" onClick={() => elegir(onEditar)}><Pencil size={16} /> Editar</button>
        <button type="button" onClick={() => elegir(onEliminar)}><Trash2 size={16} /> Eliminar</button>
      </div>
    </li>
  )
}

function EditarConversacion({ conversacion, guardando, onGuardar, onCerrar }) {
  const [titulo, setTitulo] = useState(conversacion.titulo)
  const revisar = () => ({ titulo: obligatorio(titulo, 'Escribe un nombre para la conversación.') })
  const { errores, validar, limpiar, formulario } = useErrores(revisar)
  return (
    <Modal titulo="Editar conversación" ancho={420} onCerrar={onCerrar}>
      <form className="frm" noValidate {...formulario} onSubmit={(e) => {
        e.preventDefault()
        if (!guardando && validar(revisar())) onGuardar(titulo.trim())
      }}>
        <label className="w">Nombre de la conversación
          <input autoFocus maxLength={90} value={titulo} onChange={(e) => { setTitulo(e.target.value); limpiar('titulo') }}
            {...invalido(errores, 'titulo')} />
          <ErrorCampo campo="titulo" errores={errores} />
        </label>
        <div className="acciones w">
          <button type="button" className="btn ghost" disabled={guardando} onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardando} aria-busy={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}

// Panel lateral (el mismo lugar que el historial) con el M5Stack vinculado
function PanelDispositivos({ esLider }) {
  return (
    <section className="cajon aparece" aria-label="Mis dispositivos">
      <div className="row entre cajon-cab">
        <div><h2 className="titulo">Mis dispositivos</h2><p className="sub">El M5Stack con el que le hablas a Tmo-T AI</p></div>
      </div>
      <div className="cajon-cuerpo"><MiDispositivo esLider={esLider} /></div>
    </section>
  )
}

// Panel lateral (el mismo lugar que el historial) con las acciones de alto riesgo que esperan a un líder
function PanelPorAprobar({ peticiones, cargando }) {
  const filas = useListaPresente(peticiones) // la que se acepta o deniega sale de la lista
  return (
    <section className="cajon aparece" aria-label="Peticiones por aprobar">
      <div className="row entre cajon-cab">
        <div><h2 className="titulo">Por aprobar</h2><p className="sub">Acciones de alto riesgo de tu equipo; al aceptarlas se ejecutan con tus permisos</p></div>
      </div>
      <div className="cajon-cuerpo" aria-busy={cargando || undefined}>
        {cargando ? <Esqueleto forma="lista" filas={3} etiqueta="Cargando peticiones por aprobar" /> : filas.length ? (
          <ul className="peticiones escalonada">
            {filas.map(({ item: p, clave, ...presencia }) => <PeticionPendiente key={clave} peticion={p} clase={clasePresencia(presencia)} />)}
          </ul>
        ) : <EstadoContenido compacto icono={ShieldCheck} className="aparece" titulo="No hay peticiones esperando tu aprobación." />}
      </div>
    </section>
  )
}
