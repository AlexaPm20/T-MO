// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, CalendarDays, CircleCheck, Eye, LogOut, Pencil, Plus, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { INVITACIONES, PROYECTO_COLABORADOR } from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import { aviso } from '../../componentes/aviso'
import BarraFiltros, { Alternar, Busqueda, Interruptor } from '../../componentes/BarraFiltros'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import EstadoContenido from '../../componentes/EstadoContenido'

// Utilidades
import { ESTADOS_PROYECTO, fechaLarga, moneda, PRIORIDADES, ROLES_PROYECTO } from '../../utilidades/formato'

// Archivos del módulo
import DetalleProyecto from './DetalleProyecto'
import FormProyecto from './FormProyecto'
import Selector from '../../componentes/Selector'
import Esqueleto from '../../componentes/Esqueleto'
import { clasePresencia, useListaPresente } from '../presenciaLista'

const FILTROS = [['', 'Todos'], ['lider', 'Lidero'], ['miembro', 'Soy miembro']]

// Mis proyectos: en cada uno soy líder o miembro; cualquiera puede crear uno nuevo
export default function ProyectosPage() {
  const cliente = useQueryClient()
  const { usuario } = useSesion()
  const { proyectos, proyecto: activo, setProyectoId, cargando } = useProyectoActivo()
  const { data: invitaciones = [] } = useQuery({ queryKey: ['invitaciones'], queryFn: () => api(INVITACIONES) })
  const [rol, setRol] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [estado, setEstado] = useState('')
  const [verArchivados, setVerArchivados] = useState(false)
  const [formulario, setFormulario] = useState(null)
  const [detalle, setDetalle] = useState(null)
  const seleccionado = proyectos.find((p) => p.id === detalle)
  const visibles = proyectos.filter((p) => (verArchivados || !p.archivado) && (!rol || p.mi_rol === rol) && (!estado || p.estado === estado)
    && p.nombre.toLocaleLowerCase('es').includes(busqueda.toLocaleLowerCase('es')))
  const tarjetas = useListaPresente(visibles)

  const salir = useMutation({
    mutationFn: (p) => api(PROYECTO_COLABORADOR(p.id, usuario.id), { metodo: 'DELETE' }),
    onSuccess: (_, p) => {
      cliente.invalidateQueries({ queryKey: ['bootstrap'] })
      aviso(`Le pedimos al líder de «${p.nombre}» que apruebe tu salida; te avisaremos cuando responda`)
    },
    onError: (e) => aviso(e.message),
  })

  const seleccionar = (p) => {
    setProyectoId(p.id)
    aviso(`Proyecto seleccionado: «${p.nombre}»`)
  }
  const confirmarSalida = async (p) => {
    if (await confirmar({ titulo: 'Salir del proyecto', mensaje: `¿Pedir tu salida de «${p.nombre}»? El líder debe aprobarla; mientras tanto sigues en el proyecto. Para volver necesitarás otra invitación.`,
      aceptar: 'Pedir salida', peligro: true })) salir.mutate(p)
  }

  return <>
    <Encabezado titulo="Proyectos" sub="Los proyectos de los que eres parte; en cada uno eres líder o miembro">
      <button className="btn" onClick={() => setFormulario({})}><Plus size={16} /> Nuevo proyecto</button>
    </Encabezado>

    {invitaciones.length > 0 && (
      <div className="card aviso-invitaciones aparece">
        <span>Tienes {invitaciones.length === 1 ? 'una invitación pendiente' : `${invitaciones.length} invitaciones pendientes`}
          {' '}a {invitaciones.map((i, n) => <span key={i.id ?? n}>{n ? ', ' : ''}<b className="resalte">{i.proyecto_nombre}</b></span>)}.</span>
        <Link className="btn sec" to="/invitaciones">Ver invitaciones</Link>
      </div>
    )}

    <BarraFiltros etiqueta="Filtros de proyectos" derecha={<>
      <Busqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por nombre…" etiqueta="Buscar proyectos" />
      <Alternar activo={verArchivados} onCambio={setVerArchivados} icono={Archive} etiqueta="Archivados" />
    </>}>
      <Interruptor etiqueta="Rol" valor={rol} onCambio={setRol}
        opciones={FILTROS.map(([clave, etiqueta]) => ({ valor: clave, etiqueta }))} />
      <Selector className="chico" value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
        <option value="">Todos los estados</option>
        {Object.entries(ESTADOS_PROYECTO).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
      </Selector>
    </BarraFiltros>

    {cargando ? <Esqueleto forma="tarjetas" etiqueta="Cargando proyectos" /> : <>
      {!tarjetas.length && <EstadoContenido className="aparece" titulo={proyectos.length ? 'No hay proyectos con estos filtros' : 'Aún no eres parte de ningún proyecto'}
        descripcion={proyectos.length ? 'Prueba otro nombre, cambia el rol o el estado, o incluye los proyectos archivados.' : 'Crea uno con el botón Nuevo proyecto o acepta una invitación de tu equipo.'} />}
      <div className="proyectos-cards mod-mosaicos">
        {tarjetas.map(({ item: p, clave, ...presencia }) => <article className={`proyecto-card${p.id === activo?.id ? ' activo' : ''}${clasePresencia(presencia)}`} key={clave}>
          <div className="proyecto-card-cab"><div className="proyecto-etiquetas">
            <div className={`proyecto-etiqueta rol-${p.mi_rol}`}>{ROLES_PROYECTO[p.mi_rol]}</div>
            <div className={`proyecto-etiqueta estado-${p.estado}`}><span aria-hidden="true" />{ESTADOS_PROYECTO[p.estado]}</div>
            <div className={`proyecto-etiqueta prioridad-${p.prioridad}`}>Prioridad {PRIORIDADES[p.prioridad]?.etiqueta}</div>
            {p.archivado && <div className="proyecto-etiqueta estado-pendiente">Archivado</div>}
          </div></div>
          <h2>{p.nombre}</h2>
          <dl className="proyecto-datos">
            <div><CalendarDays size={17} aria-hidden="true" /><div><dt>Fecha de creación</dt><dd>{fechaLarga(p.fecha_inicio)}</dd></div></div>
            <div><CalendarDays size={17} aria-hidden="true" /><div><dt>Fin estimado</dt><dd>{p.fecha_fin ? fechaLarga(p.fecha_fin) : 'Sin fecha definida'}</dd></div></div>
            <div><Wallet size={17} aria-hidden="true" /><div><dt>Presupuesto</dt><dd>{moneda(p.presupuesto)}</dd></div></div>
          </dl>
          <div className="proyecto-card-pie">
            {/* El proyecto seleccionado es con el que trabajan el resto de los módulos */}
            <button className="proyecto-seleccionar" aria-pressed={p.id === activo?.id} disabled={p.id === activo?.id} onClick={() => seleccionar(p)}>
              {p.id === activo?.id ? <><CircleCheck size={16} /> Seleccionado</> : 'Seleccionar'}
            </button>
            <div className="proyecto-card-acciones">
              <button className="proyecto-editar" aria-label={`Ver ${p.nombre}`} title="Ver proyecto" onClick={() => setDetalle(p.id)}><Eye size={17} /></button>
              {p.mi_rol === 'lider'
                ? <button className="proyecto-editar" aria-label={`Editar ${p.nombre}`} title="Editar proyecto" onClick={() => setFormulario(p)}><Pencil size={16} /></button>
                : p.salida_pendiente ? <span className="tag warn" title="El líder aún no aprueba tu salida">Salida pendiente</span>
                  : <button className="proyecto-editar" aria-label={`Salir de ${p.nombre}`} title="Pedir salir del proyecto" disabled={salir.isPending} onClick={() => confirmarSalida(p)}><LogOut size={17} /></button>}
            </div>
          </div>
        </article>)}
      </div>
    </>}

    {formulario && <FormProyecto key={formulario.id ?? 'nuevo'} proyecto={formulario} onCerrar={() => setFormulario(null)} onGuardado={(p) => {
      setProyectoId(p.id)
      setFormulario(null)
    }} />}
    {seleccionado && <DetalleProyecto proyecto={seleccionado} onCerrar={() => setDetalle(null)}
      onEditar={seleccionado.mi_rol === 'lider' ? () => { setDetalle(null); setFormulario(seleccionado) } : undefined} />}
  </>
}
