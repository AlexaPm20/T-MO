// Módulos del sistema (los mismos del prototipo). El sidebar solo muestra los permitidos al rol;
// los marcados con cabecera van en la barra superior.
export const MODULOS = [
  { ruta: 'dashboard', etiqueta: 'Dashboard', icono: 'dash', roles: ['lider'] },
  { ruta: 'proyectos', etiqueta: 'Proyectos', icono: 'folder', roles: ['lider', 'miembro'] },
  { ruta: 'actividades', etiqueta: 'Actividades', icono: 'task', roles: ['lider', 'miembro'] },
  { ruta: 'calendario', etiqueta: 'Calendario', icono: 'cal', roles: ['lider', 'miembro'] },
  { ruta: 'usuarios-equipos', etiqueta: 'Usuarios y equipos', icono: 'user', roles: ['lider'] },
  { ruta: 'reportes', etiqueta: 'Reportes', icono: 'doc', roles: ['lider', 'miembro'] },
  { ruta: 'minutas', etiqueta: 'Minutas', icono: 'note', roles: ['lider', 'miembro'] },
  { ruta: 'incidentes', etiqueta: 'Incidentes', icono: 'alert', roles: ['lider', 'miembro'] },
  { ruta: 'presupuesto', etiqueta: 'Presupuesto', icono: 'money', roles: ['lider'] },
  { ruta: 'analitica', etiqueta: 'Extracción de conocimientos', icono: 'chart', roles: ['lider'] },
  { ruta: 'agente', etiqueta: 'Agente', etiquetaMiembro: 'Mi agente', icono: 'bot', roles: ['lider', 'miembro'], cabecera: true },
  { ruta: 'perfil', etiqueta: 'Mi perfil', icono: 'me', roles: ['lider', 'miembro'], cabecera: true },
]

// Sin proyectos solo quedan los módulos que no dependen de uno (crear proyectos o responder invitaciones)
const SIN_PROYECTO = new Set(['proyectos', 'agente', 'perfil'])
export const requiereProyecto = (modulo) => !SIN_PROYECTO.has(modulo.ruta)

// Módulos permitidos para el rol
export const modulosDe = (rol) => MODULOS.filter((m) => m.roles.includes(rol))

// Módulos del menú lateral
export const menuLateral = (rol) => modulosDe(rol).filter((m) => !m.cabecera)

// Nombre del módulo de una ruta
export const etiquetaDe = (modulo, rol) => (rol === 'miembro' && modulo.etiquetaMiembro) || modulo.etiqueta

// Pantalla inicial según el rol
export const inicioDe = (rol) => (rol === 'lider' ? '/dashboard' : '/actividades')
