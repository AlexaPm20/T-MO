// Librerías
import { Clock } from 'lucide-react'

// Archivos del módulo
import { hace, TIPOS_NOTIFICACION } from './avisos'
import Resaltado from '../../componentes/Resaltado'

// Una notificación; al abrirla se marca como leída y lleva a su módulo
export default function ItemNotificacion({ n, onAbrir, clase = '' }) {
  const tipo = TIPOS_NOTIFICACION[n.tipo] ?? { etiqueta: n.tipo, icono: Clock, ruta: '/' }
  const Icono = tipo.icono
  return (
    <button type="button" className={`notif${n.leida ? '' : ' nueva'}${clase}`} tabIndex={clase.includes('sale') ? -1 : undefined} onClick={() => onAbrir(n, n.enlace || tipo.ruta)}>
      <span className={`notif-icono tipo-${n.tipo}`}><Icono size={18} /></span>
      <span className="notif-texto">
        <span className="notif-mensaje"><Resaltado texto={n.mensaje} /></span>
        <span className="sub">
          {tipo.etiqueta}
          {n.proyecto_nombre && <> · <span className="notif-proyecto" title={n.proyecto_nombre}>{n.proyecto_nombre}</span></>}
          {' · '}{hace(n.fecha_registro)}
        </span>
      </span>
      {/* Siempre montado: al leerla, el punto se desvanece en lugar de desaparecer de golpe */}
      <span className={`notif-punto${n.leida ? ' leido' : ''}`} aria-label={n.leida ? undefined : 'Sin leer'} aria-hidden={n.leida || undefined} />
    </button>
  )
}
