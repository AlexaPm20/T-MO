// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_CLAVE, AGENTE_PROBAR, MI_AGENTE, PETICION_RESOLVER, PETICIONES } from '../api'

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
import { fechaHora } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

const TIPOS = { asignar_actividad: 'Asignar actividad', agendar_reunion: 'Agendar reunión', consultar: 'Consulta' }
const ESTADOS = { pendiente: ['Pendiente', 'warn'], aprobada: ['Aprobada', 'ok'], rechazada: ['Rechazada', 'bad'], respondida: ['Respondida', 'p'] }

// Agente inteligente: el líder aprueba lo que el equipo pide por voz; cada quien administra su dispositivo
export default function AgentePage() {
  const { usuario } = useSesion()
  const { proyectos } = useProyectoActivo()
  // La pantalla no depende del proyecto activo: es líder si lidera algún proyecto
  const esLider = proyectos.some((p) => p.mi_rol === 'lider')

  const { data: peticiones = [], isLoading, error } = useQuery({ queryKey: ['peticiones'], queryFn: () => api(PETICIONES()) })
  const pendientes = esLider ? peticiones.filter((p) => p.estado === 'pendiente') : []

  return (
    <>
      <Encabezado titulo={esLider ? 'Agente inteligente' : 'Mi agente'}
        sub={esLider ? 'Tu dispositivo y las peticiones que el equipo hace por voz' : 'Tu dispositivo y tus peticiones por voz'} />

      <div className="grid g2 agente">
        <div className="columna" style={{ gap: 'var(--s2)' }}>
          {esLider && (
            <section className="card">
              <h2>Peticiones por aprobar {pendientes.length > 0 && <span className="tag warn">{pendientes.length}</span>}</h2>
              {pendientes.length ? (
                <ul className="peticiones">
                  {pendientes.map((p) => <PeticionPendiente key={p.id} peticion={p} />)}
                </ul>
              ) : <p className="vacio">No hay peticiones pendientes.</p>}
            </section>
          )}

          <section className="card">
            <h2>{esLider ? 'Historial de peticiones' : 'Mis peticiones'}</h2>
            {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : peticiones.length ? (
              <ul className="peticiones">
                {peticiones.map((p) => <Peticion key={p.id} peticion={p} conUsuario={esLider && p.usuario !== usuario.id} />)}
              </ul>
            ) : <p className="vacio">Aún no has hecho peticiones al agente.</p>}
          </section>
        </div>

        <div className="columna" style={{ gap: 'var(--s2)' }}>
          <MiDispositivo esLider={esLider} />
          <ProbarAgente />
        </div>
      </div>
    </>
  )
}

// Petición del historial con su estado y la respuesta del agente
function Peticion({ peticion: p, conUsuario }) {
  const [etiqueta, clase] = ESTADOS[p.estado] ?? [p.estado, '']
  return (
    <li className="peticion">
      <div className="row envuelve" style={{ gap: 6 }}>
        <span className={`tag ${clase}`}>{etiqueta}</span>
        <span className="tag">{TIPOS[p.tipo] ?? p.tipo}</span>
      </div>
      <p className="comando">«{p.comando}»</p>
      {p.respuesta && <p className="respuesta"><span aria-hidden="true">🤖</span> {p.respuesta}</p>}
      <p className="sub row" style={{ gap: 8 }}>
        {conUsuario && <><Avatar nombre={p.usuario_nombre} />{p.usuario_nombre} ·</>}
        {fechaHora(p.fecha_registro)}
      </p>
    </li>
  )
}

// Petición pendiente con los botones para aprobar o rechazar
function PeticionPendiente({ peticion: p }) {
  const cliente = useQueryClient()
  const resolver = useMutation({
    mutationFn: (aprobar) => api(PETICION_RESOLVER(p.id), { metodo: 'POST', datos: { aprobar } }),
    onSuccess: (r) => {
      // Al aprobar se reasigna la actividad o se agenda la reunión
      for (const clave of ['peticiones', 'dashboard', 'actividades', 'reuniones', 'notificaciones']) cliente.invalidateQueries({ queryKey: [clave] })
      aviso(r.estado === 'aprobada' ? 'Petición aprobada' : 'Petición rechazada')
    },
    onError: (e) => aviso(e.message),
  })

  return (
    <li className="peticion">
      <span className="tag">{TIPOS[p.tipo] ?? p.tipo}</span>
      <p className="comando">«{p.comando}»</p>
      <div className="row entre envuelve">
        <span className="sub row" style={{ gap: 8 }}><Avatar nombre={p.usuario_nombre} />{p.usuario_nombre} · {fechaHora(p.fecha_registro)}</span>
        <span className="row" style={{ gap: 8 }}>
          <button className="btn ghost chico" disabled={resolver.isPending} onClick={() => resolver.mutate(false)}>Rechazar</button>
          <button className="btn chico" disabled={resolver.isPending} onClick={() => resolver.mutate(true)}>Aprobar</button>
        </span>
      </div>
    </li>
  )
}

