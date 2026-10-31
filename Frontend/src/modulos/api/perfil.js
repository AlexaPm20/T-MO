// Rutas del módulo Mi perfil (el backend las agrupa en /api/auth/)

/**
 * GET · Datos del usuario con sesión iniciada. PATCH · Edita su perfil.
 * Módulo: sesión y Mi perfil · Parte: carga de la sesión (auth/SesionProvider.jsx);
 * en Mi perfil, la tarjeta de datos y el modal «Editar perfil».
 */
export const PERFIL = 'auth/yo/'

/**
 * POST · Cambia la contraseña del usuario actual.
 * Módulo: Mi perfil · Parte: modal «Cambiar contraseña» y modal obligatorio «Cambia tu contraseña temporal» al primer ingreso.
 */
export const PERFIL_CAMBIAR_PASSWORD = 'auth/cambiar-password/'
