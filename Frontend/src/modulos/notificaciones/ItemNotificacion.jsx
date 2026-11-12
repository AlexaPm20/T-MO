// Librerías
import { Clock } from 'lucide-react'

// Archivos del módulo
import { hace, TIPOS_NOTIFICACION } from './avisos'
import Resaltado from '../../componentes/Resaltado'

// Una notificación; al abrirla se marca como leída y lleva a su módulo
export default function ItemNotificacion({ n, onAbrir }) {
  const tipo = TIPOS_NOTIFICACION[n.tipo] ?? { etiqueta: n.tipo, icono: Clock, ruta: '/' }
  const Icono = tipo.icono
  return (
    <button type="button" className={`notif${n.leida ? '' : ' nueva'}`} onClick={() => onAbrir(n, n.enlace || tipo.ruta)}>
      <span className={`notif-icono tipo-${n.tipo}`}><Icono size={18} /></span>
      <span className="notif-texto">
        <span className="notif-mensaje"><Resaltado texto={n.mensaje} /></span>
        <span className="sub">{tipo.etiqueta} · {hace(n.fecha_registro)}</span>
      </span>
      {!n.leida && <span className="notif-punto" aria-label="Sin leer" />}
    </button>
  )
}