// Dispositivo M5Stack S3 vinculado al usuario
function MiDispositivo({ esLider }) {
  const cliente = useQueryClient()
  const [vinculando, setVinculando] = useState(false)
  const [clave, setClave] = useState(null) // se muestra una sola vez
  const { data: agente, isLoading } = useQuery({ queryKey: ['mi-agente'], queryFn: () => api(MI_AGENTE) })

  const desvincular = useMutation({
    mutationFn: () => api(MI_AGENTE, { metodo: 'DELETE' }),
    onSuccess: () => {
      cliente.setQueryData(['mi-agente'], null)
      aviso('Dispositivo desvinculado')
    },
    onError: (e) => aviso(e.message),
  })

  const generarClave = useMutation({
    mutationFn: () => api(AGENTE_CLAVE, { metodo: 'POST' }),
    onSuccess: (r) => {
      cliente.setQueryData(['mi-agente'], (previo) => previo && { ...previo, tiene_clave: true })
      setClave(r.clave)
    },
    onError: (e) => aviso(e.message),
  })

  const pedirClave = async () => {
    if (!agente.tiene_clave || await confirmar({ titulo: 'Generar clave nueva',
      mensaje: 'La clave actual dejará de servir y tendrás que configurar la nueva en el dispositivo.', aceptar: 'Generar' })) generarClave.mutate()
  }

  const pedirDesvincular = async () => {
    if (await confirmar({ titulo: 'Desvincular dispositivo', mensaje: `¿Desvincular «${agente.nombre}»? Dejará de recibir y responder tus peticiones.`,
      aceptar: 'Desvincular', peligro: true })) desvincular.mutate()
  }

  const conectado = agente?.estado_conexion === 'conectado'

  return (
    <section className="card columna dispositivo">
      <h2>Mi dispositivo</h2>
      {isLoading ? <p className="sub">Cargando…</p> : agente ? (
        <>
          <dl className="detalle-datos" style={{ marginTop: 0 }}>
            <div className="w"><dt>Nombre</dt><dd><b>{agente.nombre}</b></dd></div>
            <div className="w"><dt>Identificador</dt><dd><code>{agente.identificador_dispositivo}</code></dd></div>
            <div><dt>Estado</dt><dd><span className={`tag ${conectado ? 'ok' : 'bad'}`}>{conectado ? 'Conectado' : 'Desconectado'}</span></dd></div>
            <div><dt>Última conexión</dt><dd>{agente.ultima_conexion ? fechaHora(agente.ultima_conexion) : 'Nunca'}</dd></div>
          </dl>
          {!agente.tiene_clave && <p className="nota aviso-clave">El dispositivo aún no tiene clave: genera una para configurarla en el ESP.</p>}
          <div className="acciones envuelve">
            <button className="btn ghost" disabled={generarClave.isPending} onClick={pedirClave}>{agente.tiene_clave ? 'Generar clave nueva' : 'Generar clave'}</button>
            <button className="btn peligro" disabled={desvincular.isPending} onClick={pedirDesvincular}>Desvincular dispositivo</button>
          </div>
        </>
      ) : (
        <div className="vacio">
          <p>No tienes un dispositivo vinculado.<br />Cada usuario puede vincular un M5Stack S3.</p>
          <button className="btn" onClick={() => setVinculando(true)}>Vincular dispositivo</button>
        </div>
      )}
      <p className="nota" style={{ marginTop: 16 }}>
        El dispositivo solo captura y reproduce audio; la transcripción, la interpretación y la respuesta se procesan en el servidor con los permisos de tu cuenta.
        {!esLider && ' Lo que pidas asignar o agendar queda pendiente hasta que el líder lo apruebe.'}
      </p>
      {vinculando && <FormVincular onCerrar={() => setVinculando(false)} onClave={setClave} />}
      {clave && <ClaveDispositivo clave={clave} identificador={agente?.identificador_dispositivo} onCerrar={() => setClave(null)} />}
    </section>
  )
}

