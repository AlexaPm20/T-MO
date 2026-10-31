// Conexión base con el backend (Django REST)

/**
 * URL del servidor backend, tomada de VITE_API_URL en .env (vacío = mismo origen, vía proxy de Vite).
 * Módulo: global · Parte: conexion/cliente.js, antepuesta a todas las peticiones.
 */
export const URL_BACKEND = import.meta.env.VITE_API_URL ?? ''

/**
 * Prefijo de todas las rutas de la API; las variables de esta carpeta son relativas a él.
 * Módulo: global · Parte: conexion/cliente.js (función api).
 */
export const PREFIJO_API = `${URL_BACKEND}/api/`
