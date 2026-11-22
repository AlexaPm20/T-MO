// Librerías
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, Gauge, ListTodo, Wallet } from 'lucide-react'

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
import Esqueleto from '../../componentes/Esqueleto'
import { useAparecerAlScroll } from '../../utilidades/scroll'

// Dashboard del proyecto activo
export default function DashboardPage() {
  const { proyecto } = useProyectoActivo()
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', proyecto?.id],
    queryFn: () => api(PROYECTO_DASHBOARD(proyecto.id)),
    enabled: !!proyecto,
  })
  useAparecerAlScroll('.bento-dashboard > *', data)

  if (!proyecto) {
    return <><Encabezado titulo="Dashboard" /><div className="card vacio">Aún no hay proyectos. Crea uno en el módulo de Proyectos.</div></>
  }
  const sub = `${proyecto.nombre} · estado al ${fechaLarga(hoyIso())}`
  if (isLoading) return <><Encabezado titulo="Dashboard" sub={sub} /><Esqueleto forma="kpis" /></>
  if (error) return <><Encabezado titulo="Dashboard" sub={sub} /><div className="card error">{error.message}</div></>

  const { resumen: r, carga, burndown, por_vencer: porVencer, peticiones_pendientes: peticiones } = data
  const avance = Math.round(Number(r.avance))
  const disponible = Number(r.presupuesto_disponible)

  return (
    <>
      <Encabezado titulo="Dashboard" sub={sub} />

      <div className="bento bento-dashboard kpis-compactas">
        <div className="card kpi b-avance">
          <span className="kpi-tit"><i className="kpi-ico"><Gauge size={20} /></i>Avance general</span><b>{avance}%</b>
          <div className="bar" role="progressbar" aria-valuenow={avance} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${avance}%` }} />
          </div>
        </div>
        <div className="card kpi b-proceso"><span className="kpi-tit"><i className="kpi-ico"><ListTodo size={20} /></i>En proceso</span><b>{r.en_proceso}</b></div>
        <div className="card kpi b-vencer" title={`Aviso a ${r.dias_alerta} días`}>
          <span className="kpi-tit"><i className="kpi-ico"><CalendarClock size={20} /></i>Próximas a vencer</span><b className="pill-warn">{r.por_vencer}</b>
        </div>
        <div className="card kpi b-presup">
          <span className="kpi-tit"><i className="kpi-ico"><Wallet size={20} /></i>Presupuesto disponible</span>
          <b className={disponible < 0 ? 'pill-bad' : ''}>{moneda(disponible)}</b>
        </div>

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
