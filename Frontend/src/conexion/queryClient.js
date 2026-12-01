// Librerías
import { QueryClient } from '@tanstack/react-query'

// Cliente único de React Query. Solo las pantallas vivas piden refresco periódico (notificaciones, dashboard y
// agentes); el resto se actualiza al entrar o al volver a la pestaña. La caché persistente vive en conexion/cache.js.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Se conserva lo suficiente para que la caché persistente de 24 h no se vacíe por recolección en memoria.
      gcTime: 24 * 60 * 60 * 1000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
      retry: (intentos, error) => !(error?.status >= 400 && error?.status < 500) && intentos < 2,
    },
  },
})
