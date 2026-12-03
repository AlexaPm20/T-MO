// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MailPlus, Pencil, Plus, Send, Trash2, UserPlus, X } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'
import { useEquipos, useFunciones } from '../../conexion/consultas'

// Variables de la API (rutas del backend)
import {
  EQUIPO, EQUIPO_INTEGRANTE, EQUIPO_INTEGRANTES, EQUIPOS, FUNCION, FUNCIONES, PROYECTO_COLABORADOR, PROYECTO_COLABORADOR_SALIDA, PROYECTO_COLABORADORES,
  PROYECTO_INVITACION, PROYECTO_INVITACION_REENVIAR, PROYECTO_INVITACIONES,
} from '../api'

// Sesión y proyecto activo
import { useSesion } from '../../auth/contexto'
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import Encabezado from '../../componentes/Encabezado'
import Flotante from '../../componentes/Flotante'
import ErrorCampo from '../../componentes/ErrorCampo'
import EstadoContenido from '../../componentes/EstadoContenido'

// Utilidades
import { fechaCorta, ROLES_PROYECTO } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import { useSombraDesplazamiento } from '../../utilidades/sombraDesplazamiento'
import { correo as reglaCorreo } from '../../utilidades/reglas'
import Selector from '../../componentes/Selector'
import Esqueleto from '../../componentes/Esqueleto'
import { COLORES_AREA } from '../../utilidades/colores'
import Desplegable from '../Desplegable'
import { clasePresencia, useCambio, useListaPresente } from '../presenciaLista'

