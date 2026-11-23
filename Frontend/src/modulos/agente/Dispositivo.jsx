// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight, Cpu, KeyRound, Link2, LoaderCircle, RefreshCw, Trash2, Unlink, Usb, Volume2, Wifi, WifiHigh, WifiLow, WifiOff } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_ACTUALIZAR, AGENTE_AJUSTES, AGENTE_CLAVE, AGENTE_REDES, AGENTE_VINCULAR, MI_AGENTE } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'
import Selector from '../../componentes/Selector'
import { webSerialDisponible } from './serial'

// Utilidades
import { fechaHora } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import { obligatorio } from '../../utilidades/reglas'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import Desplegable from '../Desplegable'

// El instalador (y esptool-js) solo se descarga al abrirlo
const InstalarStick = lazy(() => import('./InstalarStick'))

// Dispositivo M5Stack S3 vinculado al usuario
export function MiDispositivo({ esLider }) {
  const cliente = useQueryClient()
  const [vinculando, setVinculando] = useState(false)
  const [instalando, setInstalando] = useState(false)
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
      {isLoading ? <Esqueleto forma="lista" filas={3} etiqueta="Cargando tu dispositivo" /> : agente ? (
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
          <RedStick />
          <AjustesStick agente={agente} />
          <FirmwareStick agente={agente} />
          <div className="dispositivo-acciones">
            <button className="btn ghost" onClick={() => setVinculando(true)}><Link2 size={16} /> Vincular con código</button>
            <button className="btn ghost peligro-suave" disabled={desvincular.isPending} aria-busy={desvincular.isPending} onClick={pedirDesvincular}><Unlink size={16} /> Desvincular</button>
          </div>
          <details className="dispositivo-avanzado">
            <summary>Opciones avanzadas</summary>
            <p className="sub">Solo si configuras el dispositivo a mano: genera una clave para escribirla en su configuración.</p>
            <button className="btn ghost" disabled={generarClave.isPending} aria-busy={generarClave.isPending} onClick={pedirClave}><KeyRound size={16} /> {agente.tiene_clave ? 'Generar clave nueva' : 'Generar clave'}</button>
          </details>
        </>
      ) : (
        <EstadoContenido compacto icono={Cpu} titulo="No tienes un dispositivo vinculado." descripcion="Cada usuario puede vincular un M5Stack S3."
          pie={webSerialDisponible()
            ? '¿Stick nuevo o sin T-MO? Conéctalo por USB: el instalador lo prepara y lo liga a tu cuenta.'
            : 'Para instalar un Stick nuevo por USB abre esta página en Chrome o Edge: Firefox no permite conectar dispositivos USB.'}>
          <button className="btn" onClick={() => setVinculando(true)}>Vincular dispositivo</button>
          <button className="btn ghost" disabled={!webSerialDisponible()} onClick={() => setInstalando(true)}><Usb size={16} /> Instalar en un Stick nuevo</button>
        </EstadoContenido>
      )}
      <p className="nota dispositivo-nota">
        El dispositivo solo captura y reproduce audio; la transcripción, la interpretación y la respuesta se procesan en el servidor con los permisos de tu cuenta.
        {!esLider && ' Las acciones cotidianas se ejecutan solas; reasignar trabajo de otra persona espera a que un líder la acepte.'}
      </p>
      {vinculando && <FormVincular onCerrar={() => setVinculando(false)} onClave={setClave} />}
      {instalando && <Suspense fallback={null}><InstalarStick onCerrar={() => setInstalando(false)} /></Suspense>}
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
  const revisar = () => ({ codigo: codigo.length !== 6 ? 'Escribe los 6 dígitos que muestra el dispositivo.' : '' })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)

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
    if (!validar(revisar())) return
    vincular.mutate()
  }

  return (
    <Modal titulo="Vincular dispositivo" ancho={480} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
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
          <button className="btn" disabled={vincular.isPending} aria-busy={vincular.isPending}><Link2 size={16} /> Vincular</button>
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
  const revisar = () => ({
    nombre: obligatorio(v.nombre, 'Escribe el nombre del dispositivo.'),
    identificador: obligatorio(v.identificador, 'Escribe el identificador del dispositivo.'),
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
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
    if (!validar(revisar())) return
    guardar.mutate()
  }

  return (
    <Modal titulo="Vincular a mano" ancho={480} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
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
          <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending}>Vincular</button>
        </div>
      </form>
    </Modal>
  )
}


