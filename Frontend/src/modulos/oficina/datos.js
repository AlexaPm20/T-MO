// Datos de la oficina virtual: departamentos, especialistas, NPC y mascotas.
// Todo es estático y local: no ejecuta IA ni consume tokens.

// Coordenadas en un plano lógico de 0 a 100 (x hacia la derecha, y hacia el frente).
// La escena 3D las convierte a metros; ver escena.js.
export const DEPARTAMENTOS = [
  { id: 'desarrollo', nombre: 'Desarrollo', color: '#244CA5', piso: 'madera', x: 2, y: 30, w: 28, h: 30 },
  { id: 'gestion', nombre: 'Gestión y Entrega', color: '#2A8A68', piso: 'madera', x: 32, y: 2, w: 28, h: 24 },
  { id: 'calidad', nombre: 'Calidad', color: '#B97612', piso: 'alfombra', x: 68, y: 30, w: 30, h: 20 },
  { id: 'producto', nombre: 'Producto y Diseño', color: '#5A2D7C', piso: 'alfombra', x: 68, y: 52, w: 30, h: 22 },
]

export const ZONAS = [
  { id: 'cafeteria', nombre: 'Cafetería', color: '#B97612', piso: 'baldosa', x: 2, y: 2, w: 28, h: 24 },
  { id: 'juntas', nombre: 'Sala de juntas', color: '#244CA5', piso: 'madera', x: 62, y: 2, w: 36, h: 24 },
  ...DEPARTAMENTOS,
  { id: 'patio', nombre: 'Patio', color: '#2A8A68', piso: 'pasto', x: 36, y: 34, w: 26, h: 28 },
  { id: 'agentes', nombre: 'Agentes personales', color: '#5A2D7C', piso: 'alfombra', x: 2, y: 64, w: 28, h: 34 },
  { id: 'recepcion', nombre: 'Recepción', color: '#244CA5', piso: 'baldosa', x: 34, y: 80, w: 32, h: 18 },
  { id: 'juegos', nombre: 'Sala de juegos', color: '#2A8A68', piso: 'baldosa', x: 70, y: 78, w: 28, h: 20 },
]

// Muros: tramos de (x1, y1) a (x2, y2). Los del fondo son sólidos; los del frente, de vidrio.
export const MUROS = [
  { tipo: 'solido', x1: 0, y1: 0, x2: 100, y2: 0 },
  { tipo: 'solido', x1: 0, y1: 0, x2: 0, y2: 100 },
  { tipo: 'solido', x1: 31, y1: 0, x2: 31, y2: 26 },
  { tipo: 'solido', x1: 0, y1: 28, x2: 10, y2: 28 },
  { tipo: 'solido', x1: 20, y1: 28, x2: 31, y2: 28 },
  { tipo: 'vidrio', x1: 61, y1: 0, x2: 61, y2: 12 },
  { tipo: 'vidrio', x1: 61, y1: 20, x2: 61, y2: 28 },
  { tipo: 'vidrio', x1: 61, y1: 28, x2: 100, y2: 28 },
  { tipo: 'vidrio', x1: 100, y1: 0, x2: 100, y2: 100 },
  { tipo: 'vidrio', x1: 0, y1: 100, x2: 44, y2: 100 },
  { tipo: 'vidrio', x1: 56, y1: 100, x2: 100, y2: 100 },
]

export const DESTINOS = {
  cafeteria: [{ x: 8, y: 10 }, { x: 16, y: 10 }, { x: 24, y: 14 }, { x: 12, y: 20 }],
  recreativa: [{ x: 40, y: 40 }, { x: 58, y: 42 }, { x: 40, y: 58 }, { x: 56, y: 58 }],
  lectura: [{ x: 46, y: 60 }, { x: 52, y: 60 }],
  futbolito: [{ x: 80, y: 86 }, { x: 88, y: 86 }],
  ventana: [{ x: 94, y: 90 }, { x: 94, y: 82 }, { x: 76, y: 94 }],
  recepcion: [{ x: 44, y: 88 }, { x: 56, y: 88 }],
}

const descansos = ['cafeteria', 'recreativa', 'lectura', 'ventana']

