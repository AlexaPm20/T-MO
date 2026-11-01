
// Librerías
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { createPortal } from 'react-dom'

// Conexión con el backend
import { api } from '../../conexion/cliente'
import { useEquipos, useMiembros } from '../../conexion/consultas'

// Rutas de la API
import {
  INCIDENTES,
  INCIDENTES_DEL_PROYECTO,
  INCIDENTE,
  INCIDENTE_ESTADO,
  ACTIVIDADES_DEL_PROYECTO,
} from '../api'

// Proyecto activo
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import Encabezado from '../../componentes/Encabezado'
import { aviso } from '../../componentes/aviso'

// Utilidades
import { fechaCorta } from '../../utilidades/formato'

// Estilos
import './incidentes.css'

// Etiquetas de estado
const ESTADOS = {
  abierto: 'Abierto',
  en_atencion: 'En atención',
  resuelto: 'Resuelto',
}

// Etiquetas de prioridad
const PRIORIDADES = {
  baja: 'Baja',
  media: 'Media',
  alta: 'Alta',
  urgente: 'Urgente',
}

// Formato de fecha
function fechaIncidente(fecha) {
  if (!fecha) return '—'
  return fechaCorta(fecha)
}

// Pantalla de incidentes
export default function IncidentesPage() {
  const { proyecto } = useProyectoActivo()
  const cliente = useQueryClient()

  const [reportando, setReportando] = useState(false)
  const [viendo, setViendo] = useState(null)

  const [formulario, setFormulario] = useState({
    nombre: '',
    descripcion: '',
    contenido: '',
    evidencia: '',
    prioridad: 'media',
    equipo: '',
    actividad: '',
  })

  // Equipos, integrantes y actividades del proyecto
  const miembros = useMiembros(proyecto?.id)
  const equipos = useEquipos(proyecto?.id)

  const { data: actividades = [] } = useQuery({
    queryKey: ['actividades', proyecto?.id],
    queryFn: () => api(ACTIVIDADES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })

  // Incidentes del proyecto activo
  const {
    data: incidentes = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['incidentes', proyecto?.id],
    queryFn: () => api(INCIDENTES_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto,
  })

  // Detalle del incidente seleccionado
  const {
    data: detalle,
    isLoading: cargandoDetalle,
  } = useQuery({
    queryKey: ['incidente', viendo],
    queryFn: () => api(INCIDENTE(viendo)),
    enabled: viendo !== null,
  })

  // Actualizar los campos del formulario
  const cambiarCampo = (e) => {
    const { name, value } = e.target

    setFormulario((actual) => ({
      ...actual,
      [name]: value,
    }))
  }

  // Limpiar formulario
  const cerrarFormulario = () => {
    setReportando(false)

    setFormulario({
      nombre: '',
      descripcion: '',
      contenido: '',
      evidencia: '',
      prioridad: 'media',
      equipo: '',
      actividad: '',
    })
  }

  // Registrar incidente
  const guardarIncidente = async (e) => {
    e.preventDefault()

    if (!formulario.equipo || !formulario.actividad) {
      aviso('Selecciona un equipo y una actividad')
      return
    }

    try {
      await api(INCIDENTES, {
        metodo: 'POST',
        datos: {
          ...formulario,
          equipo: Number(formulario.equipo),
          actividad: Number(formulario.actividad),
          evidencia: formulario.evidencia || null,
          contenido: formulario.contenido || null,
        },
      })

      await cliente.invalidateQueries({
        queryKey: ['incidentes', proyecto.id],
      })

      aviso('Incidente reportado correctamente')
      cerrarFormulario()

    } catch (e) {
      aviso(e.message)
    }
  }

  // Cambiar estado del incidente
  const cambiarEstado = async (estado) => {
    try {
      await api(INCIDENTE_ESTADO(viendo), {
        metodo: 'POST',
        datos: { estado },
      })

      await cliente.invalidateQueries({
        queryKey: ['incidentes', proyecto.id],
      })

      await cliente.invalidateQueries({
        queryKey: ['incidente', viendo],
      })

      aviso('Estado actualizado correctamente')

    } catch (e) {
      aviso(e.message)
    }
  }

  // Proyecto no seleccionado
  if (!proyecto) {
    return (
      <>
        <Encabezado titulo="Incidentes" />

        <div className="card vacio">
          Aún no participas en ningún proyecto.
        </div>
      </>
    )
  }

  return (
    <>
      {/* Cabecera */}
      <Encabezado
        titulo="Incidentes"
        sub={`Problemas reportados durante el proyecto · ${proyecto.nombre}`}
      >
        <button
          className="btn"
          onClick={() => setReportando(true)}
        >
          Reportar incidente
        </button>
      </Encabezado>

      {/* Tabla de incidentes */}
      <section className="incidentes-contenedor">

        {error ? (
          <div className="card error">
            {error.message}
          </div>

        ) : isLoading ? (
          <div className="card vacio">
            Cargando incidentes…
          </div>

        ) : incidentes.length > 0 ? (

          <div className="incidentes-tabla-scroll">
            <table className="incidentes-tabla">

              <thead>
                <tr>
                  <th>Incidente</th>
                  <th>Actividad</th>
                  <th>Reportó</th>
                  <th>Fecha</th>
                  <th>Estado</th>
                </tr>
              </thead>

              <tbody>
                {incidentes.map((incidente) => (
                  <tr
                    key={incidente.id}
                    onClick={() => setViendo(incidente.id)}
                    className="incidente-fila"
                  >
                    <td>
                      <strong>{incidente.nombre}</strong>
                    </td>

                    <td>
                      {actividades.find(
                        (a) => a.id === incidente.actividad
                      )?.titulo ?? `Actividad #${incidente.actividad}`}
                    </td>

                    <td>
                      <div className="incidente-reportero">
                        <Avatar
                          nombre={miembros.nombre(incidente.reportado_por)}
                        />
                      </div>
                    </td>

                    <td>
                      {fechaIncidente(incidente.fecha_registro)}
                    </td>

                    <td>
                      <span
                        className={`incidente-estado estado-${incidente.estado}`}
                      >
                        {ESTADOS[incidente.estado] ?? incidente.estado}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>

            </table>
          </div>

        ) : (

          <div className="incidentes-vacio">

            <div className="incidentes-vacio-icono">
              <span>!</span>
            </div>

            <h2>No hay incidentes reportados</h2>

            <p>
              Cuando se reporte un problema en este proyecto,
              aparecerá aquí.
            </p>

            <button
              className="btn"
              onClick={() => setReportando(true)}
            >
              Reportar incidente
            </button>

          </div>
        )}

      </section>

      {/* =====================================
          MODAL PARA REPORTAR INCIDENTE
          Se muestra directamente en document.body
      ===================================== */}

      {reportando && createPortal(

        <div
          className="incidente-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) cerrarFormulario()
          }}
        >

          <form
            className="incidente-modal"
            onSubmit={guardarIncidente}
          >

            <div className="incidente-modal-cabecera">

              <div>
                <h2>Reportar incidente</h2>
                <p>
                  Describe el problema encontrado en el proyecto.
                </p>
              </div>

              <button
                type="button"
                className="incidente-cerrar"
                onClick={cerrarFormulario}
              >
                ×
              </button>

            </div>

            <label htmlFor="nombre-incidente">
              Nombre del incidente
            </label>

            <input
              id="nombre-incidente"
              name="nombre"
              value={formulario.nombre}
              onChange={cambiarCampo}
              placeholder="Ej. Error al subir archivos"
              maxLength={200}
              required
            />

            <label htmlFor="descripcion-incidente">
              Descripción
            </label>

            <textarea
              id="descripcion-incidente"
              name="descripcion"
              value={formulario.descripcion}
              onChange={cambiarCampo}
              placeholder="Describe qué está sucediendo..."
              rows={3}
              required
            />

            <label htmlFor="contenido-incidente">
              Información adicional (opcional)
            </label>

            <textarea
              id="contenido-incidente"
              name="contenido"
              value={formulario.contenido}
              onChange={cambiarCampo}
              placeholder="Agrega más detalles..."
              rows={2}
            />

            <div className="incidente-form-grid">

              <div>
                <label htmlFor="equipo-incidente">
                  Equipo
                </label>

                <select
                  id="equipo-incidente"
                  name="equipo"
                  value={formulario.equipo}
                  onChange={cambiarCampo}
                  required
                >
                  <option value="">
                    Seleccionar equipo
                  </option>

                  {equipos.map((equipo) => (
                    <option
                      key={equipo.id}
                      value={equipo.id}
                    >
                      {equipo.nombre}
                    </option>
                  ))}

                </select>
              </div>

              <div>
                <label htmlFor="actividad-incidente">
                  Actividad
                </label>

                <select
                  id="actividad-incidente"
                  name="actividad"
                  value={formulario.actividad}
                  onChange={cambiarCampo}
                  required
                >
                  <option value="">
                    Seleccionar actividad
                  </option>

                  {actividades.map((actividad) => (
                    <option
                      key={actividad.id}
                      value={actividad.id}
                    >
                      {actividad.titulo}
                    </option>
                  ))}

                </select>
              </div>

            </div>

            <label htmlFor="prioridad-incidente">
              Prioridad
            </label>

            <select
              id="prioridad-incidente"
              name="prioridad"
              value={formulario.prioridad}
              onChange={cambiarCampo}
            >
              {Object.entries(PRIORIDADES).map(([valor, nombre]) => (
                <option key={valor} value={valor}>
                  {nombre}
                </option>
              ))}
            </select>

            <label htmlFor="evidencia-incidente">
              Enlace de evidencia (opcional)
            </label>

            <input
              id="evidencia-incidente"
              type="url"
              name="evidencia"
              value={formulario.evidencia}
              onChange={cambiarCampo}
              placeholder="https://..."
            />

            <div className="incidente-modal-acciones">

              <button
                type="button"
                className="btn ghost"
                onClick={cerrarFormulario}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="btn"
              >
                Reportar incidente
              </button>

            </div>

          </form>

        </div>,

        document.body
      )}

      {/* =====================================
          MODAL DE DETALLE DEL INCIDENTE
          También se muestra en document.body
      ===================================== */}

      {viendo !== null && createPortal(

        <div
          className="incidente-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setViendo(null)
          }}
        >

          <div className="incidente-modal">

            <div className="incidente-modal-cabecera">

              <div>
                <h2>Detalle del incidente</h2>
                <p>
                  Información del problema reportado.
                </p>
              </div>

              <button
                type="button"
                className="incidente-cerrar"
                onClick={() => setViendo(null)}
              >
                ×
              </button>

            </div>

            {cargandoDetalle || !detalle ? (

              <p>Cargando detalle…</p>

            ) : (

              <>

                <span
                  className={`incidente-estado estado-${detalle.estado}`}
                >
                  {ESTADOS[detalle.estado] ?? detalle.estado}
                </span>

                <h3 className="incidente-detalle-titulo">
                  {detalle.nombre}
                </h3>

                <p className="incidente-detalle-texto">
                  {detalle.descripcion}
                </p>

                {detalle.contenido && (
                  <>
                    <label>Información adicional</label>

                    <p className="incidente-detalle-texto">
                      {detalle.contenido}
                    </p>
                  </>
                )}

                <p className="incidente-detalle-meta">
                  Prioridad:{' '}
                  {PRIORIDADES[detalle.prioridad] ?? detalle.prioridad}
                </p>

                {detalle.evidencia && (
                  <a
                    href={detalle.evidencia}
                    target="_blank"
                    rel="noreferrer"
                    className="incidente-evidencia"
                  >
                    Ver evidencia
                  </a>
                )}

                <label htmlFor="cambiar-estado">
                  Cambiar estado
                </label>

                <select
                  id="cambiar-estado"
                  value={detalle.estado}
                  onChange={(e) => cambiarEstado(e.target.value)}
                >
                  {Object.entries(ESTADOS).map(([valor, nombre]) => (
                    <option key={valor} value={valor}>
                      {nombre}
                    </option>
                  ))}
                </select>

                <div className="incidente-modal-acciones">

                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => setViendo(null)}
                  >
                    Cerrar
                  </button>

                </div>

              </>
            )}

          </div>

        </div>,

        document.body
      )}

    </>
  )
}
