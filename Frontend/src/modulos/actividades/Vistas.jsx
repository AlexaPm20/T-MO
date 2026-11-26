// Librerías
import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, CalendarDays } from 'lucide-react'

// Componentes
import Avatar from '../../componentes/Avatar'
import EstadoContenido from '../../componentes/EstadoContenido'
import { clasePresencia, useCruce, useListaPresente } from '../presenciaLista'
import { avance, CLASE_PRIORIDAD, dia, vencida } from './comun'

// Utilidades
import { ESTADOS_ACTIVIDAD, fechaCorta, hoyIso, PRIORIDADES } from '../../utilidades/formato'

const CLASE_ESTADO = { pendiente: '', en_proceso: 'p', terminada: 'ok' }
const ORDEN_PRIORIDAD = { urgente: 0, alta: 1, media: 2, baja: 3 }
const ORDEN_ESTADO = { pendiente: 0, en_proceso: 1, terminada: 2 }

// Barra de avance con su porcentaje; en rojo si la actividad ya venció
export function BarraAvance({ actividad, valor = avance(actividad) }) {
  const atrasada = actividad && vencida(actividad)
  return (
    <span className={`medidor-avance${atrasada ? ' atrasada' : ''}`} title={atrasada ? 'Vencida' : 'Avance estimado'}>
      <span className="medidor-barra"><i style={{ '--ancho': `${valor}%` }} /></span><b>{valor}%</b>
    </span>
  )
}

