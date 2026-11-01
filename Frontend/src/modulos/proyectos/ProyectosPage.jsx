import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, CalendarDays, Folder, Pencil, Plus, Search, Wallet } from 'lucide-react'
import { useState } from 'react'
import { useSesion } from '../../auth/contexto'
import Encabezado from '../../componentes/Encabezado'
import EstadoContenido from '../../componentes/EstadoContenido'
import { api } from '../../conexion/cliente'
import '../../estilos/proyectos.css'
import { useProyectoActivo } from '../../layout/proyectoActivo'
import { fechaLarga } from '../../utilidades/formato'
import { PROYECTOS } from '../api'
import DetalleProyecto from './DetalleProyecto'
import FormProyecto from './FormProyecto'

const ESTADOS = { pendiente: 'Pendiente', en_proceso: 'En proceso', en_pausa: 'En pausa', completado: 'Completado', cancelado: 'Cancelado' }
const PRIORIDADES = { baja: 'Baja', media: 'Media', alta: 'Alta', urgente: 'Urgente' }
const dinero = (valor) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(valor)

export default function ProyectosPage() {
  const { usuario } = useSesion()
  const { setProyectoId } = useProyectoActivo()
  const cliente = useQueryClient()
  const consulta = useQuery({ queryKey: ['proyectos'], queryFn: () => api(PROYECTOS), retry: false })
  const [busqueda, setBusqueda] = useState('')
  const [estado, setEstado] = useState('')
  const [verArchivados, setVerArchivados] = useState(false)
  const [formulario, setFormulario] = useState(null)
  const [detalle, setDetalle] = useState(null)
  const proyectos = consulta.data ?? []
  const seleccionado = proyectos.find((p) => p.id === detalle)
  const visibles = proyectos.filter((p) => (verArchivados || !p.archivado) && (!estado || p.estado === estado) && p.nombre.toLocaleLowerCase('es').includes(busqueda.toLocaleLowerCase('es')))
  return <>
    <Encabezado titulo="Proyectos" sub="Objetivos, fechas y recursos del equipo.">{usuario.rol === 'lider' && <button className="btn" onClick={() => setFormulario({})}><Plus size={17} /> Nuevo proyecto</button>}</Encabezado>
    <div className="proyectos-filtros">
      <label className="proyectos-busqueda"><span className="oculto">Buscar proyectos</span><Search size={18} aria-hidden="true" /><input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre…" /></label>
      <label className="proyectos-estado"><span>Estado</span><select value={estado} onChange={(e) => setEstado(e.target.value)}><option value="">Todos los estados</option>{Object.entries(ESTADOS).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}</select></label>
      <label className="control-check"><input type="checkbox" checked={verArchivados} onChange={(e) => setVerArchivados(e.target.checked)} /> Incluir archivados</label>
    </div>
    {consulta.isPending ? <EstadoContenido cargando titulo="Cargando proyectos" /> : consulta.isError ? <EstadoContenido error titulo="No pudimos cargar los proyectos" descripcion={consulta.error.message}><button className="btn ghost" onClick={() => consulta.refetch()}>Reintentar</button></EstadoContenido> : <>
      {!visibles.length && <EstadoContenido titulo={proyectos.length ? 'No hay proyectos con estos filtros' : 'Todavía no hay proyectos'} descripcion={proyectos.length ? 'Prueba otro nombre, cambia el estado o incluye los proyectos archivados.' : usuario.rol === 'lider' ? 'Crea tu primer proyecto para organizar objetivos, fechas y archivos del equipo.' : 'Tus proyectos aparecerán aquí cuando te agreguen a un equipo.'}>
        {!proyectos.length && usuario.rol === 'lider' && <button className="btn" onClick={() => setFormulario({})}>Crear mi primer proyecto</button>}
      </EstadoContenido>}
      <div className="proyectos-cards">
        {visibles.map((p) => <article className="proyecto-card" key={p.id}>
          <div className="proyecto-card-cab"><div className="proyecto-icono"><Folder size={23} aria-hidden="true" /></div><div className="proyecto-etiquetas">
            <div className={`proyecto-etiqueta estado-${p.estado}`}><span aria-hidden="true" />{ESTADOS[p.estado]}</div>
            <div className={`proyecto-etiqueta prioridad-${p.prioridad}`}>Prioridad {PRIORIDADES[p.prioridad]}</div>
          </div></div>
          <h2>{p.nombre}</h2>
          <dl className="proyecto-datos">
            <div><CalendarDays size={17} aria-hidden="true" /><div><dt>Fecha de creación</dt><dd>{fechaLarga(p.fecha_inicio)}</dd></div></div>
            <div><CalendarDays size={17} aria-hidden="true" /><div><dt>Fin estimado</dt><dd>{p.fecha_fin ? fechaLarga(p.fecha_fin) : 'Sin fecha definida'}</dd></div></div>
            <div><Wallet size={17} aria-hidden="true" /><div><dt>Presupuesto</dt><dd>{dinero(p.presupuesto)}</dd></div></div>
          </dl>
          <div className="proyecto-card-pie">
            <button className="proyecto-abrir" onClick={() => { setProyectoId(p.id); setDetalle(p.id) }}>Ver proyecto <ArrowUpRight size={17} /></button>
            {usuario.rol === 'lider' && <button className="proyecto-editar" aria-label={`Editar ${p.nombre}`} title="Editar proyecto" onClick={() => setFormulario(p)}><Pencil size={17} /></button>}
          </div>
        </article>)}
      </div>
    </>}
    {formulario && <FormProyecto key={formulario.id ?? 'nuevo'} proyecto={formulario} onCerrar={() => setFormulario(null)} onGuardado={(p) => {
      cliente.setQueryData(['proyectos'], (anteriores = []) => [...anteriores.filter((item) => item.id !== p.id), p].sort((a, b) => a.id - b.id))
      setProyectoId(p.id)
      setFormulario(null)
    }} />}
    {seleccionado && <DetalleProyecto proyecto={seleccionado} onCerrar={() => setDetalle(null)}
      onEditar={usuario.rol === 'lider' ? () => { setDetalle(null); setFormulario(seleccionado) } : undefined} />}
  </>
}
