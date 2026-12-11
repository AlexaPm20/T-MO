import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Building2, CalendarClock, CheckCircle2, ChevronDown, LocateFixed } from 'lucide-react'

import { useSesion } from '../../auth/contexto'
import { api } from '../../conexion/cliente'
import { sondearMantenimiento } from '../../conexion/mantenimiento'
import {
  AGENTE_OFICINA_ABRIR, AGENTE_OFICINA_ESCENA, AGENTE_OFICINA_ESCENA_DIRECTOR,
  AGENTE_OFICINA_ESCENA_DIRECTOR_POSICIONES, AGENTE_OFICINA_ESCENA_ORDEN, AGENTE_OFICINA_EVENTOS,
  AGENTE_OFICINA_EVENTOS_TOKEN, AGENTE_OFICINA_PROYECTO, PREFIJO_API, REUNION_TERMINAR,
} from '../api'
import { aviso } from '../../componentes/aviso'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import FichaAgente from './FichaAgente'
import Avatar from './Avatar'
import Escena3D from './Escena3D'
import { crearActores, PUNTOS_BAILE } from './datos'
import { useMovimiento } from './motor'
import './oficina.css'

const CADA = 10 * 1000
// Contrato con Backend/agente/models.py: la oficina 120 es el layout 2. Una pestaña vieja no debe publicar.
const VERSION_LAYOUT = 2

