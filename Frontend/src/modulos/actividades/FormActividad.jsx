// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ACTIVIDAD, ACTIVIDADES } from '../api'

// Componentes
import { aviso } from '../../componentes/aviso'
import ErrorCampo from '../../componentes/ErrorCampo'
import Modal from '../../componentes/Modal'
import { refrescarActividades } from './comun'

// Utilidades
import { hoyIso, PRIORIDADES } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'

// Crea o edita una actividad (solo líder). El área toma por defecto la del responsable.
export default function FormActividad({ actividad, proyectoId, miembros, funciones, onCerrar, onGuardada }) {
  const cliente = useQueryClient()
  const [v, setV] = useState(() => actividad ? {
    titulo: actividad.titulo, descripcion: actividad.descripcion ?? '', fecha_inicio: actividad.fecha_inicio,
    fecha_limite: actividad.fecha_limite, responsable: String(actividad.responsable), funcion: String(actividad.funcion),
    prioridad: actividad.prioridad,
  } : { titulo: '', descripcion: '', fecha_inicio: hoyIso(), fecha_limite: hoyIso(), responsable: '', funcion: '', prioridad: 'media' })
  const [areaManual, setAreaManual] = useState(!!actividad)
  const { errores, validar, limpiar, deApi } = useErrores()
  const cambiar = (campo) => (e) => { setV((previo) => ({ ...previo, [campo]: e.target.value })); limpiar(campo) }

  const elegirResponsable = (e) => {
    const id = e.target.value
    const suArea = miembros.find((m) => String(m.id) === id)?.funcionId
    setV((previo) => ({ ...previo, responsable: id, funcion: !areaManual && suArea ? String(suArea) : previo.funcion }))
    limpiar('responsable'); limpiar('funcion')
  }

  const guardar = useMutation({
    mutationFn: () => {
      const datos = {
        titulo: v.titulo.trim(), descripcion: v.descripcion.trim() || null, fecha_inicio: v.fecha_inicio, fecha_limite: v.fecha_limite,
        responsable: Number(v.responsable), funcion: Number(v.funcion), prioridad: v.prioridad,
      }
      return actividad
        ? api(ACTIVIDAD(actividad.id), { metodo: 'PATCH', datos })
        : api(ACTIVIDADES, { metodo: 'POST', datos: { ...datos, proyecto: proyectoId } })
    },
    onSuccess: (a) => {
      refrescarActividades(cliente, proyectoId)
      aviso(actividad ? 'Actividad actualizada' : 'Actividad creada; el responsable recibirá una notificación')
      onGuardada(a)
    },
    onError: (e) => deApi(e, { titulo: 'titulo', descripcion: 'descripcion', fecha_inicio: 'fecha_inicio', fecha_limite: 'fecha_limite',
      responsable: 'responsable', funcion: 'funcion', prioridad: 'prioridad' }),
  })

  const enviar = (e) => {
    e.preventDefault()
    if (!validar({
      titulo: !v.titulo.trim() ? 'Escribe el título de la actividad.' : '',
      fecha_inicio: !v.fecha_inicio ? 'Elige la fecha de inicio.' : '',
      fecha_limite: !v.fecha_limite ? 'Elige la fecha límite.'
        : v.fecha_inicio && v.fecha_limite < v.fecha_inicio ? 'La fecha límite no puede ser anterior a la de inicio.' : '',
      responsable: !v.responsable ? 'Elige al responsable.' : '',
      funcion: !v.funcion ? 'Elige el área de trabajo.' : '',
    })) return
    guardar.mutate()
  }

  if (!funciones.length) {
    return (
      <Modal titulo="Nueva actividad" ancho={480} onCerrar={onCerrar}>
        <p className="nota">Para crear actividades el proyecto necesita al menos un área de trabajo. Créala en «Usuarios y equipos».</p>
        <div className="acciones"><button className="btn ghost" onClick={onCerrar}>Cerrar</button></div>
      </Modal>
    )
  }

  return (
    <Modal titulo={actividad ? 'Editar actividad' : 'Nueva actividad'} ancho={680} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate>
        <div className="frm">
          <label className="w">Título *<input value={v.titulo} maxLength={200} placeholder="Ej. Diseñar la pantalla de inicio" autoFocus
            onChange={cambiar('titulo')} {...invalido(errores, 'titulo')} />
            <ErrorCampo campo="titulo" errores={errores} /></label>
          <label className="w">Descripción<textarea rows={3} value={v.descripcion} placeholder="Qué se espera entregar (opcional)"
            onChange={cambiar('descripcion')} {...invalido(errores, 'descripcion')} />
            <ErrorCampo campo="descripcion" errores={errores} /></label>
          <label>Fecha de inicio *<input type="date" value={v.fecha_inicio} onChange={cambiar('fecha_inicio')} {...invalido(errores, 'fecha_inicio')} />
            <ErrorCampo campo="fecha_inicio" errores={errores} /></label>
          <label>Fecha límite *<input type="date" value={v.fecha_limite} min={v.fecha_inicio || undefined} onChange={cambiar('fecha_limite')}
            {...invalido(errores, 'fecha_limite')} />
            <ErrorCampo campo="fecha_limite" errores={errores} /></label>
          <label>Responsable *
            <select value={v.responsable} onChange={elegirResponsable} {...invalido(errores, 'responsable')}>
              <option value="" disabled>Elige a una persona…</option>
              {miembros.map((m) => <option key={m.id} value={m.id}>{m.nombre}{m.funcion ? ` · ${m.funcion}` : ''}</option>)}
            </select>
            <ErrorCampo campo="responsable" errores={errores} /></label>
          <label>Área de trabajo *
            <select value={v.funcion} onChange={(e) => { setAreaManual(true); cambiar('funcion')(e) }} {...invalido(errores, 'funcion')}>
              <option value="" disabled>Elige un área…</option>
              {funciones.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
            </select>
            <ErrorCampo campo="funcion" errores={errores} /></label>
          <label>Prioridad
            <select value={v.prioridad} onChange={cambiar('prioridad')}>
              {Object.entries(PRIORIDADES).map(([clave, p]) => <option key={clave} value={clave}>{p.etiqueta}</option>)}
            </select>
          </label>
        </div>
        <p className="error" role="alert">{errores.general}</p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending}>{guardar.isPending ? 'Guardando…' : actividad ? 'Guardar cambios' : 'Crear actividad'}</button>
        </div>
      </form>
    </Modal>
  )
}
