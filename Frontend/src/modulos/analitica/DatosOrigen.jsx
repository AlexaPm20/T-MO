// Librerías
import { useQuery } from '@tanstack/react-query'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_DATASET } from '../api'

// Utilidades
import { ESTADOS_ACTIVIDAD, PRIORIDADES } from '../../utilidades/formato'
import Esqueleto from '../../componentes/Esqueleto'

// Componentes

const COLUMNAS = [
  ['actividad_id', 'Actividad', 'centro'],
  ['proyecto_id', 'Proyecto', 'centro'],
  ['funcion', 'Función'],
  ['prioridad', 'Prioridad'],
  ['estado', 'Estado'],
  ['duracion_planeada_dias', 'Duración (días)', 'centro'],
  ['dia_del_proyecto', 'Día del proyecto', 'centro'],
  ['comentarios', 'Comentarios', 'centro'],
  ['entregables', 'Entregables', 'centro'],
  ['incidentes', 'Incidentes', 'centro'],
  ['carga_responsable', 'Carga del responsable', 'centro'],
  ['vencida', 'Vencida', 'centro'],
]

// Datos de origen de las extracciones
export default function DatosOrigen() {
  const { data: filas = [], isLoading, error } = useQuery({ queryKey: ['analitica', 'dataset'], queryFn: () => api(ANALITICA_DATASET) })
  const valor = (fila, campo) => {
    if (campo === 'prioridad') return PRIORIDADES[fila.prioridad]?.etiqueta ?? fila.prioridad
    if (campo === 'estado') return ESTADOS_ACTIVIDAD[fila.estado] ?? fila.estado
    if (campo === 'vencida') return fila.vencida ? <span className="tag bad">Sí</span> : <span className="tag ok">No</span>
    return fila[campo]
  }
  return (
    <>
    <div className="card llena columna sis-tabla-mosaico aparece">
      <h2>Datos de origen</h2>
      <p className="sub" style={{ marginTop: -8, marginBottom: 12 }}>
        {filas.length} actividades de todos los proyectos. La extracción filtra por periodo y prepara estas columnas;
        <b className="resalte">Vencida</b> es el dato que el modelo supervisado aprende a predecir.
      </p>
      {error ? <p className="error">{error.message}</p> : isLoading ? <Esqueleto forma="tabla" filas={8} etiqueta="Cargando datos de origen" /> : (
        <div className="tabla desplaza">
          <table className="tabla-media">
            <thead><tr>{COLUMNAS.map(([c, e, n]) => <th key={c} className={n}>{e}</th>)}</tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.actividad_id}>{COLUMNAS.map(([c, , n]) => <td key={c} className={n}>{valor(f, c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
    </>
  )
}
