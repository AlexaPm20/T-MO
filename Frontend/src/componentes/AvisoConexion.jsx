// Aviso discreto cuando el navegador pierde la red: no se permiten cambios hasta recuperar la conexión.
import { WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'

export default function AvisoConexion() {
  const [enLinea, setEnLinea] = useState(() => typeof navigator === 'undefined' || navigator.onLine)
  useEffect(() => {
    const si = () => setEnLinea(true)
    const no = () => setEnLinea(false)
    window.addEventListener('online', si)
    window.addEventListener('offline', no)
    return () => {
      window.removeEventListener('online', si)
      window.removeEventListener('offline', no)
    }
  }, [])
  if (enLinea) return null
  return <div className="aviso-conexion" role="status" aria-live="polite">
    <WifiOff size={16} aria-hidden="true" /> Sin conexión · los cambios están deshabilitados
  </div>
}