// Vista de lista: tabla que se ordena al pulsar cada encabezado
export function VistaLista({ actividades, nombre, area, onAbrir }) {
  const [orden, setOrden] = useState({ campo: 'fecha_limite', asc: true })
  const columnas = [
    ['titulo', 'Actividad', (a) => a.titulo.toLowerCase()],
    ['responsable', 'Responsable', (a) => nombre(a.responsable).toLowerCase()],
    ['estado', 'Estado', (a) => ORDEN_ESTADO[a.estado]],
    ['prioridad', 'Prioridad', (a) => ORDEN_PRIORIDAD[a.prioridad]],
    ['fecha_inicio', 'Inicio', (a) => a.fecha_inicio],
    ['fecha_limite', 'Límite', (a) => a.fecha_limite],
    ['avance', 'Avance', (a) => avance(a)],
  ]
  const clave = columnas.find(([c]) => c === orden.campo)[2]
  const filas = [...actividades].sort((x, y) => {
    const [a, b] = [clave(x), clave(y)]
    return (a < b ? -1 : a > b ? 1 : 0) * (orden.asc ? 1 : -1)
  })
  const ordenar = (campo) => setOrden((o) => ({ campo, asc: o.campo === campo ? !o.asc : true }))
  const presentes = useListaPresente(filas)
  const cruce = useCruce(`${orden.campo}-${orden.asc}`) // al reordenar, las filas aparecen en su nuevo orden

  if (!presentes.length) return <EstadoContenido compacto className="aparece" titulo="No hay actividades para mostrar."
    descripcion="Cambia los filtros o crea una nueva actividad." />
  return (
    <div className="card vista-actividades vista-lista">
      <table>
        <thead>
          <tr>
            {columnas.map(([campo, etiqueta]) => (
              <th key={campo} aria-sort={orden.campo === campo ? (orden.asc ? 'ascending' : 'descending') : undefined}>
                <button className="orden" onClick={() => ordenar(campo)}>
                  {etiqueta}
                  {orden.campo === campo && (orden.asc ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cruce || undefined}>
          {presentes.map((p) => {
            const a = p.item
            const funcion = area(a.funcion)
            return (
              <tr key={p.clave} className={`clic${clasePresencia(p)}`} onClick={() => onAbrir(a.id)}>
                <td>
                  <button className="lista-titulo" onClick={(e) => { e.stopPropagation(); onAbrir(a.id) }}>{a.titulo}</button>
                  {funcion && <span className="area-etiqueta"><i style={{ '--color': funcion.color }} />{funcion.nombre}</span>}
                </td>
                <td><span className="row lista-persona"><Avatar nombre={nombre(a.responsable)} />{nombre(a.responsable)}</span></td>
                <td><span className={`tag ${CLASE_ESTADO[a.estado]}`}>{ESTADOS_ACTIVIDAD[a.estado]}</span></td>
                <td><span className={`tag ${CLASE_PRIORIDAD[a.prioridad]}`}>{PRIORIDADES[a.prioridad].etiqueta}</span></td>
                <td className="lista-fecha">{fechaCorta(a.fecha_inicio)}</td>
                <td className={`lista-fecha${vencida(a) ? ' pill-bad' : ''}`}>{fechaCorta(a.fecha_limite)}</td>
                <td><BarraAvance actividad={a} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// Vista por responsable: una tarjeta por integrante con su carga, su avance y sus actividades
export function VistaResponsables({ actividades, miembros, onAbrir }) {
  const grupos = useMemo(() => {
    const porPersona = new Map(miembros.lista.map((m) => [m.id, []]))
    for (const a of actividades) {
      if (!porPersona.has(a.responsable)) porPersona.set(a.responsable, [])
      porPersona.get(a.responsable).push(a)
    }
    return [...porPersona.entries()]
      .map(([id, lista]) => ({ id, nombre: miembros.nombre(id), lista: lista.sort((x, y) => x.fecha_limite.localeCompare(y.fecha_limite)) }))
      .filter((g) => g.lista.length)
      .sort((x, y) => y.lista.length - x.lista.length || x.nombre.localeCompare(y.nombre))
  }, [actividades, miembros])
  const presentes = useListaPresente(grupos)

  if (!presentes.length) return <EstadoContenido compacto className="aparece" titulo="No hay actividades para mostrar."
    descripcion="Cambia los filtros o crea una nueva actividad." />
  return (
    <div className="vista-actividades vista-responsables">
      {presentes.map(({ item: g, clave, ...p }) => {
        const cuenta = (estado) => g.lista.filter((a) => a.estado === estado).length
        const promedio = g.lista.length ? Math.round(g.lista.reduce((s, a) => s + avance(a), 0) / g.lista.length) : 0
        const atrasadas = g.lista.filter(vencida).length
        return (
          <section className={`card responsable-tarjeta${clasePresencia(p)}`} key={clave} aria-label={g.nombre}>
            <div className="row responsable-cab">
              <Avatar nombre={g.nombre} />
              <div className="flex1">
                <strong>{g.nombre}</strong>
                <span className="sub">{g.lista.length} {g.lista.length === 1 ? 'actividad' : 'actividades'}
                  {atrasadas > 0 && <span className="pill-bad">, {atrasadas} vencida{atrasadas > 1 ? 's' : ''}</span>}</span>
              </div>
            </div>
            <BarraAvance valor={promedio} />
            <div className="row responsable-estados">
              {Object.entries(ESTADOS_ACTIVIDAD).map(([estado, etiqueta]) => (
                <span key={estado} className={`tag ${CLASE_ESTADO[estado]}`}>{etiqueta}: {cuenta(estado)}</span>
              ))}
            </div>
            <ListaResponsable lista={g.lista} onAbrir={onAbrir} />
          </section>
        )
      })}
    </div>
  )
}

// Actividades de un integrante dentro de su tarjeta: las que se agregan o se van entran y salen
function ListaResponsable({ lista, onAbrir }) {
  const presentes = useListaPresente(lista)
  return (
    <ul className="responsable-lista">
      {presentes.map(({ item: a, clave, ...p }) => (
        <li key={clave} className={clasePresencia(p).trim() || undefined}>
          <button onClick={() => onAbrir(a.id)}>
            <i className={`punto-estado ${a.estado}`} aria-label={ESTADOS_ACTIVIDAD[a.estado]} />
            <span className="flex1">{a.titulo}</span>
            <span className={`row tarjeta-meta${vencida(a) ? ' pill-bad' : ''}`}><CalendarDays size={13} aria-hidden="true" />{fechaCorta(a.fecha_limite)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

// Vista de cronograma: una barra por actividad del inicio a la fecha límite, con su avance dentro y una línea en «hoy»
export function VistaCronograma({ actividades, nombre, area, onAbrir }) {
  const hoy = dia(hoyIso())
  const filas = useMemo(() => [...actividades].sort((x, y) => x.fecha_inicio.localeCompare(y.fecha_inicio)
    || x.fecha_limite.localeCompare(y.fecha_limite)), [actividades])
  const presentes = useListaPresente(filas)
  if (!filas.length) return <EstadoContenido compacto className="aparece" titulo="No hay actividades para mostrar."
    descripcion="Cambia los filtros o crea una nueva actividad." />

  // Rango: de la primera fecha de inicio a la última fecha límite, con hoy incluido y un día de margen
  const desde = Math.min(hoy, ...filas.map((a) => dia(a.fecha_inicio))) - 1
  const hasta = Math.max(hoy, ...filas.map((a) => dia(a.fecha_limite))) + 1
  const total = hasta - desde + 1
  const pos = (d) => `${((d - desde) / total) * 100}%`
  // Marcas: cada día si el rango es corto, cada semana (lunes) si es mediano, cada mes si es largo
  const marcas = []
  for (let d = desde; d <= hasta; d++) {
    const fecha = new Date(d * 864e5)
    const lunes = fecha.getUTCDay() === 1
    if (total <= 21 || (total <= 120 && lunes) || (total > 120 && fecha.getUTCDate() === 1)) {
      marcas.push({ d, texto: total > 120
        ? fecha.toLocaleDateString('es-MX', { month: 'short', year: '2-digit', timeZone: 'UTC' })
        : fecha.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }) })
    }
  }

  return (
    <div className="card vista-actividades vista-cronograma">
      <div className="crono">
        <div className="crono-fila crono-cab">
          <span className="crono-nombre">Actividad</span>
          <div className="crono-pista">
            {marcas.map((m) => <span key={m.d} className="crono-marca" style={{ '--x': pos(m.d) }}>{m.texto}</span>)}
          </div>
        </div>
        <div className="crono-cuerpo">
          <i className="crono-hoy" style={{ '--x': `calc(var(--crono-nombre) + (100% - var(--crono-nombre)) * ${(hoy - desde + 0.5) / total})` }}
            title="Hoy" />
          {presentes.map(({ item: a, clave, ...p }) => {
            const inicio = dia(a.fecha_inicio)
            const fin = dia(a.fecha_limite) + 1
            const funcion = area(a.funcion)
            const valor = avance(a)
            return (
              <div className={`crono-fila${clasePresencia(p)}`} key={clave}>
                <button className="crono-nombre" onClick={() => onAbrir(a.id)} title={a.titulo}>
                  <strong>{a.titulo}</strong>
                  <span className="sub">{nombre(a.responsable)}</span>
                </button>
                <div className="crono-pista">
                  {marcas.map((m) => <i key={m.d} className="crono-linea" style={{ '--x': pos(m.d) }} />)}
                  <button className={`crono-barra ${a.estado}${vencida(a) ? ' atrasada' : ''}`}
                    style={{ '--x': pos(inicio), '--ancho': `${((fin - inicio) / total) * 100}%`, '--area': funcion?.color ?? 'var(--p)' }}
                    onClick={() => onAbrir(a.id)}
                    title={`${a.titulo}, ${fechaCorta(a.fecha_inicio)} a ${fechaCorta(a.fecha_limite)}, ${valor}%`}
                    aria-label={`${a.titulo}, del ${fechaCorta(a.fecha_inicio)} al ${fechaCorta(a.fecha_limite)}, avance ${valor}%`}>
                    <i style={{ '--ancho': `${valor}%` }} /><b>{valor}%</b>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <p className="sub crono-nota">El avance es una estimación: pendiente 0 %, terminada 100 % y en proceso según el tiempo transcurrido.</p>
    </div>
  )
}
