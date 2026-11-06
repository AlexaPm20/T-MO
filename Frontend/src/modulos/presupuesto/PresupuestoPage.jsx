// Librerías
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { createPortal } from 'react-dom'

// Conexión con el backend
import { api } from '../../conexion/cliente'
import { useMiembros } from '../../conexion/consultas'

// Rutas de la API
import {
  PROYECTO_PRESUPUESTO,
  GASTOS,
  GASTOS_DEL_PROYECTO,
  GASTO,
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
import './Presupuesto.css'

// Formato de moneda
const moneda = (cantidad) => {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 2,
  }).format(Number(cantidad || 0))
}

// Formato de fecha
function fechaGasto(fecha) {
  if (!fecha) return '—'
  return fechaCorta(fecha)
}

// Fecha actual para el formulario
function fechaActual() {
  const fecha = new Date()
  const anio = fecha.getFullYear()
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')

  return `${anio}-${mes}-${dia}`
}

// Pantalla de presupuesto
export default function PresupuestoPage() {
  const { proyecto } = useProyectoActivo()
  const cliente = useQueryClient()

  const miembros = useMiembros(proyecto?.id)

  const [registrando, setRegistrando] = useState(false)
  const [viendo, setViendo] = useState(null)

  const [formulario, setFormulario] = useState({
    concepto: '',
    detalles: '',
    monto: '',
    categoria: '',
    fecha_gasto: fechaActual(),
    evidencia: '',
  })

  // Resumen del presupuesto
  const {
    data: presupuestoData,
    isLoading: cargandoPresupuesto,
    error: errorPresupuesto,
  } = useQuery({
    queryKey: ['presupuesto', proyecto?.id],
    queryFn: () => api(PROYECTO_PRESUPUESTO(proyecto.id)),
    enabled: !!proyecto?.id,
  })

  // Gastos del proyecto
  const {
    data: gastosData,
    isLoading: cargandoGastos,
    error: errorGastos,
  } = useQuery({
    queryKey: ['gastos', proyecto?.id],
    queryFn: () => api(GASTOS_DEL_PROYECTO(proyecto.id)),
    enabled: !!proyecto?.id,
  })

  // Detalle de un gasto
  const {
    data: detalle,
    isLoading: cargandoDetalle,
  } = useQuery({
    queryKey: ['gasto', viendo],
    queryFn: () => api(GASTO(viendo)),
    enabled: viendo !== null,
  })

  // Resumen devuelto por el backend
  const resumen = presupuestoData?.resumen ?? {}

  // Porcentaje utilizado
  const porcentaje = Math.min(
    100,
    Math.max(
      0,
      Number(
        resumen.porcentaje_utilizado ??
        (Number(resumen.presupuesto) > 0
          ? (Number(resumen.utilizado) / Number(resumen.presupuesto)) * 100
          : 0)
      )
    )
  )

  // Lista de gastos
  const gastos = Array.isArray(gastosData)
    ? gastosData
    : gastosData?.results ?? []

  // Actualizar formulario
  const cambiarCampo = (e) => {
    const { name, value } = e.target

    setFormulario((actual) => ({
      ...actual,
      [name]: value,
    }))
  }

  // Limpiar formulario
  const cerrarFormulario = () => {
    setRegistrando(false)

    setFormulario({
      concepto: '',
      detalles: '',
      monto: '',
      categoria: '',
      fecha_gasto: fechaActual(),
      evidencia: '',
    })
  }

  // Registrar gasto
  const guardarGasto = async (e) => {
    e.preventDefault()

    if (!proyecto?.id) {
      aviso('No hay un proyecto seleccionado')
      return
    }

    const monto = Number(formulario.monto)

    if (!Number.isFinite(monto) || monto <= 0) {
      aviso('Ingresa un monto válido mayor a cero')
      return
    }

    try {
      const datos = {
        concepto: formulario.concepto.trim(),
        detalles: formulario.detalles.trim() || null,
        monto: monto,
        categoria: formulario.categoria.trim(),
        fecha_gasto: formulario.fecha_gasto,
        evidencia: formulario.evidencia.trim(),
        proyecto: proyecto.id,
      }

      await api(GASTOS, {
        metodo: 'POST',
        datos,
      })

      await Promise.all([
        cliente.invalidateQueries({
          queryKey: ['gastos', proyecto.id],
        }),
        cliente.invalidateQueries({
          queryKey: ['presupuesto', proyecto.id],
        }),
      ])

      aviso('Gasto registrado correctamente')
      cerrarFormulario()

    } catch (e) {
      console.error('Error al registrar gasto:', e)
      aviso(e.message || 'No se pudo registrar el gasto')
    }
  }

  // Proyecto no seleccionado
  if (!proyecto) {
    return (
      <>
        <Encabezado titulo="Presupuesto" />

        <div className="card vacio">
          Selecciona un proyecto para consultar su presupuesto.
        </div>
      </>
    )
  }

  return (
    <>
      {/* CABECERA */}
      <Encabezado
        titulo="Presupuesto"
        sub={`Control de gastos y presupuesto disponible · ${proyecto.nombre}`}
      >
        <button
          className="btn"
          onClick={() => setRegistrando(true)}
        >
          Registrar gasto
        </button>
      </Encabezado>

      {/* RESUMEN DEL PRESUPUESTO */}
      {errorPresupuesto ? (
        <div className="card presupuesto-error">
          {errorPresupuesto.message}
        </div>
      ) : (
        <section className="presupuesto-resumen">

          <article className="presupuesto-tarjeta">
            <span className="presupuesto-etiqueta">
              Presupuesto total
            </span>

            <strong>
              {cargandoPresupuesto
                ? 'Cargando...'
                : moneda(resumen.presupuesto)}
            </strong>
          </article>

          <article className="presupuesto-tarjeta">
            <span className="presupuesto-etiqueta">
              Utilizado
            </span>

            <strong>
              {cargandoPresupuesto
                ? 'Cargando...'
                : moneda(resumen.utilizado)}
            </strong>

            <div className="presupuesto-progreso">
              <div
                className="presupuesto-progreso-valor"
                style={{ width: `${porcentaje}%` }}
              />
            </div>

            <span className="presupuesto-porcentaje">
              {porcentaje.toFixed(1)}% utilizado
            </span>
          </article>

          <article className="presupuesto-tarjeta">
            <span className="presupuesto-etiqueta">
              Disponible
            </span>

            <strong className="presupuesto-disponible">
              {cargandoPresupuesto
                ? 'Cargando...'
                : moneda(resumen.disponible)}
            </strong>
          </article>

        </section>
      )}

      {/* TABLA DE GASTOS */}
      <section className="presupuesto-contenedor">

        <h3>Gastos</h3>

        {errorGastos ? (
          <div className="presupuesto-error">
            {errorGastos.message}
          </div>

        ) : cargandoGastos ? (
          <div className="presupuesto-vacio">
            Cargando gastos...
          </div>

        ) : gastos.length > 0 ? (

          <div className="presupuesto-tabla-scroll">
            <table className="presupuesto-tabla">

              <thead>
                <tr>
                  <th>Concepto</th>
                  <th>Registró</th>
                  <th>Fecha</th>
                  <th>Evidencia</th>
                  <th className="presupuesto-columna-monto">
                    Monto
                  </th>
                </tr>
              </thead>

              <tbody>
                {gastos.map((gasto) => (
                  <tr
                    key={gasto.id}
                    className="presupuesto-fila"
                    onClick={() => setViendo(gasto.id)}
                  >
                    <td>
                      <strong>{gasto.concepto}</strong>
                      {gasto.categoria && (
                        <span className="presupuesto-categoria">
                          {gasto.categoria}
                        </span>
                      )}
                    </td>

                    <td>
                      <div className="presupuesto-usuario">
                        <Avatar
                          nombre={miembros.nombre(gasto.usuario)}
                        />
                      </div>
                    </td>

                    <td>
                      {fechaGasto(gasto.fecha_gasto)}
                    </td>

                    <td>
                      {gasto.evidencia ? (
                        <a
                          href={gasto.evidencia}
                          target="_blank"
                          rel="noreferrer"
                          className="presupuesto-evidencia"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Ver ticket
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>

                    <td className="presupuesto-columna-monto">
                      <strong className="presupuesto-monto">
                        -{moneda(gasto.monto)}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>

            </table>
          </div>

        ) : (

          <div className="presupuesto-vacio">
            <div className="presupuesto-vacio-icono">
              $
            </div>

            <h2>No hay gastos registrados</h2>

            <p>
              Cuando registres un gasto en este proyecto,
              aparecerá aquí.
            </p>

            <button
              className="btn"
              onClick={() => setRegistrando(true)}
            >
              Registrar gasto
            </button>
          </div>

        )}

      </section>

      {/* MODAL PARA REGISTRAR GASTO */}
      {registrando && createPortal(

        <div
          className="presupuesto-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) cerrarFormulario()
          }}
        >

          <form
            className="presupuesto-modal"
            onSubmit={guardarGasto}
          >

            <div className="presupuesto-modal-cabecera">
              <div>
                <h2>Registrar gasto</h2>
                <p>
                  Agrega los datos del gasto realizado en el proyecto.
                </p>
              </div>

              <button
                type="button"
                className="presupuesto-cerrar"
                onClick={cerrarFormulario}
              >
                ×
              </button>
            </div>

            <label htmlFor="concepto-gasto">
              Concepto
            </label>

            <input
              id="concepto-gasto"
              name="concepto"
              value={formulario.concepto}
              onChange={cambiarCampo}
              placeholder="Ej. Hosting en Render"
              maxLength={200}
              required
            />

            <label htmlFor="detalles-gasto">
              Descripción (opcional)
            </label>

            <textarea
              id="detalles-gasto"
              name="detalles"
              value={formulario.detalles}
              onChange={cambiarCampo}
              placeholder="Describe brevemente el gasto..."
              rows={3}
            />

            <div className="presupuesto-form-grid">

              <div>
                <label htmlFor="monto-gasto">
                  Monto
                </label>

                <input
                  id="monto-gasto"
                  type="number"
                  name="monto"
                  value={formulario.monto}
                  onChange={cambiarCampo}
                  placeholder="0.00"
                  min="0.01"
                  step="0.01"
                  required
                />
              </div>

              <div>
                <label htmlFor="categoria-gasto">
                  Categoría
                </label>

                <input
                  id="categoria-gasto"
                  name="categoria"
                  value={formulario.categoria}
                  onChange={cambiarCampo}
                  placeholder="Ej. Software"
                  maxLength={50}
                  required
                />
              </div>

            </div>

            <div className="presupuesto-form-grid">

              <div>
                <label htmlFor="fecha-gasto">
                  Fecha del gasto
                </label>

                <input
                  id="fecha-gasto"
                  type="date"
                  name="fecha_gasto"
                  value={formulario.fecha_gasto}
                  onChange={cambiarCampo}
                  required
                />
              </div>

              <div>
                <label htmlFor="evidencia-gasto">
                  Enlace de evidencia
                </label>

                <input
                  id="evidencia-gasto"
                  type="url"
                  name="evidencia"
                  value={formulario.evidencia}
                  onChange={cambiarCampo}
                  placeholder="https://..."
                  required
                />
              </div>

            </div>

            <div className="presupuesto-modal-acciones">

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
                Registrar gasto
              </button>

            </div>

          </form>

        </div>,

        document.body
      )}

      {/* MODAL DE DETALLE DEL GASTO */}
      {viendo !== null && createPortal(

        <div
          className="presupuesto-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setViendo(null)
          }}
        >

          <div className="presupuesto-modal">

            <div className="presupuesto-modal-cabecera">
              <div>
                <h2>Detalle del gasto</h2>
                <p>
                  Información del movimiento registrado.
                </p>
              </div>

              <button
                type="button"
                className="presupuesto-cerrar"
                onClick={() => setViendo(null)}
              >
                ×
              </button>
            </div>

            {cargandoDetalle || !detalle ? (

              <p>Cargando detalle...</p>

            ) : (

              <div className="presupuesto-detalle">

                <span className="presupuesto-detalle-etiqueta">
                  Concepto
                </span>
                <h3>{detalle.concepto}</h3>

                <span className="presupuesto-detalle-etiqueta">
                  Monto
                </span>
                <strong className="presupuesto-detalle-monto">
                  {moneda(detalle.monto)}
                </strong>

                <span className="presupuesto-detalle-etiqueta">
                  Categoría
                </span>
                <p>{detalle.categoria}</p>

                <span className="presupuesto-detalle-etiqueta">
                  Fecha del gasto
                </span>
                <p>{fechaGasto(detalle.fecha_gasto)}</p>

                {detalle.detalles && (
                  <>
                    <span className="presupuesto-detalle-etiqueta">
                      Descripción
                    </span>
                    <p>{detalle.detalles}</p>
                  </>
                )}

                {detalle.evidencia && (
                  <a
                    href={detalle.evidencia}
                    target="_blank"
                    rel="noreferrer"
                    className="presupuesto-evidencia"
                  >
                    Ver evidencia
                  </a>
                )}

                <div className="presupuesto-modal-acciones">
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => setViendo(null)}
                  >
                    Cerrar
                  </button>
                </div>

              </div>

            )}

          </div>

        </div>,

        document.body
      )}

    </>
  )
}