// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cpu, KeyRound, Link2, Plus, Trash2, Unlink, Volume2, Wifi } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_AJUSTES, AGENTE_CLAVE, AGENTE_REDES, AGENTE_VINCULAR, MI_AGENTE } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'
import Selector from '../../componentes/Selector'

// Utilidades
import { fechaHora } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

// Dispositivo M5Stack S3 vinculado al usuario
export function MiDispositivo({ esLider }) {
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
    <div className="dispositivo">
      {isLoading ? <p className="sub">Cargando…</p> : agente ? (
        <>
          <div className={`dispositivo-tarjeta${conectado ? ' conectado' : ''}`}>
            <span className="dispositivo-icono"><Cpu size={22} /></span>
            <div className="flex1">
              <b>{agente.nombre}</b>
              <code>{agente.identificador_dispositivo}</code>
            </div>
            <span className={`tag ${conectado ? 'ok' : 'bad'}`}><span className="punto" />{conectado ? 'Conectado' : 'Desconectado'}</span>
          </div>
          <dl className="dispositivo-datos">
            <div><dt>Última conexión</dt><dd>{agente.ultima_conexion ? fechaHora(agente.ultima_conexion) : 'Nunca'}</dd></div>
            <div><dt>Clave</dt><dd>{agente.tiene_clave ? 'Configurada' : 'Sin clave'}</dd></div>
          </dl>
          {!agente.tiene_clave && <p className="nota aviso-clave">El dispositivo aún no recibe su clave: enciéndelo para que la tome sola, o vincúlalo de nuevo con el código que muestra.</p>}
          <AjustesStick agente={agente} />
          <RedStick />
          <div className="dispositivo-acciones">
            <button className="btn ghost" onClick={() => setVinculando(true)}><Link2 size={15} /> Vincular con código</button>
            <button className="btn ghost peligro-suave" disabled={desvincular.isPending} onClick={pedirDesvincular}><Unlink size={15} /> Desvincular</button>
          </div>
          <details className="dispositivo-avanzado">
            <summary>Opciones avanzadas</summary>
            <p className="sub">Solo si configuras el dispositivo a mano: genera una clave para escribirla en su configuración.</p>
            <button className="btn ghost" disabled={generarClave.isPending} onClick={pedirClave}><KeyRound size={15} /> {agente.tiene_clave ? 'Generar clave nueva' : 'Generar clave'}</button>
          </details>
        </>
      ) : (
        <div className="vacio">
          <span className="dispositivo-icono"><Cpu size={22} /></span>
          <p>No tienes un dispositivo vinculado.<br />Cada usuario puede vincular un M5Stack S3.</p>
          <button className="btn" onClick={() => setVinculando(true)}>Vincular dispositivo</button>
        </div>
      )}
      <p className="nota dispositivo-nota">
        El dispositivo solo captura y reproduce audio; la transcripción, la interpretación y la respuesta se procesan en el servidor con los permisos de tu cuenta.
        {!esLider && ' Las acciones cotidianas se ejecutan solas; reasignar trabajo de otra persona espera a que un líder la acepte.'}
      </p>
      {vinculando && <FormVincular onCerrar={() => setVinculando(false)} onClave={setClave} />}
      {clave && <ClaveDispositivo clave={clave} identificador={agente?.identificador_dispositivo} onCerrar={() => setClave(null)} />}
    </div>
  )
}

// Vincula el dispositivo con el código de 6 dígitos que muestra en pantalla; el ingreso manual queda como opción avanzada
function FormVincular({ onCerrar, onClave }) {
  const [manual, setManual] = useState(false)
  return manual ? <FormManual onCerrar={onCerrar} onClave={onClave} onCodigo={() => setManual(false)} />
    : <FormCodigo onCerrar={onCerrar} onManual={() => setManual(true)} />
}

function FormCodigo({ onCerrar, onManual }) {
  const cliente = useQueryClient()
  const [codigo, setCodigo] = useState('')
  const { errores, validar, limpiar, deApi } = useErrores()

  const vincular = useMutation({
    mutationFn: () => api(AGENTE_VINCULAR, { metodo: 'POST', datos: { codigo } }),
    onSuccess: (agente) => {
      cliente.setQueryData(['mi-agente'], agente)
      aviso('Dispositivo vinculado: en unos segundos recibirá su clave')
      onCerrar()
    },
    onError: (e) => deApi(e, { codigo: 'codigo' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar({ codigo: codigo.length !== 6 ? 'Escribe los 6 dígitos que muestra el dispositivo.' : '' })) return
    vincular.mutate()
  }

  return (
    <Modal titulo="Vincular dispositivo" ancho={480} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <ol className="vincular-pasos">
          <li>Enciende el Stick. Si es nuevo, conéctalo a tu Wi-Fi desde su red de configuración.</li>
          <li>En su pantalla aparecerá un código de 6 dígitos (vale 10 minutos).</li>
          <li>Escríbelo aquí: el Stick recibe su clave solo, sin cables ni terminales.</li>
        </ol>
        <div className="frm">
          <label className="w">Código del dispositivo *
            <input className="codigo-vincular" value={codigo} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              placeholder="000000" autoFocus {...invalido(errores, 'codigo')}
              onChange={(e) => { setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6)); limpiar('codigo') }} />
            <ErrorCampo campo="codigo" errores={errores} /></label>
        </div>
        <ErrorCampo campo="general" errores={errores} />
        <div className="acciones">
          <button type="button" className="btn ghost enlace-manual" onClick={onManual}>Vincular a mano</button>
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={vincular.isPending}><Link2 size={15} /> Vincular</button>
        </div>
      </form>
    </Modal>
  )
}

