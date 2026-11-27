// Datos fijos de la oficina virtual: zonas, muros, escritorios y mascotas.
// Los agentes salen de los integrantes del proyecto elegido; nada de esto ejecuta IA ni consume tokens.

// Coordenadas en un plano lógico de 0 a 100 (x hacia la derecha, y hacia el frente).
// La escena 3D las convierte a metros (ver plano.js).
export const ZONAS = [
  { id: 'cafeteria', nombre: 'Cafetería', color: '#B97612', piso: 'baldosa', x: 2, y: 2, w: 28, h: 24 },
  { id: 'lectura', nombre: 'Biblioteca', color: '#5A2D7C', piso: 'madera', x: 32, y: 2, w: 28, h: 24 },
  { id: 'juntas', nombre: 'Sala de juntas', color: '#244CA5', piso: 'madera', x: 62, y: 2, w: 36, h: 24 },
  { id: 'trabajo', nombre: 'Área de trabajo', color: '#244CA5', piso: 'madera', x: 2, y: 30, w: 28, h: 68 },
  { id: 'estudio', nombre: 'Área de trabajo', color: '#244CA5', piso: 'alfombra', x: 68, y: 30, w: 30, h: 44 },
  { id: 'patio', nombre: 'Patio', color: '#2A8A68', piso: 'pasto', x: 36, y: 34, w: 26, h: 28 },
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

// Hacia dónde mira un personaje (giro sobre el eje vertical): «frente» es hacia la cámara (+y del plano).
export const MIRA = { frente: 0, der: Math.PI / 2, atras: Math.PI, izq: -Math.PI / 2 }
const hacia = (desde, a) => Math.atan2(a[0] - desde[0], a[1] - desde[1])

// Altura del asiento (en metros de la escena) de cada mueble.
export const ALTO_SILLA = 0.55
const ALTO_BANCO = 1.0
const ALTO_SOFA = 0.5
const ALTO_BANCA = 0.55 // sobre el pasto del patio, que ya sube al personaje (ver ALTO_PATIO)
export const ALTO_JUNTAS = 0.5
export const ALTO_PATIO = 0.25
const FUENTE = [51, 49]

// Lugares a los que van los agentes cuando no tienen nada que hacer, junto a los muebles de cada área. Cada uno
// dice la postura (pose), hacia dónde mira y, si es un asiento, su altura.
export const DESTINOS = {
  cafeteria: [
    ...[9, 13.5, 18, 22.5].map((x) => ({ x, y: 15, pose: 'cafe', mira: MIRA.atras, asiento: ALTO_BANCO })),
    { x: 9, y: 24.5, pose: 'cafe', mira: MIRA.atras }, { x: 22, y: 24.5, pose: 'cafe', mira: MIRA.atras },
  ],
  lectura: [
    { x: 40, y: 20, pose: 'lee', mira: MIRA.atras, asiento: ALTO_SOFA },
    { x: 44, y: 20, pose: 'lee', mira: MIRA.atras, asiento: ALTO_SOFA },
    { x: 52, y: 13, pose: 'lee', mira: MIRA.izq, asiento: ALTO_SOFA },
    { x: 52, y: 18, pose: 'lee', mira: MIRA.izq, asiento: ALTO_SOFA },
    { x: 38, y: 5.5, pose: 'lee', mira: MIRA.atras },
  ],
  recreativa: [
    { x: 41, y: 60.5, pose: 'sentado', mira: MIRA.atras, asiento: ALTO_BANCA },
    { x: 53, y: 60.5, pose: 'sentado', mira: MIRA.atras, asiento: ALTO_BANCA },
    { x: 60.5, y: 43, pose: 'sentado', mira: MIRA.izq, asiento: ALTO_BANCA },
    { x: 46, y: 45.5, pose: 'pie', mira: hacia([46, 45.5], FUENTE) },
    { x: 55.5, y: 52.5, pose: 'pie', mira: hacia([55.5, 52.5], FUENTE) },
  ],
  futbolito: [
    { x: 85, y: 82.5, pose: 'juega', mira: MIRA.frente },
    { x: 85, y: 89.5, pose: 'juega', mira: MIRA.atras },
  ],
  ventana: [
    { x: 76, y: 91, pose: 'sentado', mira: MIRA.der, asiento: ALTO_SOFA },
    { x: 76, y: 95, pose: 'sentado', mira: MIRA.der, asiento: ALTO_SOFA },
    { x: 95, y: 88, pose: 'pie', mira: MIRA.der },
    { x: 88, y: 97, pose: 'pie', mira: MIRA.frente },
  ],
  recepcion: [
    { x: 41, y: 91, pose: 'platica', mira: MIRA.der },
    { x: 45, y: 91, pose: 'platica', mira: MIRA.izq },
    { x: 58, y: 92, pose: 'platica', mira: MIRA.izq },
  ],
}

// Asientos alrededor de la mesa de juntas (6 por lado), para las reuniones; «giro» orienta la silla en cuartos de
// vuelta y «mira» al agente sentado hacia la mesa.
export const SILLAS_JUNTAS = [
  ...[69, 73.5, 78, 82.5, 87, 91.5].map((x) => ({ x, y: 9, giro: 0, mira: MIRA.frente })),
  ...[69, 73.5, 78, 82.5, 87, 91.5].map((x) => ({ x, y: 19.5, giro: 2, mira: MIRA.atras })),
]

// Muebles grandes que los agentes rodean al caminar: rectángulos (x1, y1, x2, y2) del plano. Los escritorios se
// agregan según el equipo (ver ruta.js). Los asientos no cuentan: los agentes llegan hasta ellos.
export const OBSTACULOS = [
  [2, 1, 8, 6], [9, 1, 27, 6], // refrigerador y gabinetes de la cafetería
  [7, 11, 24.5, 13], [6.5, 18.5, 11.5, 23.5], [19.5, 18.5, 24.5, 23.5], // barra y mesas
  [32, 0.5, 60, 3.5], [39, 13.2, 45, 16.8], // libreros y mesa de centro
  [65.7, 10.4, 94.3, 18], [77, 0.5, 83, 3], // mesa de juntas y TV
  [47, 45, 55, 53], [42, 40, 44, 42], [56, 57, 58, 59], // fuente y troncos
  [42.8, 83.6, 57.2, 88.4], [44.7, 80.5, 55.3, 81.5], // recepción y letrero
  [81.8, 84.2, 88.2, 87.8], [89, 94, 95, 96], [77.5, 91.5, 82.5, 94.5], // futbolito, TV y mesa de centro
]

// Globo que muestra el agente según lo que pidió al asistente.
export const GLOBOS = {
  asignar_actividad: 'Asignando nueva actividad…',
  agendar_reunion: 'Agendando reunión…',
  consultar: 'Consultando información…',
  crear_actividad: 'Creando actividad…',
  estado_actividad: 'Actualizando una actividad…',
  enviar_aviso: 'Enviando aviso…',
  crear_reporte: 'Generando reporte…',
  crear_minuta: 'Redactando minuta…',
  registrar_incidente: 'Registrando incidente…',
  estado_incidente: 'Actualizando incidente…',
}

// Escritorios: la posición es la de la silla, donde se sienta el agente; el escritorio queda detrás (ver Muebles).
// Primero el área de la izquierda (3 x 6) y después la de la derecha (3 x 4).
const ESCRITORIOS = [
  ...Array.from({ length: 18 }, (_, i) => ({ x: 7 + (i % 3) * 9, y: 39 + Math.floor(i / 3) * 10.5 })),
  ...Array.from({ length: 12 }, (_, i) => ({ x: 74 + (i % 3) * 9, y: 39 + Math.floor(i / 3) * 10 })),
]

export const MASCOTAS = [
  {
    id: 'luna', nombre: 'Luna', tipo: 'mascota', especie: 'gata', color: '#5A4A6A',
    x: 46, y: 54, favoritas: ['recreativa', 'lectura', 'ventana', 'recepcion'],
    frase: 'Miau. Si me ves dormida, no me despiertes.',
  },
  {
    id: 'toby', nombre: 'Toby', tipo: 'mascota', especie: 'perro', color: '#B97612',
    x: 84, y: 84, favoritas: ['recreativa', 'recepcion', 'futbolito', 'cafeteria'],
    frase: 'Guau. ¿Vamos por el futbolito?',
  },
]

export const COLORES = ['#244CA5', '#5A2D7C', '#2A8A68', '#B97612', '#4A5A7A', '#8A5A00', '#6A4A9A', '#1C3E7A']
export const PIELES = ['#F1C9A5', '#E0AC80', '#C68A5E', '#8D5A3B']
export const CABELLOS = ['#2B2230', '#4A3020', '#6B4226', '#A0703C', '#1E1E24']
export const PEINADOS = ['corto', 'largo', 'chongo', 'rapado', 'cola']
export const PANTALONES = ['#2B3040', '#3B4A6B', '#5A5F6E', '#6B5A45']

// Apariencia estable por persona: siempre la misma para el mismo usuario.
export function aparienciaDe(id, color) {
  const n = Number(id) || 0
  return {
    camisa: color,
    piel: PIELES[(n * 7) % PIELES.length],
    cabello: CABELLOS[(n * 3) % CABELLOS.length],
    peinado: PEINADOS[(n * 5) % PEINADOS.length],
    pantalon: PANTALONES[(n * 11) % PANTALONES.length],
    lentes: n % 3 === 0,
  }
}
const FAVORITAS = ['cafeteria', 'recreativa', 'lectura', 'ventana', 'futbolito']

// Un agente por integrante, cada uno con su escritorio. Hay 30 lugares; en equipos más grandes se vuelven a usar
// en orden.
export function crearAgentes(integrantes = []) {
  // Escritorio fijo por persona: se asigna por id (orden estable), no por el orden en que llega la lista
  const ordenados = [...integrantes].sort((a, b) => a.id - b.id)
  return ordenados.map((persona, indice) => {
    const escritorio = ESCRITORIOS[indice % ESCRITORIOS.length]
    const color = persona.apariencia?.camisa ?? COLORES[persona.id % COLORES.length]
    return {
      id: `persona-${persona.id}`,
      usuario: persona.id,
      nombre: `Agente de ${persona.nombre}`,
      etiqueta: persona.nombre,
      tipo: 'persona',
      persona: persona.nombre_completo,
      lider: persona.rol === 'lider',
      color,
      apariencia: persona.apariencia ?? aparienciaDe(persona.id, color),
      x: escritorio.x,
      y: escritorio.y,
      favoritas: FAVORITAS.filter((_, i) => (persona.id + i) % 4 !== 0),
    }
  })
}

export function crearActores(integrantes = []) {
  return [...crearAgentes(integrantes), ...MASCOTAS]
}
