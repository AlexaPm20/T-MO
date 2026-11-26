// Datos de la oficina virtual: departamentos, especialistas, NPC y mascotas.
// Todo es estático y local: no ejecuta IA ni consume tokens.

export const DEPARTAMENTOS = [
  { id: 'desarrollo', nombre: 'Desarrollo', color: '#244CA5', x: 21, y: 4, w: 29, h: 24 },
  { id: 'calidad', nombre: 'Calidad', color: '#B97612', x: 52, y: 4, w: 20, h: 24 },
  { id: 'producto', nombre: 'Producto y Diseño', color: '#5A2D7C', x: 74, y: 4, w: 24, h: 24 },
  { id: 'gestion', nombre: 'Gestión y Entrega', color: '#2A8A68', x: 21, y: 30, w: 29, h: 22 },
]

export const ZONAS = [
  { id: 'recepcion', nombre: 'Recepción', x: 2, y: 4, w: 16, h: 18, color: '#E9EDF9' },
  ...DEPARTAMENTOS,
  { id: 'agentes', nombre: 'Sala de agentes personales', x: 52, y: 30, w: 46, h: 22, color: '#F4EEFA' },
  { id: 'cafeteria', nombre: 'Cafetería', x: 2, y: 56, w: 24, h: 20, color: '#FFF3DE' },
  { id: 'recreativa', nombre: 'Sala recreativa', x: 28, y: 56, w: 44, h: 40, color: '#EAF5EF' },
  { id: 'ventana', nombre: 'Ventana / descanso', x: 74, y: 56, w: 24, h: 40, color: '#EAF1F8' },
]

export const DESTINOS = {
  cafeteria: [{ x: 8, y: 63 }, { x: 15, y: 63 }, { x: 12, y: 70 }],
  recreativa: [{ x: 34, y: 64 }, { x: 42, y: 64 }, { x: 38, y: 76 }, { x: 52, y: 68 }],
  lectura: [{ x: 31, y: 79 }, { x: 38, y: 79 }],
  futbolito: [{ x: 52, y: 65 }, { x: 58, y: 70 }],
  ventana: [{ x: 82, y: 66 }, { x: 88, y: 70 }, { x: 84, y: 82 }],
  recepcion: [{ x: 6, y: 14 }, { x: 13, y: 18 }],
}

const descansos = ['cafeteria', 'recreativa', 'lectura', 'ventana']

