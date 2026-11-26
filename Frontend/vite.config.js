import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import paquete from './package.json' with { type: 'json' }

// En desarrollo, /api se redirige al backend de Django para no depender de CORS.
export default defineConfig(({ mode }) => {
  const backend = loadEnv(mode, process.cwd(), '').BACKEND_URL || 'http://localhost:8000'
  // En desarrollo, si no se levanta tmo-eventos, los eventos pueden ir al respaldo SSE de Django (runserver).
  // Con EVENTOS_URL apunta al servicio aparte; en producción Caddy lo publica en 8011.
  const eventos = process.env.EVENTOS_URL || loadEnv(mode, process.cwd(), '').EVENTOS_URL || backend
  return {
    plugins: [react()],
    // Versión de la app (package.json), visible en el menú lateral
    define: { 'import.meta.env.VITE_VERSION': JSON.stringify(paquete.version) },
    optimizeDeps: { include: ['dompurify'] },
    server: {
      port: 5173,
      proxy: {
        // SSE de la oficina: servicio aparte; el token y el resto siguen en Django
        '^/api/agente/oficina/[0-9]+/eventos/?(\\?.*)?$': { target: eventos, changeOrigin: true },
        '/api': backend,
        '/media': backend,
      },
    },
  }
})
