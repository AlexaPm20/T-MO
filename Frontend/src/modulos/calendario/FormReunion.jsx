// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { REUNION, REUNIONES } from '../api'

// Sesión
import { useSesion } from '../../auth/contexto'

// Componentes
import TextoAviso from '../TextoAviso'
import { aviso } from '../../componentes/aviso'
import ErrorCampo from '../../componentes/ErrorCampo'
import SelectorFecha from '../../componentes/SelectorFecha'
import Modal from '../../componentes/Modal'

// Utilidades
import { hoyIso } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import { obligatorio } from '../../utilidades/reglas'
import Selector from '../../componentes/Selector'

// Agenda o propone una reunión (con `reunion` la edita). Desde una minuta llega con datos iniciales
// (título, hora, notas y participantes)
export default function FormReunion({ fechaInicial, proyectoId, miembros, esLider, onCerrar, onGuardada,
  inicial = {}, reunion = null }) {
  const { usuario } = useSesion()
  const cliente = useQueryClient()
  const [v, setV] = useState(() => ({ titulo: '', fecha: fechaInicial, hora: '10:00', modalidad: 'presencial', notas: '',
    enlace: '',
    ...(reunion || inicial), participantes: reunion?.participantes?.length ? reunion.participantes
      : inicial.participantes?.length ? inicial.participantes : [usuario.id] }))
  const revisar = () => ({
    titulo: obligatorio(v.titulo, 'Escribe el título de la reunión.'),
    fecha: !v.fecha ? 'Elige la fecha.' : v.fecha < hoyIso() ? 'La fecha no puede estar en el pasado.' : '',
    hora: !v.hora ? 'Elige la hora.' : '',
    participantes: !v.participantes.length ? 'Elige al menos un participante.' : '',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)
  const asignar = (campo) => (valor) => {
    setV({ ...v, [campo]: valor })
    limpiar(campo)
  }
  const cambiar = (campo) => (e) => asignar(campo)(e.target.value)
  const todos = miembros.length > 0 && miembros.every((m) => v.participantes.includes(m.id))
  const alternar = (id) => {
    limpiar('participantes')
    setV({ ...v, participantes: v.participantes.includes(id)
      ? v.participantes.filter((p) => p !== id) : [...v.participantes, id] })
  }

  const guardar = useMutation({
    mutationFn: () => api(reunion ? REUNION(reunion.id) : REUNIONES, {
      metodo: reunion ? 'PUT' : 'POST', datos: { ...v, titulo: v.titulo.trim(), proyecto: proyectoId } }),
    onSuccess: (guardada) => {
      for (const clave of ['reuniones', 'calendario', 'dashboard']) cliente.invalidateQueries({ queryKey: [clave, proyectoId] })
      aviso(reunion ? 'Reunión actualizada' : guardada.estado === 'aprobada' ? 'Reunión agendada' : 'Propuesta enviada al líder')
      onGuardada?.(guardada.fecha)
      onCerrar()
    },
    onError: (e) => deApi(e, { titulo: 'titulo', fecha: 'fecha', hora: 'hora', modalidad: 'modalidad',
      enlace: 'enlace', participantes: 'participantes', notas: 'notas' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    guardar.mutate()
  }

  return (
    <Modal titulo={reunion ? 'Editar reunión' : esLider ? 'Agendar reunión' : 'Proponer reunión'} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm op-form">
          <label className="w">Título *<input value={v.titulo} onChange={cambiar('titulo')} autoFocus {...invalido(errores, 'titulo')} />
            <ErrorCampo campo="titulo" errores={errores} /></label>
          <label>Fecha *<SelectorFecha valor={v.fecha} min={hoyIso()} onCambio={asignar('fecha')} etiqueta="Elegir fecha de la reunión" {...invalido(errores, 'fecha')} />
            <ErrorCampo campo="fecha" errores={errores} /></label>
          <label>Hora *<input type="time" value={v.hora} onChange={cambiar('hora')} {...invalido(errores, 'hora')} />
            <ErrorCampo campo="hora" errores={errores} /></label>
          <label className="w">Modalidad *
            <Selector value={v.modalidad} onChange={cambiar('modalidad')}>
              <option value="presencial">Presencial</option>
              <option value="virtual">Virtual</option>
            </Selector>
          </label>
          {v.modalidad === 'virtual' && (
            <label className="w">Enlace de la videollamada<input type="url" value={v.enlace || ''}
              onChange={cambiar('enlace')} placeholder="https://meet.google.com/… (si lo dejas vacío se genera solo)"
              {...invalido(errores, 'enlace')} />
              <ErrorCampo campo="enlace" errores={errores} />
              <span className="sub" style={{ fontWeight: 400 }}>
                Al guardar se crea el link de Meet con la cuenta del calendario; si falla, pega uno aquí.
              </span>
            </label>
          )}
        </div>
        <div className="frm op-form">
          <fieldset className="w" style={{ border: 0, padding: 0 }}>
            <legend className="lbl">Participantes *</legend>
            <div className="chk">
              <label className="chk-todos">
                <input type="checkbox" checked={todos} ref={(el) => el && (el.indeterminate = !todos && v.participantes.length > 0)}
                  onChange={() => setV({ ...v, participantes: todos ? [usuario.id] : miembros.map((m) => m.id) })} /> Seleccionar todos
              </label>
              {miembros.map((m) => (
                <label key={m.id}>
                  <input type="checkbox" checked={v.participantes.includes(m.id)} onChange={() => alternar(m.id)} /> {m.nombre}
                </label>
              ))}
            </div>
            <ErrorCampo campo="participantes" errores={errores} />
          </fieldset>
          <label className="w">Notas<textarea rows={3} value={v.notas} onChange={cambiar('notas')} /></label>
          {!esLider && !reunion && (
            <p className="w nota">El líder recibirá tu propuesta para aprobarla o rechazarla. Mientras tanto aparece en el calendario como propuesta.</p>
          )}
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending}>{reunion ? 'Guardar cambios' : esLider ? 'Agendar reunión' : 'Enviar propuesta'}</button>
        </div>
      </form>
    </Modal>
  )
}