export const ESPECIALISTAS = [
  {
    id: 'nara', nombre: 'Nara', depto: 'desarrollo', lider: true, especialidad: 'Frontend',
    color: '#244CA5', x: 25, y: 12, favoritas: ['cafeteria', 'lectura', 'recreativa'],
    enfoque: 'Revisar la navegación y los componentes del tablero.',
    revisa: ['Componentes', 'Navegación', 'Diseño responsive', 'Accesibilidad'],
    cuando: 'Cuando una pantalla no se ve bien o falla la navegación.',
    modulos: ['Actividades', 'Dashboard'], noHace: 'No modifica archivos ni ejecuta acciones.',
  },
  {
    id: 'bruno', nombre: 'Bruno', depto: 'desarrollo', lider: false, especialidad: 'Backend',
    color: '#1C3E7A', x: 36, y: 12, favoritas: ['cafeteria', 'recreativa', 'ventana'],
    enfoque: 'Revisar las APIs y las reglas de permisos.',
    revisa: ['APIs', 'Modelos', 'Permisos', 'Base de datos'],
    cuando: 'Cuando un dato no llega, falla una regla o hay un error del servidor.',
    modulos: ['Actividades', 'Proyectos'], noHace: 'No toca la base de datos por su cuenta.',
  },
  {
    id: 'nexo', nombre: 'Nexo', depto: 'desarrollo', lider: false, especialidad: 'Integración / despliegue',
    color: '#2A8A68', x: 47, y: 12, favoritas: ['cafeteria', 'ventana', 'recreativa'],
    enfoque: 'Comprobar servicios y variables del despliegue.',
    revisa: ['Configuración', 'Servicios', 'Variables de entorno', 'Verificación final'],
    cuando: 'Cuando hay que desplegar o revisar por qué un servicio no arranca.',
    modulos: ['Consola', 'Agente'], noHace: 'No despliega ni cambia servidores sin autorización.',
  },
  {
    id: 'tessa', nombre: 'Tessa', depto: 'calidad', lider: true, especialidad: 'QA / Testing',
    color: '#B97612', x: 56, y: 12, favoritas: ['lectura', 'cafeteria', 'recreativa'],
    enfoque: 'Preparar casos de prueba para los flujos nuevos.',
    revisa: ['Casos de prueba', 'Regresiones', 'Criterios de aceptación'],
    cuando: 'Antes de cerrar una función o cuando algo dejó de funcionar.',
    modulos: ['Actividades', 'Incidentes'], noHace: 'No modifica el código para hacer pasar una prueba.',
  },
  {
    id: 'vera', nombre: 'Vera', depto: 'calidad', lider: false, especialidad: 'Seguridad / accesibilidad',
    color: '#8A5A00', x: 65, y: 12, favoritas: ['ventana', 'lectura', 'cafeteria'],
    enfoque: 'Revisar permisos, contraste y navegación con teclado.',
    revisa: ['Permisos', 'Datos sensibles', 'Contraste', 'Teclado y lectores'],
    cuando: 'Cuando una pantalla necesita ser accesible o hay datos delicados.',
    modulos: ['Usuarios', 'Consola'], noHace: 'No expone ni copia datos sensibles.',
  },
  {
    id: 'uma', nombre: 'Uma', depto: 'producto', lider: true, especialidad: 'UX / diseño',
    color: '#5A2D7C', x: 78, y: 12, favoritas: ['lectura', 'cafeteria', 'ventana'],
    enfoque: 'Ordenar el flujo de la nueva pantalla.',
    revisa: ['Flujos', 'Jerarquía visual', 'Consistencia', 'Experiencia de uso'],
    cuando: 'Cuando una pantalla se siente confusa o hay que decidir un flujo.',
    modulos: ['Actividades', 'Agente'], noHace: 'No cambia estilos sin revisar el estándar.',
  },
  {
    id: 'dora', nombre: 'Dora', depto: 'producto', lider: false, especialidad: 'Documentación',
    color: '#7A4E9E', x: 90, y: 12, favoritas: ['lectura', 'cafeteria', 'ventana'],
    enfoque: 'Actualizar la guía y el changelog.',
    revisa: ['Minutas', 'Reportes', 'Guías', 'Changelog'],
    cuando: 'Cuando hay que dejar por escrito lo que cambió o cómo se usa.',
    modulos: ['Documentos', 'Reportes'], noHace: 'No inventa datos ni acuerdos.',
  },
  {
    id: 'lia', nombre: 'Lía', depto: 'gestion', lider: true, especialidad: 'Coordinación / PM',
    color: '#2A8A68', x: 25, y: 38, favoritas: ['cafeteria', 'recreativa', 'ventana'],
    enfoque: 'Revisar prioridades y dependencias de la semana.',
    revisa: ['Prioridades', 'Dependencias', 'Bloqueos', 'Seguimiento'],
    cuando: 'Cuando hay que decidir qué sigue o destrabar al equipo.',
    modulos: ['Dashboard', 'Actividades'], noHace: 'No cambia prioridades sin acordarlo.',
  },
  {
    id: 'gito', nombre: 'Gito', depto: 'gestion', lider: false, especialidad: 'Git / versionamiento',
    color: '#4A5A7A', x: 36, y: 38, favoritas: ['cafeteria', 'recreativa', 'lectura'],
    enfoque: 'Revisar ramas, commits y etiquetas.',
    revisa: ['Ramas', 'Commits', 'Tags', 'Revisión de cambios'],
    cuando: 'Antes de integrar, etiquetar o publicar una versión.',
    modulos: ['Consola', 'Documentos'], noHace: 'No hace push ni tags sin autorización.',
  },
  {
    id: 'ada', nombre: 'Ada', depto: 'gestion', lider: false, especialidad: 'Datos / analítica',
    color: '#6A4A9A', x: 47, y: 38, favoritas: ['lectura', 'cafeteria', 'ventana'],
    enfoque: 'Revisar indicadores y consultas del proyecto.',
    revisa: ['Indicadores', 'Consultas', 'Reportes', 'Conocimiento'],
    cuando: 'Cuando se necesitan cifras o entender una tendencia.',
    modulos: ['Dashboard', 'Consola'], noHace: 'No inventa cifras ni conclusiones.',
  },
]