// Ingreso manual (avanzado): nombre e identificador, y la clave se copia al dispositivo a mano
function FormManual({ onCerrar, onClave, onCodigo }) {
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
    <Modal titulo="Vincular a mano" ancho={480} onCerrar={onCerrar}>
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
          <button type="button" className="btn ghost enlace-manual" onClick={onCodigo}>Usar código</button>
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending}>Vincular</button>
        </div>
      </form>
    </Modal>
  )
}


const CARITAS = [
  { valor: 'clasica', texto: 'Clásica', detalle: 'Ojos redondos y sonrisa' },
  { valor: 'robot', texto: 'Robot', detalle: 'Ojos cuadrados y boca de rejilla' },
  { valor: 'gatito', texto: 'Gatito', detalle: 'Orejas, bigotes y boca de gato' },
  { valor: 'minimal', texto: 'Minimal', detalle: 'Solo dos líneas y la boca' },
]

// Vista previa simple de cada carita (la versión animada la dibuja el Stick)
function CaritaPrevia({ carita }) {
  return (
    <svg className="carita-previa" viewBox="0 0 80 60" aria-hidden="true">
      <rect x="1" y="1" width="78" height="58" rx="10" />
      {carita === 'robot' ? <>
        <rect className="rasgo" x="18" y="16" width="12" height="12" rx="2" /><rect className="rasgo" x="50" y="16" width="12" height="12" rx="2" />
        <path className="trazo" d="M26 42h28M30 38v8M36 38v8M42 38v8M48 38v8" />
      </> : carita === 'gatito' ? <>
        <path className="rasgo" d="M14 14l6-10 6 10zM54 14l6-10 6 10z" />
        <ellipse className="rasgo" cx="26" cy="24" rx="4" ry="6" /><ellipse className="rasgo" cx="54" cy="24" rx="4" ry="6" />
        <path className="trazo" d="M34 40q3 4 6 0q3 4 6 0M8 34h14M8 40h14M58 34h14M58 40h14" />
      </> : carita === 'minimal' ? <>
        <path className="trazo" d="M20 24h12M48 24h12" /><path className="trazo" d="M34 42h12" />
      </> : <>
        <circle className="rasgo" cx="26" cy="24" r="6" /><circle className="rasgo" cx="54" cy="24" r="6" />
        <path className="trazo" d="M28 38q12 10 24 0" />
      </>}
    </svg>
  )
}

// Volumen y carita del Stick: se guardan en el servidor y el servidor le avisa al dispositivo para que los tome en segundos
function AjustesStick({ agente }) {
  const cliente = useQueryClient()
  // Borrador solo mientras hay cambios sin guardar; si no, se muestra lo guardado
  const [borrador, setBorrador] = useState(null)
  const v = borrador ?? { volumen: agente.volumen ?? 70, carita: agente.carita ?? 'clasica' }
  const setV = setBorrador
  const cambiado = Boolean(borrador) && (v.volumen !== agente.volumen || v.carita !== agente.carita)

  const guardar = useMutation({
    mutationFn: () => api(AGENTE_AJUSTES, { metodo: 'PATCH', datos: v }),
    onSuccess: (ajustes) => {
      cliente.setQueryData(['mi-agente'], (previo) => previo && { ...previo, ...ajustes })
      setBorrador(null)
      aviso('Ajustes guardados: el Stick los aplicará en unos segundos')
    },
    onError: (e) => aviso(e.message),
  })

  return (
    <section className="dispositivo-ajustes">
      <h4>Ajustes del Stick</h4>
      <label className="ajuste-volumen">
        <span><Volume2 size={15} /> Volumen de la voz <b>{v.volumen}%</b></span>
        <input type="range" min={0} max={100} step={5} value={v.volumen}
          onChange={(e) => setV({ ...v, volumen: Number(e.target.value) })} />
      </label>
      <div className="ajuste-carita">
        <CaritaPrevia carita={v.carita} />
        <label className="flex1">Carita en pantalla
          <Selector value={v.carita} onChange={(e) => setV({ ...v, carita: e.target.value })}>
            {CARITAS.map((c) => <option key={c.valor} value={c.valor} data-detalle={c.detalle}>{c.texto}</option>)}
          </Selector>
        </label>
      </div>
      {cambiado && (
        <div className="acciones">
          <button className="btn ghost" onClick={() => setBorrador(null)}>Descartar</button>
          <button className="btn" disabled={guardar.isPending} onClick={() => guardar.mutate()}>Guardar ajustes</button>
        </div>
      )}
    </section>
  )
}