export const ESPECIALISTAS = [
  {
    id: 'nara', nombre: 'NarIA', depto: 'desarrollo', lider: true, especialidad: 'Frontend',
    color: '#244CA5', x: 8, y: 38, favoritas: ['cafeteria', 'lectura', 'recreativa'],
    enfoque: 'Revisar la navegación y los componentes del tablero.',
    revisa: ['Componentes', 'Navegación', 'Diseño responsive', 'Accesibilidad'],
    cuando: 'Cuando una pantalla no se ve bien o falla la navegación.',
    modulos: ['Actividades', 'Dashboard'], noHace: 'No modifica archivos ni ejecuta acciones.',
  },
  {
    id: 'bruno', nombre: 'MatIAs', depto: 'desarrollo', lider: false, especialidad: 'Backend',
    color: '#1C3E7A', x: 17, y: 38, favoritas: ['cafeteria', 'recreativa', 'ventana'],
    enfoque: 'Revisar las APIs y las reglas de permisos.',
    revisa: ['APIs', 'Modelos', 'Permisos', 'Base de datos'],
    cuando: 'Cuando un dato no llega, falla una regla o hay un error del servidor.',
    modulos: ['Actividades', 'Proyectos'], noHace: 'No toca la base de datos por su cuenta.',
  },
  {
    id: 'nexo', nombre: 'ElIAn', depto: 'desarrollo', lider: false, especialidad: 'Integración / despliegue',
    color: '#2A8A68', x: 26, y: 38, favoritas: ['cafeteria', 'ventana', 'recreativa'],
    enfoque: 'Comprobar servicios y variables del despliegue.',
    revisa: ['Configuración', 'Servicios', 'Variables de entorno', 'Verificación final'],
    cuando: 'Cuando hay que desplegar o revisar por qué un servicio no arranca.',
    modulos: ['Consola', 'Agente'], noHace: 'No despliega ni cambia servidores sin autorización.',
  },
  {
    id: 'tessa', nombre: 'LucIA', depto: 'calidad', lider: true, especialidad: 'QA / Testing',
    color: '#B97612', x: 74, y: 38, favoritas: ['lectura', 'cafeteria', 'recreativa'],
    enfoque: 'Preparar casos de prueba para los flujos nuevos.',
    revisa: ['Casos de prueba', 'Regresiones', 'Criterios de aceptación'],
    cuando: 'Antes de cerrar una función o cuando algo dejó de funcionar.',
    modulos: ['Actividades', 'Incidentes'], noHace: 'No modifica el código para hacer pasar una prueba.',
  },
  {
    id: 'vera', nombre: 'SofIA', depto: 'calidad', lider: false, especialidad: 'Seguridad / accesibilidad',
    color: '#8A5A00', x: 88, y: 38, favoritas: ['ventana', 'lectura', 'cafeteria'],
    enfoque: 'Revisar permisos, contraste y navegación con teclado.',
    revisa: ['Permisos', 'Datos sensibles', 'Contraste', 'Teclado y lectores'],
    cuando: 'Cuando una pantalla necesita ser accesible o hay datos delicados.',
    modulos: ['Usuarios', 'Consola'], noHace: 'No expone ni copia datos sensibles.',
  },
  {
    id: 'uma', nombre: 'AmelIA', depto: 'producto', lider: true, especialidad: 'UX / diseño',
    color: '#5A2D7C', x: 74, y: 62, favoritas: ['lectura', 'cafeteria', 'ventana'],
    enfoque: 'Ordenar el flujo de la nueva pantalla.',
    revisa: ['Flujos', 'Jerarquía visual', 'Consistencia', 'Experiencia de uso'],
    cuando: 'Cuando una pantalla se siente confusa o hay que decidir un flujo.',
    modulos: ['Actividades', 'Agente'], noHace: 'No cambia estilos sin revisar el estándar.',
  },
  {
    id: 'dora', nombre: 'GlorIA', depto: 'producto', lider: false, especialidad: 'Documentación',
    color: '#7A4E9E', x: 88, y: 62, favoritas: ['lectura', 'cafeteria', 'ventana'],
    enfoque: 'Actualizar la guía y el changelog.',
    revisa: ['Minutas', 'Reportes', 'Guías', 'Changelog'],
    cuando: 'Cuando hay que dejar por escrito lo que cambió o cómo se usa.',
    modulos: ['Documentos', 'Reportes'], noHace: 'No inventa datos ni acuerdos.',
  },
  {
    id: 'lia', nombre: 'LIAna', depto: 'gestion', lider: true, especialidad: 'Coordinación / PM',
    color: '#2A8A68', x: 38, y: 12, favoritas: ['cafeteria', 'recreativa', 'ventana'],
    enfoque: 'Revisar prioridades y dependencias de la semana.',
    revisa: ['Prioridades', 'Dependencias', 'Bloqueos', 'Seguimiento'],
    cuando: 'Cuando hay que decidir qué sigue o destrabar al equipo.',
    modulos: ['Dashboard', 'Actividades'], noHace: 'No cambia prioridades sin acordarlo.',
  },
  {
    id: 'gito', nombre: 'IAn', depto: 'gestion', lider: false, especialidad: 'Git / versionamiento',
    color: '#4A5A7A', x: 46, y: 12, favoritas: ['cafeteria', 'recreativa', 'lectura'],
    enfoque: 'Revisar ramas, commits y etiquetas.',
    revisa: ['Ramas', 'Commits', 'Tags', 'Revisión de cambios'],
    cuando: 'Antes de integrar, etiquetar o publicar una versión.',
    modulos: ['Consola', 'Documentos'], noHace: 'No hace push ni tags sin autorización.',
  },
  {
    id: 'ada', nombre: 'AdrIAna', depto: 'gestion', lider: false, especialidad: 'Datos / analítica',
    color: '#6A4A9A', x: 54, y: 12, favoritas: ['lectura', 'cafeteria', 'ventana'],
    enfoque: 'Revisar indicadores y consultas del proyecto.',
    revisa: ['Indicadores', 'Consultas', 'Reportes', 'Conocimiento'],
    cuando: 'Cuando se necesitan cifras o entender una tendencia.',
    modulos: ['Dashboard', 'Consola'], noHace: 'No inventa cifras ni conclusiones.',
  },
]