// Personas del proyecto activo con su área y su equipo, áreas de trabajo e invitaciones (el líder administra)
export default function UsuariosEquiposPage() {
  const cliente = useQueryClient()
  const { usuario } = useSesion()
  const { proyecto, rol } = useProyectoActivo()
  const esLider = rol === 'lider'
  const id = proyecto?.id
  const areas = useFunciones(id)
  const equipos = useEquipos(id)
  const [verInvitaciones, setVerInvitaciones] = useState(false)
  const [invitando, setInvitando] = useState(false)
  const [enlaceManual, setEnlaceManual] = useState(null) // { correo, enlace } cuando el correo no salió
  const [filtroEquipo, setFiltroEquipo] = useState('')
  const [filtroArea, setFiltroArea] = useState('')
  const [refTabla, sombraTabla] = useSombraDesplazamiento()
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
    onSuccess: (_, persona) => { refrescar(); aviso(`${persona.nombre} fue expulsado del proyecto`) },
    onError: (e) => aviso(e.message),
  })
  const decidirSalida = useMutation({
    mutationFn: ({ persona, aprobar }) => api(PROYECTO_COLABORADOR_SALIDA(id, persona.usuario), { metodo: 'POST', datos: { aprobar } }),
    onSuccess: (_, { persona, aprobar }) => {
      refrescar()
      aviso(aprobar ? `Salida aprobada: ${persona.nombre} ya no es parte del proyecto` : `Salida rechazada: ${persona.nombre} sigue en el proyecto`)
    },
    onError: (e) => aviso(e.message),
  })
  const cancelar = useMutation({
    mutationFn: (invitacion) => api(PROYECTO_INVITACION(id, invitacion.id), { metodo: 'DELETE' }),
    onSuccess: () => { refrescar(); aviso('Invitación cancelada') },
    onError: (e) => aviso(e.message),
  })
  const reenviar = useMutation({
    mutationFn: (invitacion) => api(PROYECTO_INVITACION_REENVIAR(id, invitacion.id), { metodo: 'POST' }),
    onSuccess: (i) => alInvitar(i, 'reenviada'),
    onError: (e) => aviso(e.message),
  })
  // Tras invitar o reenviar: si el correo no salió, se muestra el enlace para compartirlo a mano
  const alInvitar = (i, accion = 'enviada') => {
    refrescar()
    if (i.correo_enviado) { setEnlaceManual(null); aviso(`Invitación ${accion} a ${i.correo}`) } else {
      setEnlaceManual({ correo: i.correo, enlace: i.enlace })
      aviso('La invitación quedó registrada, pero el correo no se pudo enviar')
    }
  }

  // Filtros por equipo y por área
  const equipoDe = (usuarioId) => equipos.find((e) => e.integrantes.some((i) => i.usuario === usuarioId))?.id ?? ''
  const equipo = equipos.find((e) => e.id === Number(filtroEquipo))
  const enEquipo = new Set(equipo?.integrantes.map((i) => i.usuario))
  const visibles = personas.filter((p) => (!equipo || enEquipo.has(p.usuario))
    && (!filtroArea || (filtroArea === 'sin' ? p.funcion == null : p.funcion === Number(filtroArea))))
  // Quien entra, sale o deja de coincidir con el filtro entra y sale de la tabla; lo mismo las invitaciones pendientes
  const filas = useListaPresente(visibles, (p) => p.usuario)
  const filasInvitacion = useListaPresente(pendientes)
  const cambioCuenta = useCambio(isLoading ? null : visibles.length)
  // El aviso del enlace manual se pliega con su último contenido
  const [ultimoEnlace, setUltimoEnlace] = useState(enlaceManual)
  if (enlaceManual && enlaceManual !== ultimoEnlace) setUltimoEnlace(enlaceManual)
  const enlaceVisible = enlaceManual ?? ultimoEnlace

  if (!proyecto) return <EstadoContenido titulo="Elige o crea un proyecto para administrar a su equipo."
    descripcion="Las personas, áreas y equipos del proyecto aparecerán aquí." />
  const confirmarQuitar = async (persona) => {
    if (await confirmar({ titulo: 'Expulsar del proyecto', mensaje: `¿Expulsar a ${persona.nombre} de «${proyecto.nombre}»? También saldrá de sus equipos.`,
      aceptar: 'Expulsar', peligro: true })) quitar.mutate(persona)
  }

  const tablaPersonas = (
    <div className="card columna">
      <div className="card-cab">
        <h2>Personas del proyecto <span className="sub users-cuenta">({isLoading ? <Esqueleto forma="linea" /> : <><span className={`cifra-mov ${cambioCuenta}`}>{visibles.length}</span>{visibles.length !== personas.length && ` de ${personas.length}`}</>})</span></h2>
        <div className="card-cab-acciones">
          <Selector className="campo chico" aria-label="Filtrar por equipo" value={filtroEquipo} onChange={(e) => setFiltroEquipo(e.target.value)}>
            <option value="">Equipos</option>
            {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
          </Selector>
          <Selector className="campo chico" aria-label="Filtrar por área" value={filtroArea} onChange={(e) => setFiltroArea(e.target.value)}>
            <option value="">Áreas</option>
            {areas.map((a) => <option key={a.id} value={a.id} data-color={a.color}>{a.nombre}</option>)}
            <option value="sin">Sin área</option>
          </Selector>
          {esLider && (
            <button className={`btn chico boton-invitar${invitando ? ' ghost' : ''}`} aria-expanded={invitando} onClick={() => setInvitando(!invitando)}>
              {invitando ? <><X size={16} /> Cerrar</> : <><UserPlus size={16} /> Invitar</>}
            </button>
          )}
        </div>
      </div>
      <Desplegable abierto={esLider && invitando}><Invitar proyectoId={id} areas={areas} onInvitado={alInvitar} /></Desplegable>
      <Desplegable abierto={esLider && !!enlaceManual}>
        {enlaceVisible && (
          <div className="nota enlace-manual-invitacion" role="status">
            <span>No se pudo enviar el correo a <b>{enlaceVisible.correo}</b>. Compártele este enlace para que se una:</span>
            <code>{enlaceVisible.enlace}</code>
            <span className="acciones-invitacion">
              <button className="btn ghost chico" onClick={() => copiar(enlaceVisible.enlace)}>Copiar enlace</button>
              <button className="btn ghost chico" aria-label="Cerrar aviso" onClick={() => setEnlaceManual(null)}><X size={16} /></button>
            </span>
          </div>
        )}
      </Desplegable>
      {error ? <EstadoContenido error compacto titulo="No se pudieron cargar las personas"
          descripcion="Revisa tu conexión y vuelve a intentarlo." /> : isLoading ? <Esqueleto forma="tabla" avatar filas={5} etiqueta="Cargando personas" /> : (
        <div ref={refTabla} className={`tabla desplaza tabla-personas${sombraTabla ? ' con-sombra' : ''}`}>
          <table className="tabla-media">
            <thead><tr><th>Persona</th><th>Área de trabajo</th><th>Equipo</th><th>Rol</th>{esLider && <th aria-label="Acciones" />}</tr></thead>
            <tbody className="escalonada">
              {!filas.length && <tr className="entra-lista"><td colSpan={5} className="sub">Nadie coincide con estos filtros.</td></tr>}
              {filas.map(({ item: p, clave, ...presencia }) => (
                <tr key={clave} className={clasePresencia(presencia).trim() || undefined}>
                  <td>
                    <div className="fila-persona">
                      <Avatar nombre={p.nombre} foto={p.foto} />
                      <div><b>{p.nombre}{p.usuario === usuario.id && ' (tú)'}</b><br /><span className="sub">{p.correo}</span>
                        {p.salida_solicitada && <><br /><span className="tag warn">Pidió salir del proyecto</span></>}</div>
                    </div>
                  </td>
                  <td className="celda-selector">
                    {esLider && areas.length ? (
                      <Selector className="campo chico" aria-label={`Área de trabajo de ${p.nombre}`} value={p.funcion ?? ''}
                          disabled={cambiarArea.isPending} onChange={(e) => cambiarArea.mutate({ persona: p, funcion: Number(e.target.value) })}>
                          {p.funcion == null && <option value="" disabled>Sin área</option>}
                          {areas.map((a) => <option key={a.id} value={a.id} data-color={a.color}>{a.nombre}</option>)}
                        </Selector>
                    ) : <EtiquetaArea area={areas.find((a) => a.id === p.funcion)} />}
                  </td>
                  <td className="celda-selector celda-equipo">
                    {esLider && equipos.length ? (
                      <Selector className="campo chico" aria-label={`Equipo de ${p.nombre}`} value={equipoDe(p.usuario)}
                        disabled={cambiarEquipo.isPending} onChange={(e) => cambiarEquipo.mutate({ persona: p, equipo: Number(e.target.value) || null })}>
                        <option value="">Sin equipo</option>
                        {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                      </Selector>
                    ) : p.equipos.length ? p.equipos.map((e) => <span key={e} className="tag tag-equipo">{e}</span>) : <span className="sub">Sin equipo</span>}
                  </td>
                  <td><span className={`tag${p.rol === 'lider' ? ' p' : ''}`}>{ROLES_PROYECTO[p.rol]}</span></td>
                  {esLider && (
                    <td className="num">
                      {p.usuario !== usuario.id && (p.salida_solicitada ? (
                        <div className="acciones-persona">
                          <button className="btn ghost chico" disabled={decidirSalida.isPending} aria-busy={decidirSalida.isPending} onClick={() => decidirSalida.mutate({ persona: p, aprobar: false })}>Rechazar</button>
                          <button className="btn chico" disabled={decidirSalida.isPending} aria-busy={decidirSalida.isPending} onClick={() => decidirSalida.mutate({ persona: p, aprobar: true })}>Aprobar salida</button>
                        </div>
                      ) : <button className="btn ghost chico" disabled={quitar.isPending} aria-busy={quitar.isPending} onClick={() => confirmarQuitar(p)}>Expulsar</button>)}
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

  // Invitaciones pendientes: panel flotante bajo su ícono de la barra superior (como las notificaciones, sin desenfoque)
  const invitaciones = (
    <>
      <div className="panel-notif-cab">
        <div><b>Invitaciones pendientes</b><span className="sub">{pendientes.length ? `${pendientes.length} por aceptar` : 'Ninguna por aceptar'}</span></div>
      </div>
      {filasInvitacion.length ? (
        <div className="lista-notif en-panel">
          {filasInvitacion.map(({ item: i, clave, ...presencia }) => (
            <div key={clave} className={`invitacion-fila${clasePresencia(presencia)}`}>
              <div>
                <b>{i.correo}</b>
                <span className="sub">{i.funcion_nombre ?? 'Sin área'}, {fechaCorta(i.fecha_registro)}, {i.tiene_cuenta ? 'ya tiene cuenta' : 'aún sin cuenta'}</span>
              </div>
              <span className="acciones-invitacion">
                <button className="btn ghost chico" title="Reenviar el correo" aria-label={`Reenviar a ${i.correo}`}
                  disabled={reenviar.isPending} aria-busy={reenviar.isPending} onClick={() => reenviar.mutate(i)}><Send size={16} /></button>
                <button className="btn ghost chico" disabled={cancelar.isPending} aria-busy={cancelar.isPending} onClick={() => cancelar.mutate(i)}>Cancelar</button>
              </span>
            </div>
          ))}
        </div>
      ) : <EstadoContenido compacto className="invitaciones-vacio" titulo="No hay invitaciones pendientes."
            descripcion="Usa Invitar en Personas del proyecto para sumar a alguien." />}
    </>
  )

  return (
    <>
      <Encabezado titulo="Usuarios y equipos" sub={`Personas de ${proyecto.nombre}, sus áreas de trabajo y sus equipos.`}>
        {esLider && (
          <Flotante icono={<MailPlus size={19} />} abierto={verInvitaciones} onCambio={setVerInvitaciones} cuenta={pendientes.length}
            titulo={pendientes.length ? `Invitaciones pendientes, ${pendientes.length}` : 'Invitaciones pendientes'}>
            {invitaciones}
          </Flotante>
        )}
      </Encabezado>
      {/* Personas ocupa todo el alto a la izquierda; a la derecha, áreas y equipos. Cada lista se desplaza por dentro */}
      <div className="grid usuarios-rejilla llena">
        {tablaPersonas}
        <Areas proyectoId={id} areas={areas} esLider={esLider} onCambio={refrescar} />
        <Equipos proyectoId={id} equipos={equipos} esLider={esLider} onCambio={refrescar} />
      </div>
    </>
  )
}

// Copia el enlace de invitación cuando el correo no salió
async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto)
    aviso('Enlace copiado')
  } catch {
    aviso('No se pudo copiar; selecciónalo y cópialo a mano')
  }
}


// Punto de color con el nombre del área
function EtiquetaArea({ area }) {
  if (!area) return <span className="sub">Sin área</span>
  return <span className="area-etiqueta"><i style={{ '--color': area.color }} aria-hidden="true" />{area.nombre}</span>
}

// Áreas de trabajo del proyecto: el líder las crea, renombra, cambia de color o borra (si nadie las usa)
function Areas({ proyectoId, areas, esLider, onCambio }) {
  const [nueva, setNueva] = useState({ nombre: '', color: COLORES_AREA[0] })
  const [editando, setEditando] = useState(null) // { id, nombre, color }
  const filasArea = useListaPresente(areas)
  const guardar = useMutation({
    mutationFn: (a) => a.id
      ? api(FUNCION(a.id), { metodo: 'PATCH', datos: { nombre: a.nombre.trim(), color: a.color } })
      : api(FUNCIONES, { metodo: 'POST', datos: { nombre: a.nombre.trim(), color: a.color, proyecto: proyectoId } }),
    onSuccess: (a, enviada) => {
      onCambio()
      if (enviada.id) setEditando(null)
      else setNueva({ nombre: '', color: COLORES_AREA[(areas.length + 1) % COLORES_AREA.length] })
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
    <div className="card columna">
      <h2>Áreas de trabajo</h2>
      <p className="sub areas-nota">Cada persona trabaja en un área; las actividades y los filtros del calendario se organizan por área.</p>
      {filasArea.length ? (
        <ul className="lista-gestion desplaza">
          {filasArea.map(({ item: a, clave, ...presencia }) => editando?.id === a.id && !presencia.saliendo ? (
            <li key={clave}>
              <form className="fila-edicion aparece" onSubmit={(e) => enviar(e, editando)}>
                <input type="color" aria-label="Color del área" value={editando.color} onChange={(e) => setEditando({ ...editando, color: e.target.value })} />
                <input className="campo chico" aria-label="Nombre del área" maxLength={60} value={editando.nombre} autoFocus
                  onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} />
                <button className="btn chico" disabled={guardar.isPending} aria-busy={guardar.isPending}>Guardar</button>
                <button type="button" className="btn ghost chico" onClick={() => setEditando(null)}>Cancelar</button>
              </form>
            </li>
          ) : (
            <li key={clave} className={clasePresencia(presencia).trim() || undefined}>
              <EtiquetaArea area={a} />
              <span className="sub">{a.integrantes} {a.integrantes === 1 ? 'persona' : 'personas'}, {a.actividades} {a.actividades === 1 ? 'actividad' : 'actividades'}</span>
              {esLider && (
                <span className="acciones-fila">
                  <button className="btn ghost chico" aria-label={`Editar ${a.nombre}`} title="Editar" onClick={() => setEditando({ id: a.id, nombre: a.nombre, color: a.color })}><Pencil size={16} /></button>
                  <button className="btn ghost chico" aria-label={`Eliminar ${a.nombre}`} title="Eliminar" disabled={borrar.isPending} aria-busy={borrar.isPending} onClick={() => confirmarBorrar(a)}><Trash2 size={16} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="sub aparece">{esLider ? 'Crea las áreas de tu proyecto (p. ej. Backend, Ventas, Cocina) para poder invitar personas.' : 'El proyecto aún no tiene áreas de trabajo.'}</p>}
      {esLider && (
        <form className="fila-edicion form-area" onSubmit={(e) => enviar(e, nueva)}>
          <input type="color" aria-label="Color de la nueva área" value={nueva.color} onChange={(e) => setNueva({ ...nueva, color: e.target.value })} />
          <input className="campo chico" aria-label="Nombre de la nueva área" placeholder="Nueva área…" maxLength={60} value={nueva.nombre}
            onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} />
          <button className="btn chico" disabled={guardar.isPending} aria-busy={guardar.isPending}>Agregar</button>
        </form>
      )}
    </div>
  )
}

// Equipos del proyecto (grupos de personas): el líder los crea y elimina; a cada persona se le elige equipo en la tabla
function Equipos({ proyectoId, equipos, esLider, onCambio }) {
  const [nombre, setNombre] = useState('')
  const filasEquipo = useListaPresente(equipos)
  const cambioCuenta = useCambio(equipos.length)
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
    <div className="card columna">
      <h2>Equipos {equipos.length > 0 && <span className="sub users-cuenta">(<span className={`cifra-mov ${cambioCuenta}`}>{equipos.length}</span>)</span>}</h2>
      <p className="sub equipos-nota">Agrupan personas del proyecto; los reportes y minutas se comparten por equipo.</p>
      {filasEquipo.length ? (
        <ul className="lista-gestion desplaza">
          {filasEquipo.map(({ item: e, clave, ...presencia }) => (
            <li key={clave} className={clasePresencia(presencia).trim() || undefined}>
              <b>{e.nombre}</b>
              <span className="sub">{e.integrantes.length} {e.integrantes.length === 1 ? 'persona' : 'personas'}</span>
              {esLider && (
                <span className="acciones-fila">
                  <button className="btn ghost chico" aria-label={`Eliminar ${e.nombre}`} title="Eliminar equipo" disabled={borrar.isPending} aria-busy={borrar.isPending} onClick={() => confirmarBorrar(e)}><Trash2 size={16} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="sub aparece">El proyecto aún no tiene equipos.</p>}
      {esLider && (
        <form className="fila-edicion form-equipo" onSubmit={enviar}>
          <input className="campo chico" aria-label="Nombre del nuevo equipo" placeholder="Nuevo equipo…" maxLength={100} value={nombre}
            onChange={(e) => setNombre(e.target.value)} />
          <button className="btn chico" disabled={crear.isPending} aria-busy={crear.isPending}><Plus size={16} /> Crear</button>
        </form>
      )}
    </div>
  )
}

// Formulario en línea dentro de «Personas del proyecto»: correo y área de trabajo
function Invitar({ proyectoId, areas, onInvitado }) {
  const [v, setV] = useState({ correo: '', funcion: '' })
  const revisar = () => ({
    correo: v.correo.trim() ? reglaCorreo(v.correo) : 'Escribe el correo de la persona.',
    funcion: v.funcion ? '' : 'Elige el área de trabajo.',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const invitar = useMutation({
    mutationFn: () => api(PROYECTO_INVITACIONES(proyectoId), { metodo: 'POST', datos: { correo: v.correo.trim(), funcion: Number(v.funcion) } }),
    onSuccess: (i) => {
      setV({ correo: '', funcion: v.funcion })
      onInvitado(i)
    },
    onError: (e) => deApi(e, { correo: 'correo', funcion: 'funcion' }),
  })
  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    invitar.mutate()
  }
  if (!areas.length) return <p className="nota invitar-linea">Primero crea al menos un área de trabajo para poder invitar.</p>
  return (
    <form className="invitar-linea" onSubmit={enviar} noValidate {...formulario}>
      <label>Correo *<input className="campo" type="email" value={v.correo} autoFocus placeholder="nombre@ut-tijuana.edu.mx" {...invalido(errores, 'correo')}
        onChange={(e) => { setV({ ...v, correo: e.target.value }); limpiar('correo') }} />
        <ErrorCampo campo="correo" errores={errores} /></label>
      <label>Área de trabajo *
        <Selector className="campo" value={v.funcion} {...invalido(errores, 'funcion')} onChange={(e) => { setV({ ...v, funcion: e.target.value }); limpiar('funcion') }}>
          <option value="" disabled>Elige un área…</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
        </Selector>
        <ErrorCampo campo="funcion" errores={errores} /></label>
      <button className="btn" disabled={invitar.isPending} aria-busy={invitar.isPending}>{invitar.isPending ? 'Enviando…' : 'Enviar invitación'}</button>
      {errores.general && <p className="error" role="alert">{errores.general}</p>}
      <p className="sub ayuda">Entrará como miembro del área que elijas. Si aún no tiene cuenta, podrá crearla desde el enlace del correo.</p>
    </form>
  )
}
