import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import SesionProvider from './auth/SesionProvider'
import { TemaProvider } from './tema/TemaProvider'
import './estilos/global.css'
import './estilos/base-plana.css'
import './estilos/modulos/operacion.css'
import './estilos/modulos/documentos.css'
import './estilos/modulos/sistema.css'
import './estilos/modulos/estructura.css'
import './estilos/modulos/componentes.css'
import './estilos/modulos/graficas.css'
import './estilos/modulos/dashboard.css'
import './estilos/modulos/actividades.css'
import './estilos/modulos/proyectos.css'
import './estilos/modulos/ticket.css'
import './estilos/modulos/incidentes.css'
import './estilos/modulos/calendario.css'
import './estilos/modulos/presupuesto.css'
import './estilos/modulos/usuarios.css'
import './estilos/modulos/perfil.css'
import './estilos/modulos/agente.css'
import './estilos/modulos/filtros-sistema.css'
import './estilos/modulos/animaciones.css'
import './estilos/modulos/movimiento-modulos.css'
import { etiquetarTablas } from './utilidades/tablasMovil'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Se actualiza sola cada minuto (y al volver a la pestaña) sin recargar la página: los datos cambian en su lugar
      refetchInterval: 60_000,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
      // No reintentar errores de permisos o datos (4xx); sí fallas de red
      retry: (intentos, error) => !(error?.status >= 400 && error?.status < 500) && intentos < 2,
    },
  },
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SesionProvider>
          <TemaProvider>
            <App />
          </TemaProvider>
        </SesionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)

etiquetarTablas()