// Calidad de la señal Wi-Fi a partir de los dBm que reporta el Stick
function calidad(dbm) {
  if (dbm == null) return null
  return dbm >= -60 ? { texto: 'Buena', clase: 'ok' } : dbm >= -72 ? { texto: 'Regular', clase: 'warn' } : { texto: 'Débil', clase: 'bad' }
}

// Red Wi-Fi del Stick: a cuál está conectado, cuáles tiene guardadas, y agregar o quitar redes. Nunca muestra la IP.
// Las contraseñas solo viajan al Stick: el servidor las borra en cuanto se las entrega.
function RedStick() {
  const cliente = useQueryClient()
  const [nueva, setNueva] = useState(null) // formulario abierto: { ssid, clave }
  const { data: red } = useQuery({
    queryKey: ['agente-redes'], queryFn: () => api(AGENTE_REDES),
    // Mientras haya cambios por entregar se consulta seguido para ver cuando el Stick los aplica
    refetchInterval: (q) => (q.state.data?.pendientes?.length ? 5000 : 30000),
  })

  const cambiar = useMutation({
    mutationFn: (datos) => api(AGENTE_REDES, { metodo: 'POST', datos }),
    onSuccess: (r, datos) => {
      cliente.setQueryData(['agente-redes'], r)
      if (datos.accion === 'agregar') setNueva(null)
      aviso(datos.accion === 'agregar' ? `Red «${datos.ssid}» enviada al Stick` : `Red «${datos.ssid}» se quitará del Stick`)
    },
    onError: (e) => aviso(e.message),
  })

  const quitar = async (ssid) => {
    const actual = ssid === red?.actual
    if (await confirmar({ titulo: 'Quitar red', aceptar: 'Quitar', peligro: true,
      mensaje: actual ? `El Stick está conectado a «${ssid}». Seguirá conectado hasta que pierda la señal, pero ya no volverá a usarla.`
        : `¿Quitar «${ssid}» de las redes guardadas del Stick?` })) cambiar.mutate({ accion: 'quitar', ssid })
  }

  if (!red) return null
  const senal = calidad(red.senal)
  const pendiente = (ssid) => red.pendientes.find((p) => p.ssid === ssid)
  const nombres = [...new Set([...red.guardadas, ...red.pendientes.filter((p) => p.accion === 'agregar').map((p) => p.ssid)])]

  return (
    <section className="dispositivo-ajustes dispositivo-red">
      <h4><Wifi size={15} /> Red Wi-Fi</h4>
      <p className="red-actual">
        {red.actual ? <>Conectado a <b>{red.actual}</b>{senal && <span className={`tag ${senal.clase}`}>Señal {senal.texto.toLowerCase()}</span>}</>
          : 'El Stick todavía no reporta su red. Aparecerá en cuanto se conecte.'}
      </p>
      {nombres.length > 0 && (
        <ul className="redes-guardadas">
          {nombres.map((ssid) => {
            const p = pendiente(ssid)
            return (
              <li key={ssid}>
                <span className="flex1">{ssid}{ssid === red.actual && <span className="sub"> · en uso</span>}</span>
                {p && <span className="tag">{p.accion === 'agregar' ? 'Por enviar' : 'Por quitar'}</span>}
                {p?.accion !== 'quitar' && (
                  <button type="button" className="btn-icono" title={`Quitar ${ssid}`} aria-label={`Quitar ${ssid}`}
                    disabled={cambiar.isPending} onClick={() => quitar(ssid)}><Trash2 size={15} /></button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {nueva ? (
        <form className="frm red-nueva" onSubmit={(e) => { e.preventDefault(); cambiar.mutate({ accion: 'agregar', ...nueva }) }}>
          <label className="w">Nombre de la red *
            <input value={nueva.ssid} maxLength={32} autoFocus required onChange={(e) => setNueva({ ...nueva, ssid: e.target.value })} />
          </label>
          <label className="w">Contraseña
            <input type="password" value={nueva.clave} maxLength={63} autoComplete="new-password" placeholder="Vacía si la red es abierta"
              onChange={(e) => setNueva({ ...nueva, clave: e.target.value })} />
          </label>
          <p className="sub">Solo redes de 2.4 GHz: el Stick no puede usar las de 5 GHz.</p>
          <div className="acciones">
            <button type="button" className="btn ghost" onClick={() => setNueva(null)}>Cancelar</button>
            <button className="btn" disabled={cambiar.isPending || !nueva.ssid.trim()}>Agregar red</button>
          </div>
        </form>
      ) : (
        <button className="btn ghost" onClick={() => setNueva({ ssid: '', clave: '' })}><Plus size={15} /> Agregar red</button>
      )}
    </section>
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