// Vincula el dispositivo del usuario con su nombre e identificador
function FormVincular({ onCerrar, onClave }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const [v, setV] = useState({ nombre: `M5Stack de ${usuario.nombre_pila ?? ''}`.trim(), identificador: '' })
  const { errores, validar, limpiar, deApi } = useErrores()
  const cambiar = (campo) => (e) => { setV({ ...v, [campo]: e.target.value }); limpiar(campo) }

  const guardar = useMutation({
    mutationFn: () => api(MI_AGENTE, { metodo: 'POST', datos: { nombre: v.nombre.trim(), identificador_dispositivo: v.identificador.trim() } }),
    onSuccess: ({ clave, ...agente }) => {
      cliente.setQueryData(['mi-agente'], agente)
      aviso('Dispositivo vinculado')
      onCerrar()
      onClave(clave)
    },
    onError: (e) => deApi(e, { nombre: 'nombre', identificador_dispositivo: 'identificador' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar({
      nombre: !v.nombre.trim() ? 'Escribe el nombre del dispositivo.' : '',
      identificador: !v.identificador.trim() ? 'Escribe el identificador del dispositivo.' : '',
    })) return
    guardar.mutate()
  }

  return (
    <Modal titulo="Vincular dispositivo" ancho={480} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <div className="frm">
          <label className="w">Nombre del dispositivo *<input value={v.nombre} maxLength={80} autoFocus onChange={cambiar('nombre')} {...invalido(errores, 'nombre')} />
            <ErrorCampo campo="nombre" errores={errores} /></label>
          <label className="w">Identificador del dispositivo *<input value={v.identificador} maxLength={64} placeholder="Ej. M5S3-A4CF129B"
            onChange={cambiar('identificador')} {...invalido(errores, 'identificador')} />
            <ErrorCampo campo="identificador" errores={errores} /></label>
        </div>
        <ErrorCampo campo="general" errores={errores} />
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending}>Vincular</button>
        </div>
      </form>
    </Modal>
  )
}

// Clave del dispositivo recién generada: se muestra una sola vez para configurarla en el ESP
function ClaveDispositivo({ clave, identificador, onCerrar }) {
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(clave)
      aviso('Clave copiada')
    } catch {
      aviso('No se pudo copiar; selecciónala y cópiala a mano')
    }
  }
  return (
    <Modal titulo="Clave del dispositivo" ancho={520} onCerrar={onCerrar}>
      <p>Configura esta clave en el ESP. <b>Solo se muestra esta vez</b>; si la pierdes, genera una nueva.</p>
      <div className="clave-dispositivo"><code>{clave}</code></div>
      <p className="sub">El dispositivo la envía en cada petición como <code>Authorization: Dispositivo {identificador}:&lt;clave&gt;</code>.</p>
      <div className="acciones">
        <button className="btn ghost" onClick={copiar}>Copiar</button>
        <button className="btn" onClick={onCerrar}>Listo</button>
      </div>
    </Modal>
  )
}

// Prueba el agente escribiendo lo que se le diría por voz, mientras el dispositivo no está listo
function ProbarAgente() {
  const cliente = useQueryClient()
  const [texto, setTexto] = useState('')
  const [respuesta, setRespuesta] = useState('')
  const { data: agente } = useQuery({ queryKey: ['mi-agente'], queryFn: () => api(MI_AGENTE) })

  const enviar = useMutation({
    mutationFn: () => api(AGENTE_PROBAR, { metodo: 'POST', datos: { texto: texto.trim() } }),
    onSuccess: (r) => {
      setRespuesta(r.respuesta)
      if (r.peticion) {
        setTexto('')
        for (const clave of ['peticiones', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave] })
      }
    },
    onError: (e) => setRespuesta(e.message),
  })

  if (!agente) return null
  return (
    <section className="card">
      <h2>Probar el agente</h2>
      <p className="sub" style={{ marginTop: 0 }}>Escribe lo que le dirías por voz; se procesa igual que desde el dispositivo.</p>
      <form className="row probar-agente" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) enviar.mutate() }}>
        <input className="campo" value={texto} maxLength={500} placeholder="Ej. ¿Qué actividades tengo?" aria-label="Petición al agente"
          onChange={(e) => setTexto(e.target.value)} />
        <button className="btn" disabled={enviar.isPending || !texto.trim()}>Enviar</button>
      </form>
      {respuesta && <p className="respuesta-agente" role="status"><span aria-hidden="true">🤖</span> {respuesta}</p>}
    </section>
  )
}
