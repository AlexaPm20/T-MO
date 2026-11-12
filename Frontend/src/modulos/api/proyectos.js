// Rutas del módulo Proyectos

/**
 * GET · Proyectos de los que soy parte, con mi rol en cada uno (mi_rol). POST · Crea un proyecto; quien lo crea es su líder.
 * Módulo: global y Proyectos · Parte: selector de proyecto activo del layout (layout/ProyectoProvider.jsx);
 * en Proyectos, la lista principal y el modal «Nuevo proyecto».
 */
export const PROYECTOS = 'proyectos/'

/**
 * GET · Detalle de un proyecto. PATCH · Lo edita (solo un líder del proyecto).
 * Módulo: Proyectos · Parte: modal «Editar proyecto».
 */
export const PROYECTO = (id) => `proyectos/${id}/`

/**
 * GET · Integrantes del proyecto con su función y color.
 * Módulo: compartido · Parte: hook useMiembros (conexion/consultas.js), usado en Calendario (modal «Agendar/Proponer reunión»
 * y panel del día) y en Reportes/Minutas (autores y comentarios).
 */
export const PROYECTO_MIEMBROS = (proyectoId) => `proyectos/${proyectoId}/miembros/`

/**
 * GET · Personas con acceso al proyecto, su rol (líder o miembro) y sus equipos.
 * Módulo: Usuarios y equipos · Parte: tabla «Personas del proyecto».
 */
export const PROYECTO_COLABORADORES = (proyectoId) => `proyectos/${proyectoId}/colaboradores/`

/**
 * PATCH · Cambia el área de una persona. DELETE · El líder la quita del proyecto; un miembro sobre sí mismo solo pide su salida.
 * Módulo: Usuarios y equipos y Proyectos · Parte: selector de rol y botón «Quitar»; botón «Salir del proyecto».
 */
export const PROYECTO_COLABORADOR = (proyectoId, usuarioId) => `proyectos/${proyectoId}/colaboradores/${usuarioId}/`

/**
 * POST {aprobar} · El líder aprueba (quita a la persona) o rechaza la solicitud de salida de un miembro.
 * Módulo: Usuarios y equipos · Parte: botones «Aprobar salida» / «Rechazar» en la tabla de personas.
 */
export const PROYECTO_COLABORADOR_SALIDA = (proyectoId, usuarioId) => `proyectos/${proyectoId}/colaboradores/${usuarioId}/salida/`

/**
 * GET · Invitaciones pendientes del proyecto. POST · Invita a un correo con un área; responde correo_enviado y, si el
 * correo no salió, el enlace para compartirlo a mano.
 * Módulo: Usuarios y equipos · Parte: formulario «Invitar» de «Personas del proyecto» y lista de invitaciones pendientes.
 */
export const PROYECTO_INVITACIONES = (proyectoId) => `proyectos/${proyectoId}/invitaciones/`

/**
 * DELETE · Cancela una invitación pendiente.
 * Módulo: Usuarios y equipos · Parte: botón «Cancelar» de cada invitación pendiente.
 */
export const PROYECTO_INVITACION = (proyectoId, id) => `proyectos/${proyectoId}/invitaciones/${id}/`

/**
 * POST · Vuelve a enviar el correo de una invitación pendiente (misma respuesta que al invitar).
 * Módulo: Usuarios y equipos · Parte: botón «Reenviar» de cada invitación pendiente.
 */
export const PROYECTO_INVITACION_REENVIAR = (proyectoId, id) => `proyectos/${proyectoId}/invitaciones/${id}/reenviar/`

/**
 * GET · Invitaciones pendientes dirigidas a mi correo.
 * Módulo: Invitaciones y Proyectos · Parte: lista de invitaciones y aviso en Proyectos.
 */
export const INVITACIONES = 'invitaciones/'

/**
 * POST · Acepta o rechaza una invitación (respuesta: 'aceptar' o 'rechazar').
 * Módulo: Invitaciones · Parte: botones «Aceptar» y «Rechazar».
 */
export const INVITACION_RESPONDER = (id, respuesta) => `invitaciones/${id}/${respuesta}/`

/**
 * POST · Sube un archivo al proyecto.
 * Módulo: Proyectos · Parte: sección de archivos del detalle del proyecto (botón subir archivo).
 */
export const ARCHIVOS_PROYECTO = 'archivos-proyecto/'

/**
 * GET · Archivos subidos a un proyecto.
 * Módulo: Proyectos · Parte: sección de archivos del detalle del proyecto (lista).
 */
export const ARCHIVOS_DEL_PROYECTO = (proyectoId) => `archivos-proyecto/?proyecto=${proyectoId}`

/**
 * DELETE · Elimina un archivo del proyecto (solo quien lo subió o el líder).
 * Módulo: Proyectos · Parte: botón eliminar de cada archivo del detalle del proyecto.
 */
export const ARCHIVO_PROYECTO = (id) => `archivos-proyecto/${id}/`

/**
 * GET · Descarga un archivo del proyecto (los enlaces externos se abren directo).
 * Módulo: Proyectos · Parte: botón «Descargar» de los archivos del detalle del proyecto.
 */
export const DESCARGAR_ARCHIVO_PROYECTO = (id) => `archivos-proyecto/${id}/descargar/`