const CARITAS = [
  { valor: 'consola', texto: 'Consola', detalle: 'Pantallita amigable con mejillas y antena' },
  { valor: 'clasica', texto: 'Clásica', detalle: 'Ojos redondos y sonrisa' },
  { valor: 'robot', texto: 'Robot', detalle: 'Ojos cuadrados y boca de rejilla' },
  { valor: 'gatito', texto: 'Gatito', detalle: 'Orejas, bigotes y boca de gato' },
  { valor: 'minimal', texto: 'Minimal', detalle: 'Solo dos líneas y la boca' },
]

// Paletas para la pantalla del Stick (en mayúsculas, como las guarda el servidor). Los fondos son oscuros y profundos
// para que la carita, siempre en un tono claro, resalte en la pantalla
const FONDOS = [
  { valor: '#0B1220', texto: 'Azul noche' }, { valor: '#0F2A6B', texto: 'Azul profundo' },
  { valor: '#0B3B3A', texto: 'Verde azulado' }, { valor: '#0E3B1F', texto: 'Verde bosque' },
  { valor: '#2E1065', texto: 'Morado profundo' }, { valor: '#5B0B2E', texto: 'Vino' },
  { valor: '#5A1E05', texto: 'Naranja quemado' }, { valor: '#1F2937', texto: 'Grafito' },
]
const COLORES = [
  { valor: '#FFFFFF', texto: 'Blanco' }, { valor: '#FDE68A', texto: 'Amarillo' }, { valor: '#A7F3D0', texto: 'Menta' },
  { valor: '#BAE6FD', texto: 'Celeste' }, { valor: '#FBCFE8', texto: 'Rosa' }, { valor: '#FDBA74', texto: 'Durazno' },
  { valor: '#22C55E', texto: 'Verde' }, { valor: '#DDD6FE', texto: 'Lila' },
]
// Zona horaria de la hora en reposo; vacía: hora del Pacífico con su horario de verano
const ZONAS = [
  { valor: '', texto: 'Pacífico (Tijuana)', detalle: 'Con horario de verano' },
  { valor: '-420', texto: 'Montaña', detalle: 'UTC−7' }, { valor: '-360', texto: 'Centro', detalle: 'UTC−6' },
  { valor: '-300', texto: 'Sureste', detalle: 'UTC−5' },
]

// Vista previa simple de cada carita con los colores elegidos (la versión animada la dibuja el Stick)
function CaritaPrevia({ carita, fondo = '#0B1220', color = '#FFFFFF' }) {
  return (
    <svg className="carita-previa" viewBox="0 0 80 60" aria-hidden="true" style={{ '--cara-fondo': fondo, '--cara-color': color }}>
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
      </> : carita === 'consola' ? <>
        <path className="trazo" d="M40 9v-5" /><circle className="rasgo" cx="40" cy="4" r="2" />
        <rect className="rasgo" x="22" y="20" width="7" height="10" rx="3.5" /><rect className="rasgo" x="51" y="20" width="7" height="10" rx="3.5" />
        <circle className="mejilla" cx="16" cy="36" r="4" /><circle className="mejilla" cx="64" cy="36" r="4" />
        <path className="trazo" d="M31 38q9 9 18 0" />
      </> : <>
        <circle className="rasgo" cx="26" cy="24" r="6" /><circle className="rasgo" cx="54" cy="24" r="6" />
        <path className="trazo" d="M28 38q12 10 24 0" />
      </>}
    </svg>
  )
}

// Interruptor compacto de encendido y apagado: texto a la izquierda, switch azul a la derecha, en una sola línea
function Conmutador({ etiqueta, detalle, valor, onCambio }) {
  return (
    <div className="conmutador-fila">
      <span>{etiqueta}{detalle && <small>{detalle}</small>}</span>
      <button type="button" role="switch" aria-checked={valor} aria-label={etiqueta} className="conmutador" onClick={() => onCambio(!valor)}>
        <span aria-hidden="true" />
      </button>
    </div>
  )
}

