// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ACTIVIDAD, ACTIVIDADES } from '../api'

// Componentes
import TextoAviso from '../TextoAviso'
import { aviso } from '../../componentes/aviso'
import ErrorCampo from '../../componentes/ErrorCampo'
import SelectorFecha from '../../componentes/SelectorFecha'
import Modal from '../../componentes/Modal'
import { refrescarActividades } from './comun'

// Utilidades
import { hoyIso, PRIORIDADES } from '../../utilidades/formato'
import { invalido, useErrores } from '../../utilidades/validacion'
import { obligatorio, rangoFechas } from '../../utilidades/reglas'
import Selector from '../../componentes/Selector'

// Crea o edita una actividad (solo líder). Si el responsable ya tiene área de trabajo, la actividad va a esa área y el
// campo queda bloqueado; solo se elige a mano cuando la persona aún no tiene área.
export default function FormActividad({ actividad, proyectoId, miembros, funciones, onCerrar, onGuardada }) {
  const cliente = useQueryClient()
  const [v, setV] = useState(() => actividad ? {
    titulo: actividad.titulo, descripcion: actividad.descripcion ?? '', fecha_inicio: actividad.fecha_inicio,
    fecha_limite: actividad.fecha_limite, responsable: String(actividad.responsable), funcion: String(actividad.funcion),
    prioridad: actividad.prioridad,
  } : { titulo: '', descripcion: '', fecha_inicio: hoyIso(), fecha_limite: hoyIso(), responsable: '', funcion: '', prioridad: 'media' })
  const cambiar = (campo) => (e) => { setV((previo) => ({ ...previo, [campo]: e.target.value })); limpiar(campo) }
  const hoy = hoyIso()
  // No se asigna en fechas pasadas; al editar, la fecha pasada que ya tenía se puede conservar
  const minimo = (campo) => (actividad && actividad[campo] < hoy ? actividad[campo] : hoy)
  const pasada = (campo) => v[campo] < hoy && (!actividad || v[campo] !== actividad[campo])
  const asignarFecha = (campo) => (fecha) => {
    setV((previo) => ({ ...previo, [campo]: fecha,
      // Si el inicio queda después del límite, el límite se recorre al inicio
      ...(campo === 'fecha_inicio' && previo.fecha_limite < fecha ? { fecha_limite: fecha } : {}) }))
    limpiar(campo)
  }

  const areaDe = (id) => miembros.find((m) => String(m.id) === String(id))?.funcionId
  const areaFija = areaDe(v.responsable)
  const elegirResponsable = (e) => {
    const id = e.target.value
    const suArea = areaDe(id)
    setV((previo) => ({ ...previo, responsable: id, funcion: suArea ? String(suArea) : previo.funcion }))
    limpiar('responsable'); limpiar('funcion')
  }
  const funcion = areaFija ? String(areaFija) : v.funcion

  // Reglas de cada campo: se revisan al salir de él y en vivo después del primer error
  const revisar = () => ({
    titulo: obligatorio(v.titulo, 'Escribe el título de la actividad.'),
    fecha_inicio: !v.fecha_inicio ? 'Elige la fecha de inicio.' : pasada('fecha_inicio') ? 'La fecha no puede ser anterior a hoy.' : '',
    fecha_limite: !v.fecha_limite ? 'Elige la fecha límite.' : pasada('fecha_limite') ? 'La fecha no puede ser anterior a hoy.'
      : rangoFechas(v.fecha_inicio, v.fecha_limite, 'La fecha límite no puede ser anterior a la de inicio.'),
    responsable: !v.responsable ? 'Elige al responsable.' : '',
    funcion: !funcion ? 'Elige el área de trabajo.' : '',
  })
  const { errores, validar, limpiar, deApi, formulario } = useErrores(revisar)

  const guardar = useMutation({
    mutationFn: () => {
      const datos = {
        titulo: v.titulo.trim(), descripcion: v.descripcion.trim() || null, fecha_inicio: v.fecha_inicio, fecha_limite: v.fecha_limite,
        responsable: Number(v.responsable), funcion: Number(funcion), prioridad: v.prioridad,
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
    if (!validar(revisar())) return
    guardar.mutate()
  }

  if (!funciones.length) {
    return (
      <Modal titulo="Nueva actividad" ancho={480} onCerrar={onCerrar}>
        <p className="nota">Para crear actividades el proyecto necesita al menos un área de trabajo. Créala en <b className="resalte">Usuarios y equipos</b>.</p>
        <div className="acciones"><button className="btn ghost" onClick={onCerrar}>Cerrar</button></div>
      </Modal>
    )
  }

  return (
    <Modal titulo={actividad ? 'Editar actividad' : 'Nueva actividad'} ancho={680} onCerrar={onCerrar}>
      <form onSubmit={enviar} noValidate {...formulario}>
        <div className="frm op-form">
          <label className="w">Título *<input value={v.titulo} maxLength={200} placeholder="Ej. Diseñar la pantalla de inicio" autoFocus
            onChange={cambiar('titulo')} {...invalido(errores, 'titulo')} />
            <ErrorCampo campo="titulo" errores={errores} /></label>
          <label className="w">Descripción<textarea rows={3} value={v.descripcion} placeholder="Qué se espera entregar (opcional)"
            onChange={cambiar('descripcion')} {...invalido(errores, 'descripcion')} />
            <ErrorCampo campo="descripcion" errores={errores} /></label>
        </div>
        <div className="frm op-form">
          <label>Fecha de inicio *<SelectorFecha valor={v.fecha_inicio} min={minimo('fecha_inicio')} onCambio={asignarFecha('fecha_inicio')}
            etiqueta="Elegir fecha de inicio" {...invalido(errores, 'fecha_inicio')} />
            <ErrorCampo campo="fecha_inicio" errores={errores} /></label>
          <label>Fecha límite *<SelectorFecha valor={v.fecha_limite} min={[minimo('fecha_limite'), v.fecha_inicio].sort().at(-1)}
            onCambio={asignarFecha('fecha_limite')} etiqueta="Elegir fecha límite" {...invalido(errores, 'fecha_limite')} />
            <ErrorCampo campo="fecha_limite" errores={errores} /></label>
          <label>Responsable *
            <Selector value={v.responsable} onChange={elegirResponsable} {...invalido(errores, 'responsable')}>
              <option value="" disabled>Elige a una persona…</option>
              {miembros.map((m) => <option key={m.id} value={m.id} data-detalle={m.funcion || 'Sin área'}>{m.nombre}</option>)}
            </Selector>
            <ErrorCampo campo="responsable" errores={errores} /></label>
          <label title={areaFija ? 'Es el área de trabajo del responsable' : undefined}>Área de trabajo *
            <Selector value={funcion} disabled={!!areaFija} onChange={cambiar('funcion')} {...invalido(errores, 'funcion')}>
              <option value="" disabled>Elige un área…</option>
              {funciones.map((f) => <option key={f.id} value={f.id} data-color={f.color}>{f.nombre}</option>)}
            </Selector>
            <ErrorCampo campo="funcion" errores={errores} /></label>
          <label className="w">Prioridad
            <Selector value={v.prioridad} onChange={cambiar('prioridad')}>
              {Object.entries(PRIORIDADES).map(([clave, p]) => <option key={clave} value={clave} data-color={p.color}>{p.etiqueta}</option>)}
            </Selector>
          </label>
        </div>
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={onCerrar}>Cancelar</button>
          <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending}>{guardar.isPending ? 'Guardando…' : actividad ? 'Guardar cambios' : 'Crear actividad'}</button>
        </div>
      </form>
    </Modal>
  )
}
