// Librerías
import { QueryClient } from '@tanstack/react-query'

// Cliente único de React Query. Los datos operativos se refrescan cada minuto; los catálogos pueden pisar
// este valor con su propio staleTime. La caché persistente vive en conexion/cache.js.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Se conserva lo suficiente para que la caché persistente de 24 h no se vacíe por recolección en memoria.
      gcTime: 24 * 60 * 60 * 1000,
      refetchInterval: 60_000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
      retry: (intentos, error) => !(error?.status >= 400 && error?.status < 500) && intentos < 2,
    },
  },
})