// Muestras de color para elegir uno de la paleta
function Muestras({ etiqueta, opciones, valor, onCambio }) {
  return (
    <div className="ajuste-muestras" role="radiogroup" aria-label={etiqueta}>
      <span>{etiqueta}</span>
      <div>
        {opciones.map((o) => (
          <button key={o.valor} type="button" role="radio" aria-checked={valor === o.valor} title={o.texto} aria-label={o.texto}
            className="muestra" style={{ background: o.valor }} onClick={() => onCambio(o.valor)} />
        ))}
      </div>
    </div>
  )
}

const AJUSTES = ['volumen', 'carita', 'fondo', 'color', 'animaciones', 'hora', 'zona_minutos']

// Volumen, carita, colores, animaciones y hora del Stick: se guardan en el servidor y el servidor le avisa al
// dispositivo para que los tome en segundos
function AjustesStick({ agente }) {
  const cliente = useQueryClient()
  // Borrador solo mientras hay cambios sin guardar; si no, se muestra lo guardado
  const [borrador, setBorrador] = useState(null)
  const guardado = {
    volumen: agente.volumen ?? 70, carita: agente.carita ?? 'consola', fondo: agente.fondo ?? '#0B1220',
    color: agente.color ?? '#FFFFFF', animaciones: agente.animaciones ?? true, hora: agente.hora ?? true,
    zona_minutos: agente.zona_minutos ?? null,
  }
  const v = borrador ?? guardado
  const setV = setBorrador
  const cambiado = Boolean(borrador) && AJUSTES.some((c) => v[c] !== guardado[c])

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
        <CaritaPrevia carita={v.carita} fondo={v.fondo} color={v.color} />
        <label className="flex1">Carita en pantalla
          <Selector value={v.carita} onChange={(e) => setV({ ...v, carita: e.target.value })}>
            {CARITAS.map((c) => <option key={c.valor} value={c.valor} data-detalle={c.detalle}>{c.texto}</option>)}
          </Selector>
        </label>
      </div>
      <Muestras etiqueta="Fondo de la pantalla" opciones={FONDOS} valor={v.fondo} onCambio={(fondo) => setV({ ...v, fondo })} />
      <Muestras etiqueta="Color de la carita" opciones={COLORES} valor={v.color} onCambio={(color) => setV({ ...v, color })} />
      <div className="ajuste-interruptores">
        <Conmutador etiqueta="Animaciones en reposo" detalle="Mira a los lados, bosteza y se duerme si no lo usas"
          valor={v.animaciones} onCambio={(animaciones) => setV({ ...v, animaciones })} />
        <Conmutador etiqueta="Hora en reposo" detalle="La muestra en pequeño mientras descansa"
          valor={v.hora} onCambio={(hora) => setV({ ...v, hora })} />
        <Desplegable abierto={v.hora}>
          <label className="ajuste-zona">Zona horaria
            <Selector value={v.zona_minutos == null ? '' : String(v.zona_minutos)}
              onChange={(e) => setV({ ...v, zona_minutos: e.target.value === '' ? null : Number(e.target.value) })}>
              {ZONAS.map((z) => <option key={z.valor} value={z.valor} data-detalle={z.detalle}>{z.texto}</option>)}
            </Selector>
          </label>
        </Desplegable>
      </div>
      {/* Descartar y Guardar se despliegan al cambiar algo y se pliegan al guardar o descartar */}
      <Desplegable abierto={cambiado}>
        <div className="acciones">
          <button className="btn ghost" onClick={() => setBorrador(null)}>Descartar</button>
          <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending} onClick={() => guardar.mutate()}>Guardar ajustes</button>
        </div>
      </Desplegable>
    </section>
  )
}