export const NPC = [
  {
    id: 'pip', nombre: 'Pip', tipo: 'npc', rol: 'Mensajero', color: '#4A6FA5',
    x: 6, y: 14, favoritas: ['recepcion', 'cafeteria', 'recreativa'],
    frase: 'Si necesitas llevar un recado, aquí ando.',
  },
  {
    id: 'mora', nombre: 'Mora', tipo: 'npc', rol: 'Practicante', color: '#B97612',
    x: 12, y: 22, favoritas: ['cafeteria', 'lectura', 'recreativa'],
    frase: 'Estoy aprendiendo cómo se organiza el equipo.',
  },
  {
    id: 'tico', nombre: 'Tico', tipo: 'npc', rol: 'Visita', color: '#5A7A9A',
    x: 8, y: 70, favoritas: ['recreativa', 'futbolito', 'ventana'],
    frase: 'Vine a ver cómo trabajan; no me pierdan de vista.',
  },
  {
    id: 'nube', nombre: 'Nube', tipo: 'npc', rol: 'Apoyo de la oficina', color: '#2A8A68',
    x: 18, y: 64, favoritas: ['cafeteria', 'recreativa', 'ventana'],
    frase: 'Si falta café o hay que mover algo, yo me encargo.',
  },
]

export const MASCOTAS = [
  {
    id: 'luna', nombre: 'Luna', tipo: 'mascota', especie: 'gata', color: '#5A4A6A',
    x: 34, y: 70, favoritas: ['recreativa', 'lectura', 'ventana', 'recepcion'],
    frase: 'Miau. Si me ves dormida, no me despiertes.',
  },
  {
    id: 'toby', nombre: 'Toby', tipo: 'mascota', especie: 'perro', color: '#B97612',
    x: 54, y: 68, favoritas: ['recreativa', 'recepcion', 'futbolito', 'cafeteria'],
    frase: 'Guau. ¿Vamos por el futbolito?',
  },
]

const COLORES_PERSONALES = ['#244CA5', '#5A2D7C', '#2A8A68', '#B97612', '#4A5A7A', '#8A5A00', '#6A4A9A', '#1C3E7A']

// Un agente personal por usuario registrado, distribuido alrededor de la mesa.
export function crearAgentesPersonales(usuarios = []) {
  return usuarios.map((usuario, indice) => ({
    id: `persona-${usuario.id}`,
    nombre: `Agente de ${usuario.nombre}`,
    tipo: 'personal',
    persona: usuario.nombre_completo,
    foto: usuario.foto,
    color: COLORES_PERSONALES[indice % COLORES_PERSONALES.length],
    x: 55 + (indice % 5) * 9,
    y: 34 + Math.floor(indice / 5) * 4.5,
    favoritas: ['recepcion', 'cafeteria', 'recreativa', 'lectura', 'ventana'],
    frase: `Represento a ${usuario.nombre_completo} en la oficina.`,
  }))
}

export function crearActores(usuarios = []) {
  const especialistas = ESPECIALISTAS.map((a) => ({ ...a, tipo: 'especialista' }))
  return [...especialistas, ...crearAgentesPersonales(usuarios), ...NPC, ...MASCOTAS]
}

export const EQUIPO_POR_DEPARTAMENTO = DEPARTAMENTOS.map((departamento) => ({
  ...departamento,
  integrantes: ESPECIALISTAS.filter((a) => a.depto === departamento.id),
}))

export { descansos }
