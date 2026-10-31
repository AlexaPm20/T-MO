// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { REUNIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import { aviso } from '../../componentes/aviso'
import Modal from '../../componentes/Modal'

// Utilidades
import { hoyIso } from '../../utilidades/formato'

// Agenda o propone una reunión
export default function FormReunion({ fechaInicial, proyectoId, miembros, esLider, onCerrar, onGuardada }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const [v, setV] = useState({ titulo: '', fecha: fechaInicial, hora: '10:00', modalidad: 'presencial', notas: '',
    participantes: [usuario.id] })
  const [error, setError] = useState('')
  const cambiar = (campo) => (e) => setV({ ...v, [campo]: e.target.value })
  const alternar = (id) => setV({ ...v, participantes: v.participantes.includes(id)
    ? v.participantes.filter((p) => p !== id) : [...v.participantes, id] })

  const guardar = useMutation({
    mutationFn: () => api(REUNIONES, { metodo: 'POST', datos: { ...v, titulo: v.titulo.trim(), proyecto: proyectoId } }),
    onSuccess: (reunion) => {
      for (const clave of ['reuniones', 'calendario', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(reunion.estado === 'aprobada' ? 'Reunión agendada' : 'Propuesta enviada al líder')
      onGuardada(reunion.fecha)
      onCerrar()
    },
    onError: (e) => setError(e.message),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!v.titulo.trim()) return setError('Completa: título')
    if (!v.fecha || !v.hora) return setError('Completa la fecha y la hora.')
    if (v.fecha < hoyIso()) return setError('La fecha no puede estar en el pasado.')
    setError('')
    guardar.mutate()
  }

  return (
    <Modal titulo={esLider ? 'Agendar reunión' : 'Proponer reunión'} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <div className="frm">
          <label className="w">Título *<input value={v.titulo} onChange={cambiar('titulo')} autoFocus /></label>
          <label>Fecha *<input type="date" value={v.fecha} min={hoyIso()} onChange={cambiar('fecha')} /></label>
          <label>Hora *<input type="time" value={v.hora} onChange={cambiar('hora')} /></label>
          <label>Modalidad *
            <select value={v.modalidad} onChange={cambiar('modalidad')}>
              <option value="presencial">Presencial</option>
              <option value="virtual">Virtual</option>
            </select>
          </label>
          <fieldset className="w" style={{ border: 0, padding: 0 }}>
            <legend className="lbl">Participantes</legend>
            <div className="chk">
              {miembros.map((m) => (
                <label key={m.id}>
                  <input type="checkbox" checked={v.participantes.includes(m.id)} onChange={() => alternar(m.id)} /> {m.nombre}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="w">Notas<textarea rows={3} value={v.notas} onChange={cambiar('notas')} /></label>
          {!esLider && (
            <p className="w nota">El líder recibirá tu propuesta para aprobarla o rechazarla. Mientras tanto aparece en el calendario como propuesta.</p>
          )}
        </div>
        <p className="error" role="alert">{error}</p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending}>{esLider ? 'Agendar reunión' : 'Enviar propuesta'}</button>
        </div>
      </form>
    </Modal>
  )
}