export const NPC = [
  {
    id: 'pip', nombre: 'Pip', tipo: 'npc', rol: 'Mensajero', color: '#4A6FA5',
    x: 42, y: 86, favoritas: ['recepcion', 'cafeteria', 'recreativa'],
    frase: 'Si necesitas llevar un recado, aquí ando.',
  },
  {
    id: 'mora', nombre: 'Mora', tipo: 'npc', rol: 'Practicante', color: '#B97612',
    x: 58, y: 86, favoritas: ['cafeteria', 'lectura', 'recreativa'],
    frase: 'Estoy aprendiendo cómo se organiza el equipo.',
  },
  {
    id: 'tico', nombre: 'Tico', tipo: 'npc', rol: 'Visita', color: '#5A7A9A',
    x: 82, y: 88, favoritas: ['recreativa', 'futbolito', 'ventana'],
    frase: 'Vine a ver cómo trabajan; no me pierdan de vista.',
  },
  {
    id: 'nube', nombre: 'Nube', tipo: 'npc', rol: 'Apoyo de la oficina', color: '#2A8A68',
    x: 20, y: 12, favoritas: ['cafeteria', 'recreativa', 'ventana'],
    frase: 'Si falta café o hay que mover algo, yo me encargo.',
  },
]

export const MASCOTAS = [
  {
    id: 'luna', nombre: 'Luna', tipo: 'mascota', especie: 'gata', color: '#5A4A6A',
    x: 44, y: 50, favoritas: ['recreativa', 'lectura', 'ventana', 'recepcion'],
    frase: 'Miau. Si me ves dormida, no me despiertes.',
  },
  {
    id: 'toby', nombre: 'Toby', tipo: 'mascota', especie: 'perro', color: '#B97612',
    x: 84, y: 84, favoritas: ['recreativa', 'recepcion', 'futbolito', 'cafeteria'],
    frase: 'Guau. ¿Vamos por el futbolito?',
  },
]

const COLORES_PERSONALES = ['#244CA5', '#5A2D7C', '#2A8A68', '#B97612', '#4A5A7A', '#8A5A00', '#6A4A9A', '#1C3E7A']

// Un agente personal por usuario registrado, en filas dentro de su sala.
export function crearAgentesPersonales(usuarios = []) {
  const filas = Math.max(1, Math.ceil(usuarios.length / 4))
  const paso = Math.min(6, 28 / filas)
  return usuarios.map((usuario, indice) => ({
    id: `persona-${usuario.id}`,
    nombre: `Agente de ${usuario.nombre}`,
    etiqueta: usuario.nombre,
    tipo: 'personal',
    persona: usuario.nombre_completo,
    foto: usuario.foto,
    color: COLORES_PERSONALES[indice % COLORES_PERSONALES.length],
    x: 6 + (indice % 4) * 6.5,
    y: 68 + Math.floor(indice / 4) * paso,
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
