// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { PETICION_RESOLVER } from '../api'

// Proyecto activo
import { useProyectoActivo } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import { aviso } from '../../componentes/aviso'

// Utilidades
import { fechaHora } from '../../utilidades/formato'
import Resaltado from '../../componentes/Resaltado'

export const TIPOS = {
  asignar_actividad: 'Asignar actividad', crear_actividad: 'Crear actividad', estado_actividad: 'Estado de actividad',
  agendar_reunion: 'Agendar reunión', enviar_aviso: 'Aviso o correo', crear_reporte: 'Crear reporte',
  crear_minuta: 'Crear minuta', registrar_incidente: 'Registrar incidente', estado_incidente: 'Estado de incidente',
  consultar: 'Consulta',
}
export const ESTADOS = {
  pendiente: ['Por aprobar', 'warn'], ejecutada: ['Ejecutada', 'ok'], aprobada: ['Aceptada', 'ok'],
  rechazada: ['Denegada', 'bad'], respondida: ['Respondida', 'p'],
}

// La pantalla no depende del proyecto activo: es líder si lidera algún proyecto
export function useEsLider() {
  const { proyectos } = useProyectoActivo()
  return proyectos.some((p) => p.mi_rol === 'lider')
}

// Tras ejecutar o resolver una petición pueden cambiar actividades, reuniones y avisos
export function refrescarTrasAgente(cliente) {
  for (const clave of ['peticiones', 'dashboard', 'actividades', 'reuniones', 'calendario', 'notificaciones']) {
    cliente.invalidateQueries({ queryKey: [clave] })
  }
}

// Una petición con su estado, riesgo y la respuesta del agente. «fila» la muestra como renglón de una lista
export function Peticion({ peticion: p, conUsuario, compacta = false, fila = false, clase: presencia = '', children }) {
  const [etiqueta, clase] = ESTADOS[p.estado] ?? [p.estado, '']
  if (fila) {
    return (
      <li className={`peticion-fila${presencia}`}>
        <div className="peticion-fila-texto">
          <p className="comando"><Resaltado texto={p.comando} /></p>
          {p.respuesta && <p className="respuesta"><Resaltado texto={p.respuesta} /></p>}
        </div>
        <div className="peticion-fila-tags">
          <span className={`tag ${clase}`}>{etiqueta}</span>
          <span className="tag">{TIPOS[p.tipo] ?? p.tipo}</span>
          {p.riesgo === 'alto' && <span className="tag bad">Alto riesgo</span>}
        </div>
        <div className="peticion-fila-quien">
          {conUsuario ? <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><Avatar nombre={p.usuario_nombre} />{p.usuario_nombre}</span>
            : <span className="sub">Tú</span>}
          <small>{fechaHora(p.fecha_registro)}</small>
        </div>
      </li>
    )
  }
  return (
    <li className={`peticion${compacta ? ' compacta' : ''}${presencia}`}>
      <div className="row envuelve" style={{ gap: 6 }}>
        <span className={`tag ${clase}`}>{etiqueta}</span>
        <span className="tag">{TIPOS[p.tipo] ?? p.tipo}</span>
        {p.riesgo === 'alto' && <span className="tag bad">Alto riesgo</span>}
        {p.canal === 'web' && <span className="tag">Chat</span>}
      </div>
      <p className="comando"><Resaltado texto={p.comando} /></p>
      {p.respuesta && !compacta && <p className="respuesta"><Resaltado texto={p.respuesta} /></p>}
      <p className="sub row envuelve" style={{ gap: 8 }}>
        {conUsuario && <><Avatar nombre={p.usuario_nombre} />{p.usuario_nombre} ·</>}
        {fechaHora(p.fecha_registro)}
      </p>
      {children}
    </li>
  )
}

// Petición de alto riesgo con los botones para aceptarla (se ejecuta) o denegarla
export function PeticionPendiente({ peticion, clase = '' }) {
  const cliente = useQueryClient()
  const resolver = useMutation({
    mutationFn: (aprobar) => api(PETICION_RESOLVER(peticion.id), { metodo: 'POST', datos: { aprobar } }),
    onSuccess: (r) => {
      refrescarTrasAgente(cliente)
      aviso(r.estado === 'aprobada' ? 'Petición aceptada y ejecutada' : 'Petición denegada')
    },
    onError: (e) => aviso(e.message),
  })
  return (
    <Peticion peticion={peticion} conUsuario clase={clase}>
      <div className="row acciones-peticion">
        <button className="btn ghost chico peligro-suave" disabled={resolver.isPending} aria-busy={resolver.isPending} onClick={() => resolver.mutate(false)}>Denegar</button>
        <button className="btn chico" disabled={resolver.isPending} aria-busy={resolver.isPending} onClick={() => resolver.mutate(true)}>Aceptar</button>
      </div>
    </Peticion>
  )
}