// Firmware del Stick: si el servidor tiene una versión más nueva, se actualiza por Wi-Fi con un botón
function FirmwareStick({ agente }) {
  const cliente = useQueryClient()
  const alDia = agente.version_firmware && agente.version_firmware === agente.firmware_disponible
  const actualizando = agente.actualizar_pendiente
  // Mientras se actualiza se consulta seguido para ver cuando termina
  useQuery({ queryKey: ['mi-agente'], queryFn: () => api(MI_AGENTE), enabled: actualizando, refetchInterval: 5000 })
  const conectado = agente.estado_conexion === 'conectado'

  const actualizar = useMutation({
    mutationFn: () => api(AGENTE_ACTUALIZAR, { metodo: 'POST' }),
    onSuccess: (r) => {
      cliente.setQueryData(['mi-agente'], r)
      aviso('El Stick está descargando la actualización; se reiniciará solo')
    },
    onError: (e) => aviso(e.message),
  })

  return (
    <section className="dispositivo-ajustes dispositivo-firmware">
      <div className="red-cab">
        <h4><RefreshCw size={15} /> Firmware</h4>
        <span className={`tag ${alDia ? 'ok' : 'warn'}`}>
          {actualizando ? 'Actualizando…' : alDia ? 'Al día' : agente.version_firmware ? 'Hay una actualización' : 'Sin reportar'}
        </span>
      </div>
      {agente.error_actualizacion && <p className="nota red-aviso error" role="alert">No se pudo actualizar: {agente.error_actualizacion}</p>}
      {!alDia && !actualizando && conectado && (
        <button className="btn ghost escala-entrada" disabled={actualizar.isPending} aria-busy={actualizar.isPending} onClick={() => actualizar.mutate()}>
          <RefreshCw size={15} /> Actualizar Stick
        </button>
      )}
      {!alDia && !conectado && !actualizando && <p className="sub firmware-nota aparece">Enciende el Stick para poder actualizarlo por Wi-Fi.</p>}
    </section>
  )
}

// Calidad de la señal Wi-Fi a partir de los dBm que reporta el Stick, con el ícono de barras que le corresponde
function calidad(dbm) {
  if (dbm == null) return null
  return dbm >= -60 ? { texto: 'Buena', clase: 'ok', Icono: Wifi } : dbm >= -72 ? { texto: 'Regular', clase: 'warn', Icono: WifiHigh }
    : { texto: 'Débil', clase: 'bad', Icono: WifiLow }
}

// Red Wi-Fi del Stick: a cuál está conectado y si elige solo la mejor red o una en específico. Las redes llegan solas
// (programa de la computadora por USB o instalador); desde la web solo se elige una o se quita de las guardadas.
// Nunca muestra la IP. Las contraseñas solo viajan al Stick: el servidor las borra al entregarlas.
const AUTOMATICA = '__automatica__'