// Oficina de un proyecto: un agente por integrante y las mascotas. El proyecto se elige en la barra superior de
// AgentePage; esta vista solo consulta el proyecto activo y mantiene el flujo de eventos en vivo.
export default function OficinaAgente({ proyectoId, proyectos = [], desfase = 0, cargandoLista = false, errorLista = null }) {
  const [eventos, setEventos] = useState({ proyecto: null, mapa: {} })
  const [conectado, setConectado] = useState(false)
  const { usuario } = useSesion()
  const [esDirector, setEsDirector] = useState(false)
  // Identifica esta pestaña/dispositivo, no solo la cuenta: si la misma persona abre dos dispositivos, solo
  // uno puede ser director y el otro dibuja la instantánea compartida.
  const [sesion] = useState(() => {
    try {
      return crypto.randomUUID()
    } catch {
      return `escena-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
    }
  })
  // Todas las oficinas usan el director de servidor; esta vista nunca reclama el turno del navegador.
  const [servidor, setServidor] = useState(true)
  const [oficinaLista, setOficinaLista] = useState(false)

  const { data, error } = useQuery({
    queryKey: ['agente', 'oficina', proyectoId], queryFn: () => api(AGENTE_OFICINA_PROYECTO(proyectoId)),
    enabled: !!proyectoId, refetchInterval: conectado ? CADA : 3 * 1000, placeholderData: (previo) => previo,
  })

  // La escena compartida se lee aparte de la oficina y con su propio reloj: cambia muchas veces por segundo y
  // no debe reiniciar el resto de la vista ni depender de que la pestaña esté enfocada.
  // `escenaInicial` es la foto con la que se siembra la simulación; después `escena` solo actualiza la vista.
  const [escena, setEscena] = useState(null)
  const [escenaInicial, setEscenaInicial] = useState(null)
  const [escenaLista, setEscenaLista] = useState(false)

  // Pide al controlador que abra la instancia de este proyecto. El primer aviso es inmediato y después se
  // mantiene un latido; sin él, la instancia se apaga a los cinco minutos.
  useEffect(() => {
    if (!proyectoId) return undefined
    let vivo = true
    let pendiente = false
    let abierta = false
    const avisar = async (abrir = false) => {
      if (!vivo || pendiente) return
      pendiente = true
      try {
        const r = await api(AGENTE_OFICINA_ABRIR(proyectoId), {
          metodo: 'POST', datos: { abrir, version_layout: VERSION_LAYOUT },
        })
        if (vivo && r?.ok) {
          abierta = true
          setOficinaLista(true)
        }
      } catch {
        // El controlador puede estar arrancando; se reintenta sin cambiar a director de navegador.
      } finally {
        pendiente = false
      }
    }
    setOficinaLista(false)
    avisar(true)
    const reintento = setInterval(() => { if (vivo && !abierta) avisar(true) }, 2000)
    const latido = setInterval(() => avisar(false), 15_000)
    return () => {
      vivo = false
      clearInterval(reintento)
      clearInterval(latido)
    }
  }, [proyectoId])

  useEffect(() => {
    if (!proyectoId) {
      setEscena(null)
      setEscenaInicial(null)
      setEscenaLista(false)
      setServidor(true)
      return undefined
    }
    let vivo = true
    let pendiente = false
    let respaldo = null
    const cargar = async () => {
      if (pendiente) return
      pendiente = true
      try {
        const datos = await api(AGENTE_OFICINA_ESCENA(proyectoId))
        if (!vivo) return
        clearTimeout(respaldo)
        setEscena(datos)
        setServidor(Boolean(datos.servidor || datos.compartida?.servidor))
        // La foto inicial solo sirve cuando ya trae la escena compartida; si la primera respuesta llegó mientras
        // la instancia arrancaba, se reemplaza en cuanto aparece la instantánea real.
        setEscenaInicial((previo) => (previo?.compartida ? previo : (datos.compartida ? datos : previo)))
        setEscenaLista(true)
      } catch {
        // La siguiente vuelta reintenta; si nunca llega, la oficina abre con la simulación local.
      } finally {
        pendiente = false
      }
    }
    setEscena(null)
    setEscenaInicial(null)
    setEscenaLista(false)
    setServidor(true)
    // Si el servicio tarda en arrancar seguimos esperando la instantánea del servidor; no se cae al director
    // del navegador, porque todas las oficinas deben comportarse igual.
    respaldo = setTimeout(() => { if (vivo) setEscenaLista(true) }, 6000)
    cargar()
    const intervalo = setInterval(cargar, 250)
    return () => {
      vivo = false
      clearTimeout(respaldo)
      clearInterval(intervalo)
    }
  }, [proyectoId])

  // Un solo navegador dirige la escena completa y los demás reciben su instantánea. El préstamo se renueva
  // con cada instantánea publicada; si el director se va, otro navegador lo reclama en segundos.
  useEffect(() => {
    if (!proyectoId || !usuario?.id || servidor) {
      setEsDirector(false)
      return undefined
    }
    let vivo = true
    const reclamar = async () => {
      try {
        const r = await api(AGENTE_OFICINA_ESCENA_DIRECTOR(proyectoId), {
          metodo: 'POST', datos: { sesion, version_layout: VERSION_LAYOUT },
        })
        if (vivo) setEsDirector(Boolean(r.es_director) && Number(r.director) === Number(usuario.id))
      } catch {
        if (vivo) setEsDirector(false)
      }
    }
    setEsDirector(false)
    reclamar()
    const intervalo = setInterval(reclamar, 3000)
    return () => {
      vivo = false
      clearInterval(intervalo)
    }
  }, [proyectoId, usuario?.id, sesion, servidor])

  // Eventos en vivo: EventSource con token corto. Si el flujo no está disponible (por ejemplo, sin el servicio
  // tmo-eventos en desarrollo), la consulta de respaldo baja a 3 s y la oficina sigue funcionando.
  useEffect(() => {
    if (!proyectoId) return undefined
    let vivo = true
    let fuente = null
    let espera = null
    const conectar = async () => {
      if (!vivo) return
      try {
        const { token } = await api(AGENTE_OFICINA_EVENTOS_TOKEN(proyectoId), { metodo: 'POST' })
        if (!vivo) return
        fuente = new EventSource(`${PREFIJO_API}${AGENTE_OFICINA_EVENTOS(proyectoId, token)}`)
        fuente.onopen = () => setConectado(true)
        fuente.onmessage = (evento) => {
          try {
            const dato = JSON.parse(evento.data)
            if (dato.proyecto !== proyectoId) return
            setEventos((previo) => ({
              proyecto: proyectoId,
              mapa: previo.proyecto === proyectoId ? { ...previo.mapa, [dato.usuario]: dato } : { [dato.usuario]: dato },
            }))
          } catch {
            // Un evento incompleto no debe tumbar la oficina
          }
        }
        fuente.onerror = () => {
          sondearMantenimiento()
          setConectado(false)
          fuente?.close()
          fuente = null
          if (vivo) espera = setTimeout(conectar, 3000)
        }
      } catch {
        setConectado(false)
        if (vivo) espera = setTimeout(conectar, 4000)
      }
    }
    conectar()
    return () => {
      vivo = false
      setConectado(false)
      clearTimeout(espera)
      fuente?.close()
    }
  }, [proyectoId])

  if (cargandoLista) return <Esqueleto forma="oficina" etiqueta="Preparando la oficina" />
  if (errorLista) return <div className="card error">{errorLista.message}</div>
  if (!proyectos.length) return <EstadoContenido className="card" icono={Building2} titulo="Aún no perteneces a ningún proyecto." />

  return (
    <div className="oficina">
      {error && <div className="card error">{error.message}</div>}
      {data && escenaLista && (!servidor || escena?.compartida) ? <Plano key={data.proyecto.id} datos={data} desfase={desfase}
        eventos={eventos.proyecto === data.proyecto.id ? eventos.mapa : {}}
        escena={escena} escenaInicial={escenaInicial} compartida={escena?.compartida}
        esDirector={esDirector} sesion={sesion} servidor={servidor}
        esEspectador={Boolean(usuario?.id && !esDirector && escena?.compartida?.director === usuario.id)} />
        : <Esqueleto forma="oficina" etiqueta={oficinaLista ? 'Esperando la escena del servidor' : 'Iniciando la oficina'} />}
    </div>
  )
}

// Junta a cada agente lo que está pasando con su persona: presencia (web o Stick), pendientes, reuniones de hoy (con
// su silla en la sala de juntas), su petición más reciente, el último evento en vivo del agente y si hay día libre.
function conEventos(datos, eventos) {
  const porId = Object.fromEntries(datos.integrantes.map((i) => [i.id, i]))
  const reuniones = datos.reuniones.map((r) => ({
    id: r.id, titulo: r.titulo, virtual: r.modalidad === 'virtual', participantes: r.participantes,
    inicio: Date.parse(r.inicio), fin: Date.parse(r.fin),
  }))
  return crearActores(datos.integrantes).map((actor) => {
    if (!actor.usuario) return actor
    const persona = porId[actor.usuario]
    const peticion = datos.peticiones.find((p) => p.usuario === actor.usuario)
    return {
      ...actor, datos: persona, diaLibre: Boolean(datos.dia_libre), enLinea: persona.en_linea,
      stick: Boolean(persona.stick_encendido),
      ocupado: persona.actividades_en_curso > 0,
      alerta: persona.actividades_vencidas > 0 || persona.incidentes_abiertos > 0,
      reuniones: reuniones.filter((r) => r.participantes.includes(actor.usuario))
        .map((r) => ({ ...r, asiento: r.participantes.indexOf(actor.usuario) })),
      peticion: peticion && { ...peticion, fecha: Date.parse(peticion.fecha) },
      evento: eventos[actor.usuario] ?? null,
    }
  })
}

function Plano({ datos, desfase, eventos = {}, escena = null, escenaInicial = null, compartida = null, esDirector = false,
  sesion = '', servidor = false, esEspectador = false }) {
  const actores = useMemo(() => conEventos(datos, eventos), [datos, eventos])
  const { usuario } = useSesion()
  const publicar = useCallback((posicion) => (
    api(AGENTE_OFICINA_ESCENA(datos.proyecto.id), {
      metodo: 'POST', datos: { ...posicion, version_layout: VERSION_LAYOUT },
    }).catch(() => {
      // Si se cae la red, la escena local sigue moviéndose; el siguiente cuadro reintenta.
    })
  ), [datos.proyecto.id])
  const publicarCompartida = useCallback((actores) => (
    api(AGENTE_OFICINA_ESCENA_DIRECTOR_POSICIONES(datos.proyecto.id), {
      metodo: 'POST', datos: { sesion, actores, version_layout: VERSION_LAYOUT },
    }).catch(() => {
      // Si otro navegador tomó el turno, el siguiente reclamo del director lo corrige.
    })
  ), [datos.proyecto.id, sesion])
  const { posiciones, resumen, ordenar } = useMovimiento(
    actores, desfase, escena, publicar, usuario?.id, compartida, publicarCompartida,
    servidor ? false : esDirector, servidor ? true : esEspectador, escenaInicial, servidor)
  const [seleccionado, setSeleccionado] = useState(null)
  const [recentrar, setRecentrar] = useState(0)
  const estado = (actor) => resumen[actor.id]?.estado ?? (actor.tipo === 'persona' ? 'Trabajando' : 'Descansando')
  const actual = seleccionado && actores.find((a) => a.id === seleccionado)
  const personas = actores.filter((a) => a.tipo === 'persona')
  const enLinea = personas.filter((a) => a.enLinea).length
  const hora = (texto) => new Date(texto).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
  // Mi monito (el de la cuenta con la que entré): con un clic en un mueble va a usarlo
  const miId = usuario ? `persona-${usuario.id}` : null
  // Con el director de servidor, la pestaña puede mandar órdenes aunque sea espectadora.
  const mio = personas.some((a) => a.id === miId)
  const diaLibre = Boolean(datos.dia_libre)
  const pistaLlena = () => {
    const actuales = Object.values(posiciones.current ?? {}).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
    return PUNTOS_BAILE.every((punto) => actuales.some((p) => Math.hypot(p.x - punto.x, p.y - punto.y) < 0.8))
  }
  const alMueble = (mueble) => {
    if (!mio) return
    if (mueble.tipo === 'pista') {
      if (!diaLibre) {
        aviso('La pista solo está disponible en día libre')
        return
      }
      if (pistaLlena()) {
        aviso('La pista está llena')
        return
      }
    }
    let orden = mueble
    if (mueble.tipo === 'escritorio') {
      const dueno = personas[mueble.indice]
      orden = { tipo: 'escritorio', propio: dueno?.id === miId, dueno: dueno?.etiqueta }
    }
    if (servidor) {
      api(AGENTE_OFICINA_ESCENA_ORDEN(datos.proyecto.id), {
        metodo: 'POST',
        datos: { actor: miId, orden, version_layout: VERSION_LAYOUT },
      }).catch((error) => aviso(error.message || 'No se pudo enviar la orden'))
      return
    }
    const resultado = ordenar(miId, orden)
    if (resultado?.mensaje) aviso(resultado.mensaje)
  }

  return (
    <div className="oficina-layout">
      <section className="oficina-plano" aria-label={`Plano de la oficina de ${datos.proyecto.nombre}`}>
        <Escena3D actores={actores} posiciones={posiciones} resumen={resumen} onElegir={(a) => setSeleccionado(a.id)}
          onMueble={alMueble} interactivo={mio} recentrar={recentrar} diaLibre={diaLibre} />
        <button type="button" className="btn ghost oficina-recentrar" onClick={() => setRecentrar((n) => n + 1)}
          title="Volver a la vista completa">
          <LocateFixed size={16} /> Recentrar
        </button>
        <p className="oficina-ayuda">
          Arrastra para moverte · rueda o pellizco para acercar{mio && ' · clic en un mueble para llevar ahí a tu agente'}
          {mio && diaLibre && ' · clic en la pista para bailar'}
        </p>

        <TableroReuniones datos={datos} hora={hora} />
      </section>

      <div className="oficina-lateral">
        <section className="card oficina-tarjeta" aria-label="Mascotas">
          <h2>Mascotas</h2>
          <div className="oficina-mascotas">
            {actores.filter((a) => a.tipo === 'mascota').map((actor) => (
              <BotonLista key={actor.id} actor={actor} estado={estado(actor)} modo={resumen[actor.id]?.modo}
                onClick={() => setSeleccionado(actor.id)} />
            ))}
          </div>
        </section>
        <section className="card oficina-tarjeta oficina-integrantes" aria-label="Integrantes">
          <h2>Integrantes <small>{enLinea} de {personas.length} en línea</small></h2>
          <div className="oficina-lista">
            {personas.length === 0 && <p className="sub">Este proyecto todavía no tiene integrantes.</p>}
            {personas.map((actor) => (
              <BotonLista key={actor.id} actor={actor} estado={estado(actor)} globo={resumen[actor.id]?.globo}
                modo={resumen[actor.id]?.modo} onClick={() => setSeleccionado(actor.id)} />
            ))}
          </div>
        </section>
      </div>

      {actual && <FichaAgente actor={actual} estado={estado(actual)} onCerrar={() => setSeleccionado(null)} />}
    </div>
  )
}

// Botón «Reuniones de hoy» arriba a la izquierda del mapa: despliega la lista y el líder puede terminar cada una
function TableroReuniones({ datos, hora }) {
  const [abierto, setAbierto] = useState(false)
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const esLider = datos.integrantes.some((i) => i.id === usuario?.id && i.rol === 'lider')
  const terminar = useMutation({
    mutationFn: (id) => api(REUNION_TERMINAR(id), { metodo: 'POST' }),
    onSuccess: () => {
      aviso('Reunión terminada')
      cliente.invalidateQueries({ queryKey: ['agente', 'oficina', datos.proyecto.id] })
      cliente.invalidateQueries({ queryKey: ['reuniones'] })
    },
    onError: (e) => aviso(e.message),
  })
  const ahora = Date.now()
  const pendientes = datos.reuniones.filter((r) => !r.terminada && Date.parse(r.fin) > ahora).length
  return (
    <div className={`oficina-tablero oficina-tablero-reuniones${abierto ? ' abierto' : ''}`}>
      <button type="button" className="oficina-tablero-boton" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <CalendarClock size={15} aria-hidden="true" /> Reuniones de hoy
        {pendientes > 0 && <span className="oficina-contador">{pendientes}</span>}
        <ChevronDown size={14} aria-hidden="true" className="oficina-tablero-flecha" />
      </button>
      {abierto && (
        <div className="oficina-tablero-lista">
          {datos.reuniones.length === 0 ? <p className="sub">Sin reuniones hoy.</p> : datos.reuniones.map((r) => {
            const empezo = Date.parse(r.inicio) <= ahora
            return (
              <div key={r.id} className={`oficina-reunion${r.terminada ? ' terminada' : ''}`}>
                <b>{hora(r.inicio)}</b>
                <span>{r.titulo}<small>{r.modalidad === 'virtual' ? 'Virtual' : 'Presencial'} · {r.participantes.length} participantes</small></span>
                {r.terminada ? <span className="tag ok">Terminada</span>
                  : esLider && r.estado === 'aprobada' && empezo && (
                    <button type="button" className="btn ghost chico" disabled={terminar.isPending}
                      onClick={() => terminar.mutate(r.id)} title="Marcar que la reunión ya terminó">
                      <CheckCircle2 size={14} aria-hidden="true" /> Terminar
                    </button>
                  )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

const presencia = (actor) => (actor.enLinea ? 'En línea' : actor.stick ? 'Stick encendido' : 'Fuera de línea')

function BotonLista({ actor, estado, globo, modo, onClick }) {
  const persona = actor.tipo === 'persona'
  return (
    <button type="button" className="oficina-fila" onClick={onClick}>
      <span className="oficina-fila-avatar"><Avatar actor={actor} tamano={24} dormido={estado === 'Dormido'} /></span>
      <span className="oficina-fila-texto">
        <b>{actor.etiqueta ?? actor.nombre}</b>
        <small className={`oficina-fila-estado oficina-modo-${modo ?? 'automatico'}`}>
          {persona ? `${presencia(actor)} · ${estado}` : estado}
        </small>
        {globo && <small className="oficina-fila-globo">{globo}</small>}
      </span>
      {actor.lider && <span className="tag p">Líder</span>}
      {persona && <i className={`oficina-punto${actor.enLinea || actor.stick ? ' en-linea' : ''}`} aria-hidden="true" />}
    </button>
  )
}
