import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import SesionProvider from './auth/SesionProvider'
import AvisoMantenimiento from './componentes/AvisoMantenimiento'
import { CACHE_BUSTER, CACHE_MAX_AGE, dehydrateOptions, persister } from './conexion/cache'
import { leerTokens } from './conexion/cliente'
import { iniciarSondeo } from './conexion/mantenimiento'
import { queryClient } from './conexion/queryClient'
import { TemaProvider } from './tema/TemaProvider'
import '@fontsource/plus-jakarta-sans/latin-400.css'
import '@fontsource/plus-jakarta-sans/latin-500.css'
import '@fontsource/plus-jakarta-sans/latin-600.css'
import '@fontsource/plus-jakarta-sans/latin-700.css'
import '@fontsource/plus-jakarta-sans/latin-800.css'
import './estilos/global.css'
import './estilos/modulos/operacion.css'
import './estilos/modulos/documentos.css'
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
import './estilos/modulos/archivos.css'
import './estilos/modulos/estandar-ui.css'
import './estilos/modulos/filtros-plegables.css'
import { etiquetarTablas } from './utilidades/tablasMovil'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient}
      persistOptions={{ persister, maxAge: CACHE_MAX_AGE, buster: CACHE_BUSTER, dehydrateOptions }}>
      <BrowserRouter>
        <SesionProvider>
          <TemaProvider>
            <App />
          </TemaProvider>
        </SesionProvider>
      </BrowserRouter>
    </PersistQueryClientProvider>
  </StrictMode>,
)

// En su propia raíz: si una página falla (por ejemplo, no se pudo descargar durante el deploy), la alerta sigue viva
createRoot(document.body.appendChild(document.createElement('div'))).render(<StrictMode><AvisoMantenimiento /></StrictMode>)
iniciarSondeo(() => Boolean(leerTokens()?.access))

etiquetarTablas()
