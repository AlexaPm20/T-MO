// Componentes
import Encabezado from '../componentes/Encabezado'
import Conversacion from '../modulos/agente/Conversacion'

// Variables de la API (rutas del backend)
import { CONSOLA_CHAT } from '../modulos/api'

// Sesión
import { useSesion } from '../auth/contexto'

// Chat de la consola: el mismo Tmo-T AI con tus permisos; cada respuesta dice cómo se resolvió
export default function ChatConsola() {
  const { usuario } = useSesion()
  return (
    <>
      <Encabezado titulo="Chat" sub="Prueba a Tmo-T AI con tus permisos; cada respuesta indica cómo se resolvió y queda en el registro" />
      <div className="agente-area llena">
        <Conversacion nombre={usuario.nombre_pila ?? usuario.nombre_completo} ruta={CONSOLA_CHAT} mostrarVia />
      </div>
    </>
  )
}
