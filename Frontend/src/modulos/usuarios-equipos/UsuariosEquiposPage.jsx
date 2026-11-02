// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useEquipos, useFunciones } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import {
  EQUIPO, EQUIPO_INTEGRANTE, EQUIPO_INTEGRANTES, EQUIPOS, FUNCION, FUNCIONES, PROYECTO_COLABORADOR, PROYECTO_COLABORADORES,
  PROYECTO_INVITACION, PROYECTO_INVITACIONES,
} from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'

// Utilidades
import { fechaCorta, ROLES_PROYECTO } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const COLORES = ['#244CA5', '#5A2D7C', '#2A8A68', '#B97612', '#21306D', '#B3413A']

// Personas del proyecto activo con su área y su equipo, áreas de trabajo e invitaciones (el líder administra)
export default function UsuariosEquiposPage() {
  const cliente = useQueryClient()
  const { usuario } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const esLider = rol === 'lider'
  const id = proyecto?.id
  const areas = useFunciones(id)
  const equipos = useEquipos(id)
  const [gestionEquipos, setGestionEquipos] = useState(false)
  const [filtroEquipo, setFiltroEquipo] = useState('')
  const [filtroArea, setFiltroArea] = useState('')
  const refrescar = () => {
    for (const clave of ['colaboradores', 'invitaciones-proyecto', 'miembros', 'funciones', 'equipos']) {
      cliente.invalidateQueries({ queryKey: [clave, id] })
    }
  }
  const { data: personas = [], isLoading, error } = useQuery({
    queryKey: ['colaboradores', id], queryFn: () => api(PROYECTO_COLABORADORES(id)), enabled: !!id,
  })
  const { data: pendientes = [] } = useQuery({
    queryKey: ['invitaciones-proyecto', id], queryFn: () => api(PROYECTO_INVITACIONES(id)), enabled: !!id && esLider,
  })

  const cambiarArea = useMutation({
    mutationFn: ({ persona, funcion }) => api(PROYECTO_COLABORADOR(id, persona.usuario), { metodo: 'PATCH', datos: { funcion } }),
    onSuccess: (p) => { refrescar(); aviso(`${p.nombre} ahora está en ${areas.find((a) => a.id === p.funcion)?.nombre}`) },
    onError: (e) => aviso(e.message),
  })
  // Cada persona está en un solo equipo: elegir otro la saca del anterior
  const cambiarEquipo = useMutation({
    mutationFn: async ({ persona, equipo }) => {
      for (const e of equipos) {
        const dentro = e.integrantes.some((i) => i.usuario === persona.usuario)
        if (dentro && e.id !== equipo) await api(EQUIPO_INTEGRANTE(e.id, persona.usuario), { metodo: 'DELETE' })
        if (!dentro && e.id === equipo) await api(EQUIPO_INTEGRANTES(e.id), { metodo: 'POST', datos: { usuario: persona.usuario } })
      }
    },
    onSuccess: (_, { persona, equipo }) => {
      refrescar()
      aviso(equipo ? `${persona.nombre} ahora está en ${equipos.find((e) => e.id === equipo)?.nombre}` : `${persona.nombre} quedó sin equipo`)
    },
    onError: (e) => { refrescar(); aviso(e.message) },
  })
  const quitar = useMutation({
    mutationFn: (persona) => api(PROYECTO_COLABORADOR(id, persona.usuario), { metodo: 'DELETE' }),
    onSuccess: (_, persona) => { refrescar(); aviso(`${persona.nombre} ya no es parte del proyecto`) },
    onError: (e) => aviso(e.message),
  })
  const cancelar = useMutation({
    mutationFn: (invitacion) => api(PROYECTO_INVITACION(id, invitacion.id), { metodo: 'DELETE' }),
    onSuccess: () => { refrescar(); aviso('Invitación cancelada') },
    onError: (e) => aviso(e.message),
  })

  if (!proyecto) return <div className="card vacio">Elige o crea un proyecto para administrar a su equipo.</div>

  // Filtros por equipo y por área
  const equipoDe = (usuarioId) => equipos.find((e) => e.integrantes.some((i) => i.usuario === usuarioId))?.id ?? ''
  const equipo = equipos.find((e) => e.id === Number(filtroEquipo))
  const enEquipo = new Set(equipo?.integrantes.map((i) => i.usuario))
  const visibles = personas.filter((p) => (!equipo || enEquipo.has(p.usuario))
    && (!filtroArea || (filtroArea === 'sin' ? p.funcion == null : p.funcion === Number(filtroArea))))
  const confirmarQuitar = async (persona) => {
    if (await confirmar({ titulo: 'Quitar del proyecto', mensaje: `¿Quitar a ${persona.nombre} de «${proyecto.nombre}»? También saldrá de sus equipos.`,
      aceptar: 'Quitar', peligro: true })) quitar.mutate(persona)
  }

  const tablaPersonas = (
    <div className="card columna">
      <div className="card-cab">
        <h2>Personas del proyecto <span className="sub" style={{ fontSize: 14 }}>· {visibles.length}{visibles.length !== personas.length && ` de ${personas.length}`}</span></h2>
        <div className="card-cab-acciones">
          <select className="campo chico" aria-label="Filtrar por equipo" value={filtroEquipo} onChange={(e) => setFiltroEquipo(e.target.value)}>
            <option value="">Todos los equipos</option>
            {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </select>
          <select className="campo chico" aria-label="Filtrar por área" value={filtroArea} onChange={(e) => setFiltroArea(e.target.value)}>
            <option value="">Todas las áreas</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            <option value="sin">Sin área</option>
          </select>
          {esLider && <button className="btn ghost chico" aria-label="Nuevo equipo" title="Nuevo equipo" onClick={() => setGestionEquipos(true)}><Plus size={16} /></button>}
        </div>
      </div>
      {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : (
        <div className="tabla desplaza">
          <table className="tabla-media">
            <thead><tr><th>Persona</th><th>Área de trabajo</th><th>Equipo</th><th>Rol</th>{esLider && <th aria-label="Acciones" />}</tr></thead>
            <tbody>
              {!visibles.length && <tr><td colSpan={5} className="sub">Nadie coincide con estos filtros.</td></tr>}
              {visibles.map((p) => (
                <tr key={p.usuario}>
                  <td>
                    <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                      <Avatar nombre={p.nombre} foto={p.foto} />
                      <div><b>{p.nombre}{p.usuario === usuario.id && ' (tú)'}</b><br /><span className="sub">{p.correo}</span></div>
                    </div>
                  </td>
                  <td>
                    {esLider && areas.length ? (
                      <span className="area-select">
                        <i style={{ background: areas.find((a) => a.id === p.funcion)?.color ?? 'transparent' }} aria-hidden="true" />
                        <select className="campo chico" aria-label={`Área de trabajo de ${p.nombre}`} value={p.funcion ?? ''}
                          disabled={cambiarArea.isPending} onChange={(e) => cambiarArea.mutate({ persona: p, funcion: Number(e.target.value) })}>
                          {p.funcion == null && <option value="" disabled>Sin área</option>}
                          {areas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                        </select>
                      </span>
                    ) : <EtiquetaArea area={areas.find((a) => a.id === p.funcion)} />}
                  </td>
                  <td>
                    {esLider && equipos.length ? (
                      <select className="campo chico" aria-label={`Equipo de ${p.nombre}`} value={equipoDe(p.usuario)}
                        disabled={cambiarEquipo.isPending} onChange={(e) => cambiarEquipo.mutate({ persona: p, equipo: Number(e.target.value) || null })}>
                        <option value="">Sin equipo</option>
                        {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                      </select>
                    ) : p.equipos.length ? p.equipos.map((e) => <span key={e} className="tag" style={{ margin: 2 }}>{e}</span>) : <span className="sub">Sin equipo</span>}
                  </td>
                  <td><span className={`tag${p.rol === 'lider' ? ' p' : ''}`}>{ROLES_PROYECTO[p.rol]}</span></td>
                  {esLider && (
                    <td className="num">
                      {p.usuario !== usuario.id && (
                        <button className="btn ghost chico" disabled={quitar.isPending} onClick={() => confirmarQuitar(p)}>Quitar</button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )

  return (
    <>
      <Encabezado titulo="Usuarios y equipos" sub={`Personas de ${proyecto.nombre}, sus áreas de trabajo y sus equipos`} />
      {/* Arriba ocupa el alto disponible; cada lista se desplaza por dentro */}
      <div className="grid g2 llena" style={{ minHeight: 420 }}>
        {tablaPersonas}
        <Areas proyectoId={id} areas={areas} esLider={esLider} onCambio={refrescar} />
      </div>
      {gestionEquipos && <Equipos proyectoId={id} equipos={equipos} onCambio={refrescar} onCerrar={() => setGestionEquipos(false)} />}

      {esLider && (
        <div className="grid g2" style={{ marginTop: 'var(--s2)' }}>
          <Invitar proyectoId={id} areas={areas} onInvitado={refrescar} />
          <div className="card">
            <h2>Invitaciones pendientes</h2>
            {pendientes.length ? (
              <div className="lista-invitaciones">
                {pendientes.map((i) => (
                  <div key={i.id} className="invitacion-fila">
                    <div>
                      <b>{i.correo}</b>
                      <span className="sub">{i.funcion_nombre ?? 'Sin área'} · {fechaCorta(i.fecha_registro)} · {i.tiene_cuenta ? 'Ya tiene cuenta' : 'Aún sin cuenta'}</span>
                    </div>
                    <button className="btn ghost chico" disabled={cancelar.isPending} onClick={() => cancelar.mutate(i)}>Cancelar</button>
                  </div>
                ))}
              </div>
            ) : <p className="sub">No hay invitaciones pendientes.</p>}
          </div>
        </div>
      )}
    </>
  )
}

// Punto de color con el nombre del área
function EtiquetaArea({ area }) {
  if (!area) return <span className="sub">Sin área</span>
  return <span className="area-etiqueta"><i style={{ background: area.color }} aria-hidden="true" />{area.nombre}</span>
}

// Áreas de trabajo del proyecto: el líder las crea, renombra, cambia de color o borra (si nadie las usa)
function Areas({ proyectoId, areas, esLider, onCambio }) {
  const [nueva, setNueva] = useState({ nombre: '', color: COLORES[0] })
  const [editando, setEditando] = useState(null) // { id, nombre, color }
  const guardar = useMutation({
    mutationFn: (a) => a.id
      ? api(FUNCION(a.id), { metodo: 'PATCH', datos: { nombre: a.nombre.trim(), color: a.color } })
      : api(FUNCIONES, { metodo: 'POST', datos: { nombre: a.nombre.trim(), color: a.color, proyecto: proyectoId } }),
    onSuccess: (a, enviada) => {
      onCambio()
      if (enviada.id) setEditando(null)
      else setNueva({ nombre: '', color: COLORES[(areas.length + 1) % COLORES.length] })
      aviso(enviada.id ? 'Área actualizada' : `Área «${a.nombre}» creada`)
    },
    onError: (e) => aviso(e.message),
  })
  const borrar = useMutation({
    mutationFn: (a) => api(FUNCION(a.id), { metodo: 'DELETE' }),
    onSuccess: () => { onCambio(); aviso('Área eliminada') },
    onError: () => aviso('No se puede eliminar: hay personas, invitaciones o actividades en esa área'),
  })
  const enviar = (e, a) => {
    e.preventDefault()
    if (!a.nombre.trim()) return aviso('Escribe el nombre del área')
    guardar.mutate(a)
  }
  const confirmarBorrar = async (a) => {
    if (await confirmar({ titulo: 'Eliminar área', mensaje: `¿Eliminar el área «${a.nombre}»?`, aceptar: 'Eliminar', peligro: true })) borrar.mutate(a)
  }

  return (
    <div className="card columna llena">
      <h2>Áreas de trabajo</h2>
      <p className="sub" style={{ marginTop: -6 }}>Cada persona trabaja en un área; las actividades y los filtros del calendario se organizan por área.</p>
      {areas.length ? (
        <ul className="lista-gestion desplaza">
          {areas.map((a) => editando?.id === a.id ? (
            <li key={a.id}>
              <form className="fila-edicion" onSubmit={(e) => enviar(e, editando)}>
                <input type="color" aria-label="Color del área" value={editando.color} onChange={(e) => setEditando({ ...editando, color: e.target.value })} />
                <input className="campo chico" aria-label="Nombre del área" maxLength={60} value={editando.nombre} autoFocus
                  onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} />
                <button className="btn chico" disabled={guardar.isPending}>Guardar</button>
                <button type="button" className="btn ghost chico" onClick={() => setEditando(null)}>Cancelar</button>
              </form>
            </li>
          ) : (
            <li key={a.id}>
              <EtiquetaArea area={a} />
              <span className="sub">{a.integrantes} {a.integrantes === 1 ? 'persona' : 'personas'} · {a.actividades} {a.actividades === 1 ? 'actividad' : 'actividades'}</span>
              {esLider && (
                <span className="acciones-fila">
                  <button className="btn ghost chico" aria-label={`Editar ${a.nombre}`} title="Editar" onClick={() => setEditando({ id: a.id, nombre: a.nombre, color: a.color })}><Pencil size={15} /></button>
                  <button className="btn ghost chico" aria-label={`Eliminar ${a.nombre}`} title="Eliminar" disabled={borrar.isPending} onClick={() => confirmarBorrar(a)}><Trash2 size={15} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="sub">{esLider ? 'Crea las áreas de tu proyecto (p. ej. Backend, Ventas, Cocina) para poder invitar personas.' : 'El proyecto aún no tiene áreas de trabajo.'}</p>}
      {esLider && (
        <form className="fila-edicion" style={{ marginTop: 12 }} onSubmit={(e) => enviar(e, nueva)}>
          <input type="color" aria-label="Color de la nueva área" value={nueva.color} onChange={(e) => setNueva({ ...nueva, color: e.target.value })} />
          <input className="campo chico" aria-label="Nombre de la nueva área" placeholder="Nueva área…" maxLength={60} value={nueva.nombre}
            onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} />
          <button className="btn chico" disabled={guardar.isPending}>Agregar</button>
        </form>
      )}
    </div>
  )
}

// Crear y eliminar equipos (grupos de personas del proyecto); a cada persona se le elige equipo en la tabla
function Equipos({ proyectoId, equipos, onCambio, onCerrar }) {
  const [nombre, setNombre] = useState('')
  const crear = useMutation({
    mutationFn: () => api(EQUIPOS, { metodo: 'POST', datos: { nombre: nombre.trim(), proyecto: proyectoId } }),
    onSuccess: (e) => { onCambio(); setNombre(''); aviso(`Equipo «${e.nombre}» creado`) },
    onError: (e) => aviso(e.message),
  })
  const borrar = useMutation({
    mutationFn: (e) => api(EQUIPO(e.id), { metodo: 'DELETE' }),
    onSuccess: () => { onCambio(); aviso('Equipo eliminado') },
    onError: () => aviso('No se puede eliminar: el equipo tiene reportes, minutas o plantillas'),
  })
  const enviar = (e) => {
    e.preventDefault()
    if (!nombre.trim()) return aviso('Escribe el nombre del equipo')
    crear.mutate()
  }
  const confirmarBorrar = async (e) => {
    if (await confirmar({ titulo: 'Eliminar equipo', mensaje: `¿Eliminar «${e.nombre}»? Sus integrantes siguen en el proyecto.`,
      aceptar: 'Eliminar', peligro: true })) borrar.mutate(e)
  }

  return (
    <Modal titulo="Equipos" ancho={480} onCerrar={onCerrar}>
      <p className="sub" style={{ marginTop: 0 }}>Agrupan personas del proyecto; los reportes y minutas se comparten por equipo.</p>
      <form className="fila-edicion" onSubmit={enviar}>
        <input className="campo chico" aria-label="Nombre del nuevo equipo" placeholder="Nuevo equipo…" maxLength={100} value={nombre} autoFocus
          onChange={(e) => setNombre(e.target.value)} />
        <button className="btn chico" disabled={crear.isPending}><Plus size={15} /> Crear</button>
      </form>
      {equipos.length ? (
        <ul className="lista-gestion">
          {equipos.map((e) => (
            <li key={e.id}>
              <b>{e.nombre}</b>
              <span className="sub">{e.integrantes.length} {e.integrantes.length === 1 ? 'persona' : 'personas'}</span>
              <span className="acciones-fila">
                <button className="btn ghost chico" aria-label={`Eliminar ${e.nombre}`} title="Eliminar equipo" disabled={borrar.isPending} onClick={() => confirmarBorrar(e)}><Trash2 size={15} /></button>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="sub">El proyecto aún no tiene equipos.</p>}
    </Modal>
  )
}

// Formulario para invitar a un correo como miembro de un área de trabajo
function Invitar({ proyectoId, areas, onInvitado }) {
  const [v, setV] = useState({ correo: '', funcion: '' })
  const [enlace, setEnlace] = useState('')
  const { errores, validar, limpiar, deApi } = useErrores()
  const invitar = useMutation({
    mutationFn: () => api(PROYECTO_INVITACIONES(proyectoId), { metodo: 'POST', datos: { correo: v.correo.trim(), funcion: Number(v.funcion) } }),
    onSuccess: (i) => {
      aviso(`Invitación enviada a ${i.correo}`)
      setEnlace(i.enlace ?? '')
      setV({ correo: '', funcion: v.funcion })
      onInvitado()
    },
    onError: (e) => deApi(e, { correo: 'correo', funcion: 'funcion' }),
  })
  const enviar = (e) => {
    e.preventDefault()
    const correo = v.correo.trim()
    if (!validar({
      correo: !correo ? 'Escribe el correo de la persona.' : !CORREO_VALIDO.test(correo) ? 'Escribe un correo válido.' : '',
      funcion: v.funcion ? '' : 'Elige el área de trabajo.',
    })) return
    invitar.mutate()
  }
  return (
    <form className="card" onSubmit={enviar} noValidate>
      <h2>Invitar por correo</h2>
      <p className="sub" style={{ marginTop: -6 }}>Entrará como miembro del área que elijas. Si aún no tiene cuenta, podrá crearla desde el enlace del correo.</p>
      {areas.length ? (
        <div className="frm c1">
          <label>Correo *<input type="email" value={v.correo} placeholder="nombre@ut-tijuana.edu.mx" {...invalido(errores, 'correo')}
            onChange={(e) => { setV({ ...v, correo: e.target.value }); limpiar('correo') }} />
            <ErrorCampo campo="correo" errores={errores} /></label>
          <label>Área de trabajo *
            <select value={v.funcion} {...invalido(errores, 'funcion')} onChange={(e) => { setV({ ...v, funcion: e.target.value }); limpiar('funcion') }}>
              <option value="" disabled>Elige un área…</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
            <ErrorCampo campo="funcion" errores={errores} /></label>
        </div>
      ) : <p className="nota">Primero crea al menos un área de trabajo para poder invitar.</p>}
      <p className="error" role="alert">{errores.general}</p>
      {enlace && <p className="nota">Modo desarrollo: el correo se imprime en la consola del backend. <a href={enlace}>Enlace de la invitación</a></p>}
      <div className="acciones">
        <button className="btn" disabled={invitar.isPending || !areas.length}>{invitar.isPending ? 'Enviando…' : 'Enviar invitación'}</button>
      </div>
    </form>
  )
}
