// Rutas de autenticación y sesión

/**
 * POST · Inicia sesión con correo y contraseña; devuelve tokens JWT y el usuario.
 * Módulo: Login · Parte: formulario de inicio de sesión (auth/SesionProvider.jsx → iniciar).
 */
export const AUTH_LOGIN = 'auth/login/'

/**
 * POST · Renueva el token access con el refresh cuando expira.
 * Módulo: global · Parte: conexion/cliente.js (reintento automático tras un 401).
 */
export const AUTH_REFRESH = 'auth/refresh/'

/**
 * POST · Envía el correo para recuperar la contraseña.
 * Módulo: Login · Parte: pantalla «Recuperar contraseña» (enlace «¿Olvidaste tu contraseña?»).
 */
export const AUTH_RECUPERAR = 'auth/recuperar/'

/**
 * POST · Fija la nueva contraseña con el token recibido por correo.
 * Módulo: Login · Parte: pantalla de restablecer contraseña (enlace del correo).
 */
export const AUTH_RESTABLECER = 'auth/restablecer/'
