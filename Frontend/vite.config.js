import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import paquete from './package.json' with { type: 'json' }

// En desarrollo, /api se redirige al backend de Django para no depender de CORS.
export default defineConfig(({ mode }) => {
  const backend = loadEnv(mode, process.cwd(), '').BACKEND_URL || 'http://localhost:8000'
  return {
    plugins: [react()],
    // Versión de la app (package.json), visible en el menú lateral
    define: { 'import.meta.env.VITE_VERSION': JSON.stringify(paquete.version) },
    optimizeDeps: { include: ['dompurify'] },
    server: {
      port: 5173,
      proxy: {
        '/api': backend,
        '/media': backend,
      },
    },
  }
})
