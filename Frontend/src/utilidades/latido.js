import { useEffect } from 'react'

// Mientras haya sesión abierta, avisa cada minuto al servidor que la página sigue abierta.
// Lo contesta Caddy (/latido, 204, sin pasar por Django) y su bitácora permite contar cuántas
// personas hay conectadas. Solo en producción.
export function useLatido(activo) {
  useEffect(() => {
    if (!import.meta.env.PROD || !activo) return undefined
    const latir = () => fetch('/latido', { cache: 'no-store', keepalive: true }).catch(() => {})
    latir()
    const id = setInterval(latir, 60_000)
    return () => clearInterval(id)
  }, [activo])
}
