// Librerías
import { useQuery } from '@tanstack/react-query'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { PROYECTO_DASHBOARD } from '../api'

// Proyecto activo
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Encabezado from '../../componentes/Encabezado'

// Utilidades
import { fechaLarga, hoyIso, moneda } from '../../utilidades/formato'

// Archivos del módulo
import { Burndown, CargaTrabajo, PorEstado, RequierenAtencion } from './graficas'

// Dashboard del proyecto activo
export default function DashboardPage() {
  const { proyecto } = useProyectoActivo()
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', proyecto?.id],
    queryFn: () => api(PROYECTO_DASHBOARD(proyecto.id)),
    enabled: !!proyecto,
  })

  if (!proyecto) {
    return <><Encabezado titulo="Dashboard" /><div className="card vacio">Aún no hay proyectos. Crea uno en el módulo de Proyectos.</div></>
  }
  const sub = `${proyecto.nombre} · estado al ${fechaLarga(hoyIso())}`
  if (isLoading) return <><Encabezado titulo="Dashboard" sub={sub} /><div className="card vacio">Cargando…</div></>
  if (error) return <><Encabezado titulo="Dashboard" sub={sub} /><div className="card error">{error.message}</div></>

  const { resumen: r, carga, burndown, por_vencer: porVencer, peticiones_pendientes: peticiones } = data
  const avance = Math.round(Number(r.avance))
  const disponible = Number(r.presupuesto_disponible)

  return (
    <>
      <Encabezado titulo="Dashboard" sub={sub} />

      <div className="grid g4">
        <div className="card kpi">
          <span>Avance general</span><b>{avance}%</b>
          <div className="bar" role="progressbar" aria-valuenow={avance} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${avance}%` }} />
          </div>
        </div>
        <div className="card kpi"><span>En proceso</span><b>{r.en_proceso}</b><span>actividades activas</span></div>
        <div className="card kpi">
          <span>Próximas a vencer</span><b className="pill-warn">{r.por_vencer}</b>
          <span>aviso a {r.dias_alerta} días (configurable)</span>
        </div>
        <div className="card kpi">
          <span>Presupuesto disponible</span>
          <b className={disponible < 0 ? 'pill-bad' : ''}>{moneda(disponible)}</b>
          <span>de {moneda(proyecto.presupuesto)}</span>
        </div>
      </div>

      <div className="grid g2i mt llena tablero">
        <CargaTrabajo carga={carga} />
        <PorEstado resumen={r} />
        <Burndown datos={burndown} />
        <RequierenAtencion porVencer={porVencer} pendientes={[
          r.reuniones_por_aprobar > 0 && { a: '/calendario', texto: `${r.reuniones_por_aprobar} reunión(es) por aprobar` },
          peticiones > 0 && { a: '/agente', texto: `${peticiones} petición(es) del agente` },
          r.incidentes_abiertos > 0 && { a: '/incidentes', texto: `${r.incidentes_abiertos} incidente(s) sin resolver` },
        ].filter(Boolean)} />
      </div>
    </>
  )
}
