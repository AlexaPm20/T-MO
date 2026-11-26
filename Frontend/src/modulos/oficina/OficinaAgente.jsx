import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { api } from '../../conexion/cliente'
import { AGENTE_OFICINA } from '../api'
import Esqueleto from '../../componentes/Esqueleto'
import FichaAgente from './FichaAgente'
import PixelSprite from './PixelSprite'
import { crearActores, EQUIPO_POR_DEPARTAMENTO, ZONAS } from './datos'
import { useMovimiento } from './motor'
import './oficina.css'

export default function OficinaAgente() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['agente', 'oficina'], queryFn: () => api(AGENTE_OFICINA), staleTime: 10 * 60 * 1000,
  })
  const usuarios = useMemo(() => data?.usuarios ?? [], [data])
  const actores = useMemo(() => crearActores(usuarios), [usuarios])
  const posiciones = useMovimiento(actores)
  const [seleccionado, setSeleccionado] = useState(null)
  const estado = (actor) => posiciones[actor.id]?.estado ?? (actor.tipo === 'especialista' ? 'Trabajando' : 'Descansando')
  const elegir = (actor) => setSeleccionado(actor)

  if (isLoading) return <Esqueleto forma="tarjetas" etiqueta="Preparando la oficina" />
  if (error) return <div className="card error">{error.message}</div>

  return (
    <div className="oficina">
      <div className="oficina-presentacion">
        <p className="sub">El equipo de T&apos;MO en un solo lugar. Haz clic en un agente para ver su ficha.</p>
        <span className="tag ok">Sin consumo de IA</span>
      </div>

      <div className="oficina-layout">
        <section className="oficina-plano" aria-label="Plano de la oficina virtual">
          {ZONAS.map((zona) => (
            <div key={zona.id} className={`oficina-zona oficina-zona-${zona.id}`}
              style={{ left: `${zona.x}%`, top: `${zona.y}%`, width: `${zona.w}%`, height: `${zona.h}%`, '--zona-color': zona.color }}>
              <span className="oficina-zona-nombre">{zona.nombre}</span>
            </div>
          ))}

          {actores.map((actor) => {
            const posicion = posiciones[actor.id] ?? actor
            const esPersonal = actor.tipo === 'personal'
            const esLider = actor.lider
            return (
              <button key={actor.id} type="button"
                className={`oficina-actor oficina-actor-${actor.tipo}${esLider ? ' es-lider' : ''}`}
                style={{ left: `${posicion.x}%`, top: `${posicion.y}%` }}
                onClick={() => elegir(actor)} aria-label={`${actor.nombre}: ${estado(actor)}`}
                title={`${actor.nombre} · ${estado(actor)}`}>
                <span className="oficina-actor-sprite"><PixelSprite actor={actor} tamano={esPersonal ? 22 : 26} /></span>
                <span className="oficina-actor-nombre">{actor.nombre}</span>
                {esLider && <span className="oficina-actor-lider" aria-label="Líder de departamento">★</span>}
              </button>
            )
          })}
          <div className="oficina-mueble oficina-futbolito" aria-hidden="true"><i /><b>Futbolito</b></div>
          <div className="oficina-mueble oficina-sofa" aria-hidden="true"><i /><b>Sillones</b></div>
          <div className="oficina-mueble oficina-lectura" aria-hidden="true"><i /><b>Lectura</b></div>
          <div className="oficina-mueble oficina-cafe" aria-hidden="true"><i /><b>Café</b></div>
        </section>

        <aside className="oficina-lateral">
          <section>
            <h2>Departamentos</h2>
            {EQUIPO_POR_DEPARTAMENTO.map((departamento) => (
              <div key={departamento.id} className="oficina-grupo">
                <p className="oficina-grupo-titulo">{departamento.nombre}</p>
                {departamento.integrantes.map((actor) => (
                  <BotonLista key={actor.id} actor={actor} estado={estado(actor)} onClick={() => elegir(actor)} />
                ))}
              </div>
            ))}
          </section>
          <section>
            <h2>Agentes personales</h2>
            {actores.filter((a) => a.tipo === 'personal').map((actor) => (
              <BotonLista key={actor.id} actor={actor} estado={estado(actor)} onClick={() => elegir(actor)} />
            ))}
          </section>
          <section>
            <h2>Ambiente</h2>
            {actores.filter((a) => a.tipo === 'npc' || a.tipo === 'mascota').map((actor) => (
              <BotonLista key={actor.id} actor={actor} estado={estado(actor)} onClick={() => elegir(actor)} />
            ))}
          </section>
        </aside>
      </div>

      {seleccionado && <FichaAgente actor={seleccionado} estado={estado(seleccionado)} onCerrar={() => setSeleccionado(null)} />}
    </div>
  )
}

function BotonLista({ actor, estado, onClick }) {
  return (
    <button type="button" className="oficina-fila" onClick={onClick}>
      <span className="oficina-fila-avatar"><PixelSprite actor={actor} tamano={18} /></span>
      <span className="oficina-fila-texto"><b>{actor.nombre}</b><small>{actor.especialidad ?? actor.rol ?? actor.especie ?? 'Agente'} · {estado}</small></span>
      {actor.lider && <span className="tag p">Líder</span>}
    </button>
  )
}
