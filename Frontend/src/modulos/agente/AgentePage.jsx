import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../conexion/cliente'
import Encabezado from '../../componentes/Encabezado'
import { MI_AGENTE } from '../api'

export default function AgentePage() {
  const cliente = useQueryClient()
  const consulta = useQuery({ queryKey: ['mi-agente'], queryFn: () => api(MI_AGENTE), refetchInterval: 30000 })
  const [nombre, setNombre] = useState('')
  const [identificador, setIdentificador] = useState('')
  const [credencial, setCredencial] = useState('')
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    const intervalo = setInterval(() => setAhora(Date.now()), 30000)
    return () => clearInterval(intervalo)
  }, [])
  const registrar = useMutation({ mutationFn: () => api(MI_AGENTE, { metodo: 'POST', datos: { nombre: nombre.trim(), identificador_dispositivo: identificador.trim() } }), onSuccess: () => cliente.invalidateQueries({ queryKey: ['mi-agente'] }) })
  const generar = useMutation({ mutationFn: () => api('agente/credencial/', { metodo: 'POST' }), onSuccess: (r) => setCredencial(r.credencial) })
  const revocar = useMutation({ mutationFn: () => api('agente/credencial/', { metodo: 'DELETE' }), onSuccess: () => { setCredencial(''); cliente.invalidateQueries({ queryKey: ['mi-agente'] }) } })
  const agente = consulta.data
  const conectado = agente?.ultima_conexion && ahora - new Date(agente.ultima_conexion).getTime() < 90000
  const error = consulta.error || registrar.error || generar.error || revocar.error
  return <>
    <Encabezado titulo="Mi agente" sub="Vincula un dispositivo con tu cuenta." />
    {error && <p className="error" role="alert">{error.message}</p>}
    {consulta.isPending ? <p role="status">Cargando dispositivo…</p> : !consulta.isError && <div className="card">
      {agente ? <>
        <h2>{agente.nombre}</h2><p>Identificador: {agente.identificador_dispositivo}</p>
        <p>{conectado ? 'Con actividad reciente' : 'Sin actividad reciente'} · Último contacto: {agente.ultima_conexion ? new Date(agente.ultima_conexion).toLocaleString('es-MX') : 'Aún no hay conexión'}</p>
        <p>Genera una credencial e instálala en tu dispositivo mediante una conexión local. Al generar otra, la anterior deja de funcionar.</p>
        <div className="row envuelve"><button className="btn" disabled={generar.isPending || revocar.isPending} onClick={() => { if (window.confirm('¿Generar una credencial y reemplazar la anterior?')) generar.mutate() }}>Generar credencial</button>
          <button className="btn ghost" disabled={revocar.isPending || generar.isPending} onClick={() => { if (window.confirm('¿Revocar el acceso del dispositivo?')) revocar.mutate() }}>Revocar acceso</button></div>
        {credencial && <div className="nota mt"><p>Se muestra una sola vez. No la compartas ni la guardes en el repositorio.</p><textarea readOnly aria-label="Credencial del dispositivo" value={credencial} /><button className="btn ghost" onClick={() => setCredencial('')}>Ocultar credencial</button></div>}
      </> : <form onSubmit={(e) => { e.preventDefault(); registrar.mutate() }}><div className="frm">
        <label className="w">Nombre del dispositivo<input required maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label className="w">Identificador del dispositivo<input required maxLength={64} value={identificador} onChange={(e) => setIdentificador(e.target.value)} /></label>
      </div><button className="btn" disabled={registrar.isPending}>Registrar dispositivo</button></form>}
      <p className="sub mt">Esta primera versión permite autenticar el dispositivo y consultar tus pendientes. La voz y la interpretación con IA todavía no están conectadas.</p>
    </div>}
  </>
}
