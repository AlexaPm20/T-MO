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
import Indicador from '../../layout/Indicador'
import { useCambio } from '../presenciaLista'

// Dashboard del proyecto activo
export default function DashboardPage() {
  const { proyecto } = useProyectoActivo()
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', proyecto?.id],
    queryFn: () => api(PROYECTO_DASHBOARD(proyecto.id)),
    enabled: !!proyecto,
  })
  useAparecerAlScroll('.bento-dashboard > *', data)
  // Las cifras que cambian (al volver de otra sección o al recargar) hacen un relevo corto
  const cambioAvance = useCambio(data ? Math.round(Number(data.resumen.avance)) : null)
  const cambioProceso = useCambio(data?.resumen.en_proceso)
  const cambioVencer = useCambio(data?.resumen.por_vencer)
  const cambioDisponible = useCambio(data?.resumen.presupuesto_disponible)

  if (!proyecto) {
    return <><Encabezado titulo="Dashboard" /><div className="card vacio">Aún no hay proyectos. Crea uno en el módulo de Proyectos.</div></>
  }
  const sub = `${proyecto.nombre} · estado al ${fechaLarga(hoyIso())}`
  if (isLoading) return <><Encabezado titulo="Dashboard" sub={sub} /><Esqueleto forma="dashboard" etiqueta="Cargando el dashboard" /></>
  if (error) return <><Encabezado titulo="Dashboard" sub={sub} /><div className="card error">{error.message}</div></>

  const { resumen: r, carga, burndown, por_vencer: porVencer, peticiones_pendientes: peticiones } = data
  const avance = Math.round(Number(r.avance))
  const disponible = Number(r.presupuesto_disponible)

  return (
    <>
      <Encabezado titulo="Dashboard" sub={sub} />

      <div className="bento bento-dashboard kpis-compactas">
        <Indicador base="" className="b-avance" icono={Gauge} titulo="Avance general" valor={<span className={`cifra-mov ${cambioAvance}`}>{avance}%</span>}>
          <div className="bar" role="progressbar" aria-valuenow={avance} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${avance}%` }} />
          </div>
        </Indicador>
        <Indicador base="" className="b-proceso" icono={ListTodo} titulo="En proceso" valor={<span className={`cifra-mov ${cambioProceso}`}>{r.en_proceso}</span>} />
        <Indicador base="" className="b-vencer" icono={CalendarClock} titulo="Próximas a vencer" valor={<span className={`cifra-mov ${cambioVencer}`}>{r.por_vencer}</span>}
          claseValor="pill-warn" nota={`Aviso a ${r.dias_alerta} días`} />
        <Indicador base="" className="b-presup" icono={Wallet} titulo="Presupuesto disponible" valor={<span className={`cifra-mov ${cambioDisponible}`}>{moneda(disponible)}</span>}
          claseValor={disponible < 0 ? 'pill-bad' : ''} />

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
