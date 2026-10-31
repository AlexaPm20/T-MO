// Rutas del módulo Usuarios y equipos (solo líder escribe)

/**
 * GET · Lista de usuarios. POST · Crea un usuario.
 * Módulo: Usuarios y equipos · Parte: tabla de usuarios y modal «Agregar usuario».
 */
export const USUARIOS = 'usuarios/'

/**
 * GET · Detalle de un usuario. PATCH · Lo edita.
 * Módulo: Usuarios y equipos · Parte: modal «Editar usuario».
 */
export const USUARIO = (id) => `usuarios/${id}/`

/**
 * POST · Activa o desactiva un usuario.
 * Módulo: Usuarios y equipos · Parte: botón activar/desactivar de cada fila de la tabla de usuarios.
 */
export const USUARIO_ESTADO = (id) => `usuarios/${id}/estado/`

/**
 * GET · Catálogo de funciones (roles dentro del equipo). POST · Crea una función.
 * Módulo: compartido y Usuarios y equipos · Parte: hook useFunciones (conexion/consultas.js), usado en Calendario
 * (filtro por función); en Usuarios y equipos, el modal «Nueva función».
 */
export const FUNCIONES = 'funciones/'

/**
 * PATCH · Edita una función. DELETE · La elimina.
 * Módulo: Usuarios y equipos · Parte: acciones de cada función del catálogo.
 */
export const FUNCION = (id) => `funciones/${id}/`

/**
 * POST · Crea un equipo en el proyecto.
 * Módulo: Usuarios y equipos · Parte: modal «Nuevo equipo · <proyecto>».
 */
export const EQUIPOS = 'equipos/'

/**
 * GET · Equipos del proyecto con sus integrantes.
 * Módulo: compartido · Parte: hook useEquipos (conexion/consultas.js), usado en Reportes/Minutas (selector de equipo del
 * editor y modal «Plantillas»); en Usuarios y equipos, la lista de equipos («Mis equipos» para el miembro).
 */
export const EQUIPOS_DEL_PROYECTO = (proyectoId) => `equipos/?proyecto=${proyectoId}`

/**
 * PATCH · Edita un equipo. DELETE · Lo elimina.
 * Módulo: Usuarios y equipos · Parte: acciones de la tarjeta de cada equipo.
 */
export const EQUIPO = (id) => `equipos/${id}/`

/**
 * POST · Agrega un integrante al equipo con su función.
 * Módulo: Usuarios y equipos · Parte: modal «Agregar a <equipo>».
 */
export const EQUIPO_INTEGRANTES = (equipoId) => `equipos/${equipoId}/integrantes/`

/**
 * PATCH · Cambia la función de un integrante. DELETE · Lo quita del equipo.
 * Módulo: Usuarios y equipos · Parte: acciones de cada integrante dentro de la tarjeta del equipo.
 */
export const EQUIPO_INTEGRANTE = (equipoId, usuarioId) => `equipos/${equipoId}/integrantes/${usuarioId}/`
