// Librerías
import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, CalendarX, FolderKanban, Rows3 } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { ANALITICA_DATASET } from '../api'

// Utilidades
import { ESTADOS_ACTIVIDAD, PRIORIDADES } from '../../utilidades/formato'

// Componentes
import Indicador from '../../layout/Indicador'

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
  const vencidas = filas.filter((f) => f.vencida).length
  const cifra = (n) => (isLoading ? '—' : n)
  return (
    <>
    <div className="sis-bento kpis-compactas">
      <Indicador className="s-3" acento icono={Rows3} titulo="Actividades" valor={cifra(filas.length)} />
      <Indicador className="s-3" icono={CalendarX} titulo="Vencidas" valor={cifra(vencidas)} />
      <Indicador className="s-3" icono={CalendarCheck} titulo="A tiempo" valor={cifra(filas.length - vencidas)} />
      <Indicador className="s-3" icono={FolderKanban} titulo="Proyectos" valor={cifra(new Set(filas.map((f) => f.proyecto_id)).size)} />
    </div>
    <div className="card llena columna sis-tabla-mosaico">
      <h2>Datos de origen</h2>
      <p className="sub" style={{ marginTop: -8, marginBottom: 12 }}>
        {filas.length} actividades de todos los proyectos. La extracción filtra por periodo y prepara estas columnas;
        <b className="resalte">Vencida</b> es el dato que el modelo supervisado aprende a predecir.
      </p>
      {error ? <p className="error">{error.message}</p> : isLoading ? <p className="sub">Cargando…</p> : (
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
