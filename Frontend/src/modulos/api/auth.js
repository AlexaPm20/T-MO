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
 * POST · Cierra la sesión activa en el servidor.
 */
export const AUTH_LOGOUT = 'auth/logout/'

/**
 * POST {correo} · Envía un código al correo para liberar la sesión de otro dispositivo.
 */
export const AUTH_SESION_CODIGO = 'auth/sesion/codigo/'

/**
 * POST {correo, codigo} · Cierra la sesión anterior después de validar el código.
 */
export const AUTH_SESION_LIBERAR = 'auth/sesion/liberar/'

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

/**
 * PATCH · Guarda la apariencia elegida para el monito de la oficina; {"apariencia": null} vuelve a la automática.
 * Módulo: Oficina · Parte: modal «Personaliza tu agente» (modulos/oficina/PersonalizarAgente.jsx).
 */
export const AUTH_APARIENCIA = 'auth/yo/apariencia/'

/**
 * POST · Crea una cuenta; con el token de una invitación al mismo correo queda verificada.
 * Módulo: auth · Parte: pantalla «Crear cuenta» (auth/Registro.jsx).
 */
export const AUTH_REGISTRO = 'auth/registro/'

/**
 * POST · Verifica el correo con el token del enlace.
 * Módulo: auth · Parte: pantalla «Verificar correo» (auth/Verificar.jsx).
 */
export const AUTH_VERIFICAR = 'auth/verificar/'

/**
 * POST · Reenvía el enlace de verificación.
 * Módulo: auth · Parte: aviso de correo sin verificar en el login, el registro y la verificación.
 */
export const AUTH_REENVIAR_VERIFICACION = 'auth/reenviar-verificacion/'
