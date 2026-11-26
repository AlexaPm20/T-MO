import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { LocateFixed } from 'lucide-react'

import { api } from '../../conexion/cliente'
import { AGENTE_OFICINA_EVENTOS, AGENTE_OFICINA_EVENTOS_TOKEN, AGENTE_OFICINA_PROYECTO, PREFIJO_API } from '../api'
import Esqueleto from '../../componentes/Esqueleto'
import FichaAgente from './FichaAgente'
import PixelSprite from './PixelSprite'
import Escena3D from './Escena3D'
import { crearActores } from './datos'
import { useMovimiento } from './motor'
import './oficina.css'

const CADA = 10 * 1000

// Oficina de un proyecto: un agente por integrante y las mascotas. El proyecto se elige en la barra superior de
// AgentePage; esta vista solo consulta el proyecto activo y mantiene el flujo de eventos en vivo.
export default function OficinaAgente({ proyectoId, proyectos = [], desfase = 0, cargandoLista = false, errorLista = null }) {
  const [eventos, setEventos] = useState({ proyecto: null, mapa: {} })
  const [conectado, setConectado] = useState(false)

  const { data, error } = useQuery({
    queryKey: ['agente', 'oficina', proyectoId], queryFn: () => api(AGENTE_OFICINA_PROYECTO(proyectoId)),
    enabled: !!proyectoId, refetchInterval: conectado ? CADA : 3 * 1000, placeholderData: (previo) => previo,
  })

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

  if (cargandoLista) return <Esqueleto forma="tarjetas" etiqueta="Preparando la oficina" />
  if (errorLista) return <div className="card error">{errorLista.message}</div>
  if (!proyectos.length) return <div className="card vacio">Aún no perteneces a ningún proyecto.</div>

  return (
    <div className="oficina">
      {error && <div className="card error">{error.message}</div>}
      {data ? <Plano key={data.proyecto.id} datos={data} desfase={desfase}
        eventos={eventos.proyecto === data.proyecto.id ? eventos.mapa : {}} />
        : <Esqueleto forma="tarjetas" etiqueta="Abriendo la oficina del proyecto" />}
    </div>
  )
}

// Junta a cada agente lo que está pasando con su persona: presencia, pendientes, reuniones de hoy (con su silla en
// la sala de juntas), su petición más reciente y el último evento en vivo del agente.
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
      ...actor, datos: persona, enLinea: persona.en_linea, ocupado: persona.actividades_en_curso > 0,
      alerta: persona.actividades_vencidas > 0 || persona.incidentes_abiertos > 0,
      reuniones: reuniones.filter((r) => r.participantes.includes(actor.usuario))
        .map((r) => ({ ...r, asiento: r.participantes.indexOf(actor.usuario) })),
      peticion: peticion && { ...peticion, fecha: Date.parse(peticion.fecha) },
      evento: eventos[actor.usuario] ?? null,
    }
  })
}

function Plano({ datos, desfase, eventos = {} }) {
  const actores = useMemo(() => conEventos(datos, eventos), [datos, eventos])
  const { posiciones, resumen } = useMovimiento(actores, desfase)
  const [seleccionado, setSeleccionado] = useState(null)
  const [recentrar, setRecentrar] = useState(0)
  const estado = (actor) => resumen[actor.id]?.estado ?? (actor.tipo === 'persona' ? 'Trabajando' : 'Descansando')
  const actual = seleccionado && actores.find((a) => a.id === seleccionado)
  const personas = actores.filter((a) => a.tipo === 'persona')
  const enLinea = personas.filter((a) => a.enLinea).length
  const hora = (texto) => new Date(texto).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })

  return (
    <div className="oficina-layout">
      <section className="oficina-plano" aria-label={`Plano de la oficina de ${datos.proyecto.nombre}`}>
        <Escena3D actores={actores} posiciones={posiciones} resumen={resumen} onElegir={(a) => setSeleccionado(a.id)}
          recentrar={recentrar} />
        <button type="button" className="btn ghost oficina-recentrar" onClick={() => setRecentrar((n) => n + 1)}
          title="Volver a la vista completa">
          <LocateFixed size={16} /> Recentrar
        </button>
        <p className="oficina-ayuda">Arrastra para moverte · rueda o pellizco para acercar</p>

        <aside className="oficina-tablero oficina-tablero-reuniones" aria-label="Reuniones de hoy">
          <h3>Reuniones de hoy</h3>
          {datos.reuniones.length === 0 ? <p className="sub">Sin reuniones hoy.</p> : datos.reuniones.map((r) => (
            <div key={r.id} className="oficina-reunion">
              <b>{hora(r.inicio)}</b>
              <span>{r.titulo}<small>{r.modalidad === 'virtual' ? 'Virtual' : 'Presencial'} · {r.participantes.length} participantes</small></span>
            </div>
          ))}
        </aside>
        <aside className="oficina-tablero oficina-tablero-mascotas" aria-label="Mascotas">
          <h3>Mascotas</h3>
          {actores.filter((a) => a.tipo === 'mascota').map((actor) => (
            <BotonLista key={actor.id} actor={actor} estado={estado(actor)} onClick={() => setSeleccionado(actor.id)} />
          ))}
        </aside>
      </section>

      <div className="card oficina-lateral">
        <section>
          <h2>Integrantes <small>{enLinea} de {personas.length} en línea</small></h2>
          {personas.length === 0 && <p className="sub">Este proyecto todavía no tiene integrantes.</p>}
          {personas.map((actor) => (
            <BotonLista key={actor.id} actor={actor} estado={estado(actor)} globo={resumen[actor.id]?.globo}
              onClick={() => setSeleccionado(actor.id)} />
          ))}
        </section>
      </div>

      {actual && <FichaAgente actor={actual} estado={estado(actual)} onCerrar={() => setSeleccionado(null)} />}
    </div>
  )
}

function BotonLista({ actor, estado, globo, onClick }) {
  const persona = actor.tipo === 'persona'
  return (
    <button type="button" className="oficina-fila" onClick={onClick}>
      <span className="oficina-fila-avatar"><PixelSprite actor={actor} tamano={18} /></span>
      <span className="oficina-fila-texto">
        <b>{actor.etiqueta ?? actor.nombre}</b>
        <small>{persona ? (actor.enLinea ? 'En línea' : 'Fuera de línea') : actor.especie} · {estado}</small>
        {globo && <small className="oficina-fila-globo">{globo}</small>}
      </span>
      {persona && <i className={`oficina-punto${actor.enLinea ? ' en-linea' : ''}`} aria-hidden="true" />}
      {actor.lider && <span className="tag p">Líder</span>}
    </button>
  )
}
