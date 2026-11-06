// Rutas del módulo Usuarios y equipos (solo líder escribe)

/**
 * GET · Personas con las que comparto algún proyecto (las cuentas se crean con el registro).
 * Módulo: Usuarios y equipos · Parte: consulta de personas.
 */
export const USUARIOS = 'usuarios/'

/**
 * GET · Detalle de una persona.
 * Módulo: Usuarios y equipos · Parte: detalle de una persona.
 */
export const USUARIO = (id) => `usuarios/${id}/`

/**
 * POST · Activa o desactiva un usuario.
 * Módulo: Usuarios y equipos · Parte: botón activar/desactivar de cada fila de la tabla de usuarios.
 */
export const USUARIO_ESTADO = (id) => `usuarios/${id}/estado/`

/**
 * POST · Crea un área de trabajo en el proyecto (solo su líder).
 * Módulo: Usuarios y equipos · Parte: tarjeta «Áreas de trabajo».
 */
export const FUNCIONES = 'funciones/'

/**
 * GET · Áreas de trabajo del proyecto.
 * Módulo: compartido · Parte: hook useFunciones (conexion/consultas.js), usado en Calendario (filtros) y en Usuarios y equipos.
 */
export const FUNCIONES_DEL_PROYECTO = (proyectoId) => `funciones/?proyecto=${proyectoId}`

/**
 * PATCH · Edita un área de trabajo. DELETE · La elimina (si nadie la usa).
 * Módulo: Usuarios y equipos · Parte: acciones de cada área de trabajo.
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
 * POST · Agrega una persona del proyecto al equipo.
 * Módulo: Usuarios y equipos · Parte: selector «Agregar persona» de cada equipo.
 */
export const EQUIPO_INTEGRANTES = (equipoId) => `equipos/${equipoId}/integrantes/`

/**
 * DELETE · Quita a la persona del equipo (sigue en el proyecto).
 * Módulo: Usuarios y equipos · Parte: botón × de cada integrante del equipo.
 */
export const EQUIPO_INTEGRANTE = (equipoId, usuarioId) => `equipos/${equipoId}/integrantes/${usuarioId}/`