function RedStick() {
  const cliente = useQueryClient()
  const [elegida, setElegida] = useState(null) // opción del menú; null: la que está aplicada
  const { data: red, isLoading: cargandoRed } = useQuery({
    queryKey: ['agente-redes'], queryFn: () => api(AGENTE_REDES),
    // Mientras haya cambios por entregar o un cambio de red en curso se consulta seguido
    refetchInterval: (q) => {
      const d = q.state.data
      return d?.pendientes?.length || (d?.preferida && d.preferida !== d.actual && !d.error) ? 4000 : 15000
    },
  })

  const cambiar = useMutation({
    mutationFn: (datos) => api(AGENTE_REDES, { metodo: 'POST', datos }),
    onSuccess: (r, datos) => {
      cliente.setQueryData(['agente-redes'], r)
      setElegida(null)
      aviso({
        quitar: `La red «${datos.ssid}» se quitará del Stick`,
        conectar: `El Stick se cambiará a «${datos.ssid}» en unos segundos`,
        automatica: 'El Stick elegirá la red con mejor señal',
      }[datos.accion])
    },
    onError: (e) => aviso(e.message),
  })

  // Mientras consulta, renglones grises en su lugar para que lo de abajo no salte al llegar
  if (!red) return cargandoRed ? <Esqueleto forma="detalle" filas={2} etiqueta="Consultando las redes del Stick" /> : null
  const enLinea = red.en_linea // el servidor lo calcula: dio señal en los últimos 2 minutos
  const senal = enLinea ? calidad(red.senal) : null
  const IconoRed = enLinea ? (senal?.Icono ?? Wifi) : WifiOff
  const pendiente = (ssid) => red.pendientes.find((p) => p.ssid === ssid)
  const nombres = [...new Set([...red.guardadas, ...red.pendientes.filter((p) => p.accion === 'agregar').map((p) => p.ssid)])]
  const modo = red.preferida ?? AUTOMATICA
  const seleccion = elegida ?? modo
  const esRed = seleccion !== AUTOMATICA && nombres.includes(seleccion)
  const pendienteRed = red.preferida && red.preferida !== red.actual && !red.error
  const yaAplicada = seleccion === modo
  const porQuitar = esRed && pendiente(seleccion)?.accion === 'quitar'

  const detalle = (ssid) => [
    ssid === red.actual && enLinea && 'En uso', ssid === red.preferida && 'Elegida',
    pendiente(ssid) && (pendiente(ssid).accion === 'agregar' ? 'Por enviar' : 'Por quitar'),
  ].filter(Boolean).join(' · ') || undefined

  const aplicar = () => cambiar.mutate(seleccion === AUTOMATICA ? { accion: 'automatica' } : { accion: 'conectar', ssid: seleccion })

  const quitar = async () => {
    const enUso = seleccion === red.actual
    if (await confirmar({ titulo: 'Quitar red', aceptar: 'Quitar', peligro: true,
      mensaje: enUso ? `El Stick está conectado a «${seleccion}». Seguirá conectado hasta que pierda la señal, pero ya no volverá a usarla.`
        : `¿Quitar «${seleccion}» de las redes guardadas del Stick?` })) cambiar.mutate({ accion: 'quitar', ssid: seleccion })
  }

  return (
    <section className="dispositivo-ajustes dispositivo-red" aria-labelledby="titulo-red">
      <div className="red-cab">
        <h4 id="titulo-red"><Wifi size={15} /> Red Wi-Fi</h4>
        {senal && <span className={`tag ${senal.clase}`}>Señal {senal.texto.toLowerCase()}</span>}
        {!enLinea && <span className="tag">Sin conexión</span>}
      </div>

      <div className={`red-actual-tarjeta${enLinea && red.actual ? ' activa' : ''}`}>
        <span className="red-icono" aria-hidden="true"><IconoRed size={20} /></span>
        <div className="red-actual-texto">
          <small>{enLinea ? 'Conectado a' : red.actual ? 'Última red conocida' : 'Red actual'}</small>
          <b title={red.actual ?? undefined}>{red.actual ?? 'Todavía no la reporta'}</b>
          <span>{red.preferida ? <>Modo: <b>red elegida</b></> : <>Modo: <b>automático</b>, la de mejor señal</>}</span>
        </div>
      </div>

      {pendienteRed && enLinea && <p className="red-aviso" role="status"><LoaderCircle className="giro" size={14} /> Cambiando a «{red.preferida}»…</p>}
      {pendienteRed && !enLinea && <p className="red-aviso" role="status">Se cambiará a «{red.preferida}» en cuanto el Stick se conecte.</p>}
      {red.error && <p className="red-aviso error" role="alert">No se pudo conectar a «{red.error}». Sigue en automático y la volverá a intentar al reconectarse.</p>}

      <div className="red-elegir">
        <label className="red-menu">Conectarse a
          <Selector value={seleccion} onChange={(e) => setElegida(e.target.value)}>
            <option value={AUTOMATICA} data-detalle={modo === AUTOMATICA ? 'Activo' : 'La de mejor señal'}>Automático</option>
            {nombres.map((ssid) => <option key={ssid} value={ssid} data-detalle={detalle(ssid)}>{ssid}</option>)}
          </Selector>
        </label>
        {!yaAplicada && (
          <button className="btn escala-entrada" disabled={cambiar.isPending || porQuitar} onClick={aplicar}>
            <ArrowLeftRight size={16} /> {seleccion === AUTOMATICA ? 'Usar automático' : 'Usar esta red'}
          </button>
        )}
      </div>

      {esRed && !porQuitar && (
        <div className="red-enlaces aparece">
          <button type="button" className="enlace peligro" disabled={cambiar.isPending} onClick={quitar}>
            <Trash2 size={16} /> Quitar «{seleccion}» de las guardadas
          </button>
        </div>
      )}
      <p className="sub red-nota">Las redes llegan solas: conecta el Stick por USB a tu computadora con el programa de T-MO y recibe sus redes de 2.4 GHz.</p>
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
