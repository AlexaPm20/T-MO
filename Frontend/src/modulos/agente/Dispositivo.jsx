// Librerías
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cpu, KeyRound, Unlink } from 'lucide-react'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_CLAVE, M5_VINCULAR, MI_AGENTE } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'

// Utilidades
import { fechaHora } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import GuiaM5 from './GuiaM5'

// Dispositivo M5Stack S3 vinculado al usuario
export function MiDispositivo({ esLider }) {
  const cliente = useQueryClient()
  const [vinculando, setVinculando] = useState(false)
  const [clave, setClave] = useState(null) // se muestra una sola vez
  const { data: agente, isLoading } = useQuery({ queryKey: ['mi-agente'], queryFn: () => api(MI_AGENTE), refetchInterval: 15_000 })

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
      <GuiaM5 />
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
          {!agente.portatil && !agente.tiene_clave && <p className="nota aviso-clave">El dispositivo aún no tiene clave: genera una para configurarla en el ESP.</p>}
          <div className="dispositivo-acciones">
            {!agente.portatil && <button className="btn ghost" disabled={generarClave.isPending} onClick={pedirClave}><KeyRound size={15} /> {agente.tiene_clave ? 'Generar clave nueva' : 'Generar clave'}</button>}
            <button className="btn ghost peligro-suave" disabled={desvincular.isPending} onClick={pedirDesvincular}><Unlink size={15} /> Desvincular</button>
          </div>
        </>
      ) : (
        <div className="vacio">
          <span className="dispositivo-icono"><Cpu size={22} /></span>
          <p>No tienes un dispositivo vinculado.</p>
          <button className="btn" onClick={() => setVinculando('m5')}>Vincular M5StickS3</button>
        </div>
      )}
      {!agente && !isLoading && <button type="button" className="btn ghost" onClick={() => setVinculando('manual')}>Vincular puente anterior</button>}
      <p className="nota dispositivo-nota">
        El M5StickS3 permite consultar por voz, escuchar la respuesta y leerla en su pantalla. Vincúlalo desde la misma instalación de T-MO que configuraste en el dispositivo.
      </p>
      {agente && !agente.portatil && <p className="nota dispositivo-nota">
        El dispositivo solo captura y reproduce audio; la transcripción, la interpretación y la respuesta se procesan en el servidor con los permisos de tu cuenta.
        {!esLider && ' Las acciones cotidianas se ejecutan solas; reasignar trabajo de otra persona espera a que un líder la acepte.'}
      </p>}
      {vinculando === 'm5' && <FormCodigoM5 onCerrar={() => setVinculando(false)} />}
      {vinculando === 'manual' && <FormVincular onCerrar={() => setVinculando(false)} onClave={setClave} />}
      {clave && <ClaveDispositivo clave={clave} identificador={agente?.identificador_dispositivo} onCerrar={() => setClave(null)} />}
    </div>
  )
}

function FormCodigoM5({ onCerrar }) {
  const cliente = useQueryClient()
  const [codigo, setCodigo] = useState('')
  const [nombre, setNombre] = useState('Mi M5StickS3')
  const vincular = useMutation({
    mutationFn: () => api(M5_VINCULAR, { metodo: 'POST', datos: { codigo, nombre: nombre.trim() } }),
    onSuccess: (agente) => {
      cliente.setQueryData(['mi-agente'], agente)
      cliente.invalidateQueries({ queryKey: ['mi-agente'] })
      aviso('Dispositivo vinculado. Espera a que el M5 confirme la conexión.')
      onCerrar()
    },
    onError: (e) => aviso(e.message),
  })
  return (
    <Modal titulo="Vincular M5StickS3" ancho={460} onCerrar={onCerrar}>
      <p className="sub">Pulsa <strong>A</strong> en el M5 y escribe el código de ocho dígitos que aparece en su pantalla. El código vence a los cinco minutos.</p>
      <details>
        <summary>Configurar el Wi-Fi por primera vez</summary>
        <p className="sub">Mantén <strong>B</strong> presionado, conéctate a la red <strong>TMO-…</strong> con la clave de la pantalla y abre <strong>192.168.4.1</strong>. Elige el Wi-Fi e introduce la URL de T-MO o la IP privada de la instalación local.</p>
      </details>
      <form className="frm" onSubmit={(e) => { e.preventDefault(); if (!vincular.isPending) vincular.mutate() }}>
        <label className="w">Código del M5
          <input autoFocus inputMode="numeric" required pattern="[0-9]{8}" maxLength={8} value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/[^0-9]/g, ''))} />
        </label>
        <label className="w">Nombre del dispositivo
          <input required maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <div className="acciones w">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={vincular.isPending || codigo.length !== 8 || !nombre.trim()}>
            {vincular.isPending ? 'Vinculando…' : 'Vincular'}
          </button>
        </div>
      </form>
    </Modal>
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
