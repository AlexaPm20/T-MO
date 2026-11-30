// Datos fijos de la oficina virtual: zonas, muros, escritorios y mascotas.
// Los agentes salen de los integrantes del proyecto elegido; nada de esto ejecuta IA ni consume tokens.

import { ESCALA as ESCALA_PLANO } from './plano.js'

// Coordenadas en un plano lógico de 0 a 100 (x hacia la derecha, y hacia el frente).
// La escena 3D las convierte a metros (ver plano.js).
export const ZONAS = [
  { id: 'cafeteria', nombre: 'Cafetería', color: '#B97612', piso: 'baldosa', x: 2, y: 2, w: 26, h: 28 },
  { id: 'lectura', nombre: 'Biblioteca', color: '#5A2D7C', piso: 'madera', x: 32, y: 2, w: 26, h: 24 },
  { id: 'juntas', nombre: 'Sala de juntas', color: '#244CA5', piso: 'madera', x: 62, y: 2, w: 36, h: 24 },
  { id: 'trabajo', nombre: 'Área de trabajo', color: '#244CA5', piso: 'madera', x: 2, y: 34, w: 26, h: 64 },
  { id: 'dormitorio', nombre: 'Dormitorio', color: '#5A4A6A', piso: 'alfombra', x: 68, y: 34, w: 30, h: 40 },
  // El patio queda entre pasillos de 4 unidades por lado.
  { id: 'patio', nombre: 'Patio', color: '#2A8A68', piso: 'pasto', x: 32, y: 31, w: 32, h: 45 },
  { id: 'recepcion', nombre: 'Recepción', color: '#244CA5', piso: 'baldosa', x: 32, y: 80, w: 32, h: 18 },
  { id: 'juegos', nombre: 'Sala de juegos', color: '#2A8A68', piso: 'baldosa', x: 68, y: 80, w: 30, h: 18 },
]

// Muros: solo el perímetro y la entrada principal. Las divisiones interiores se abren para dejar pasillos de 4
// unidades entre zonas; el piso y los muebles siguen marcando cada área.
export const MUROS = [
  { tipo: 'solido', x1: 0, y1: 0, x2: 100, y2: 0 },
  { tipo: 'solido', x1: 0, y1: 0, x2: 0, y2: 100 },
  { tipo: 'vidrio', x1: 100, y1: 0, x2: 100, y2: 100 },
  { tipo: 'vidrio', x1: 0, y1: 100, x2: 44, y2: 100 },
  { tipo: 'vidrio', x1: 56, y1: 100, x2: 100, y2: 100 },
]

// Límites del patio para las rutas: fuera de él se rodea por el pasillo.
export const PATIO_LIMITES = [32, 31, 64, 76]
// El margen chico deja libres los pasillos de 4 unidades al rodear el patio.
export const OBSTACULO_PATIO = [[32, 31, 64, 76, 0.3]]

// Dentro del patio (para rodearlo con el pasillo en vez de cruzarlo).
export const enPatio = ({ x, y }) => x > PATIO_LIMITES[0] && x < PATIO_LIMITES[2]
  && y > PATIO_LIMITES[1] && y < PATIO_LIMITES[3]

// Hacia dónde mira un personaje (giro sobre el eje vertical): «frente» es hacia la cámara (+y del plano).
export const MIRA = { frente: 0, der: Math.PI / 2, atras: Math.PI, izq: -Math.PI / 2 }
const hacia = (desde, a) => Math.atan2(a[0] - desde[0], a[1] - desde[1])

// Altura del asiento (en metros de la escena) de cada mueble.
export const ALTO_SILLA = 0.55
const ALTO_BANCO = 1.0
export const ALTO_SOFA = 0.5
export const ALTO_BANCA = 0.55 // sobre el pasto del patio, que ya sube al personaje (ver ALTO_PATIO)
export const ALTO_JUNTAS = 0.5
export const ALTO_CAMA = 0.5
export const ALTO_PATIO = 0.25
export const FUENTE = [50, 43]

// Mesa redonda de la cafetería y sus cuatro sillas alrededor, mirando al centro.
export const MESAS_CAFE = [[11.67, 16.33]]
export const SILLAS_CAFE = [
  { x: 6.87, y: 16.33, giro: 1, mira: MIRA.der },
  { x: 16.47, y: 16.33, giro: 3, mira: MIRA.izq },
  { x: 11.67, y: 11.53, giro: 0, mira: MIRA.frente },
  { x: 11.67, y: 21.13, giro: 2, mira: MIRA.atras },
]
// Tres sillones de la cafetería, pegados al lateral derecho y mirando hacia las mesas.
export const SILLONES_CAFE = [
  { x: 26.5, y: 14.07, giro: 3, mira: MIRA.izq },
  { x: 26.5, y: 17.47, giro: 3, mira: MIRA.izq },
  { x: 26.5, y: 20.87, giro: 3, mira: MIRA.izq },
]
// Bancos altos del lado de la barra opuesto a la cámara; quien se sienta ahí mira hacia la barra.
export const BARRA_Y = 8.25
export const MODULOS_BARRA = [21.4, 24, 26.6]
export const BANCOS_BARRA = MODULOS_BARRA.map((x) => ({ x, y: 5.5 }))
// Lugares frente al refrigerador y la cafetera; «uso» le dice a la escena que abra la puerta o que salga vapor.
export const REFRI = { x: 4, y: 7.5, pose: 'refri', mira: MIRA.atras, uso: 'refri', luego: 'cafeteria' }
// Solo dos gabinetes, juntos y pegados al refrigerador; la cafetera va encima del primero.
export const GABINETES_CAFE = [10.5, 14.2]
export const CAFETERA_LUGAR = [GABINETES_CAFE[0], 3.5]
export const CAFETERA = { x: GABINETES_CAFE[0], y: 5.5, pose: 'sirve', mira: MIRA.atras, uso: 'cafetera', luego: 'cafeteria' }
// Sofás del patio normal y del día libre: cuatro posiciones, sin bancas.
export const BANCAS_PATIO = [
  { x: 50, y: 34.75, giro: 0, mira: MIRA.frente },
  { x: 39.5, y: 42.5, giro: 1, mira: MIRA.der },
  { x: 60.5, y: 42.5, giro: 3, mira: MIRA.izq },
  { x: 50, y: 71.75, giro: 2, mira: MIRA.atras },
]

// Cada sofá es de dos plazas. Los asientos se separan a lo largo del sofá y cada uno
// tiene su propia clave: dos monitos pueden compartir sofá, pero nunca el mismo asiento.
const SEPARACION_ASIENTO_SOFA = 2.0
export const SOFA_ASIENTOS = BANCAS_PATIO.flatMap((b, i) => {
  const horizontal = Math.abs(Math.sin(b.mira)) < 0.5
  return [-1, 1].map((lado, j) => ({
    x: b.x + (horizontal ? lado * SEPARACION_ASIENTO_SOFA : 0),
    y: b.y + (horizontal ? 0 : lado * SEPARACION_ASIENTO_SOFA),
    pose: 'sentado', mira: b.mira, asiento: ALTO_BANCA, sillon: true,
    clave: `fiesta:sillon:${i + 1}:${j + 1}`, etiqueta: `S${i + 1}-${j + 1}`,
    actividad: 'sentado', sofá: i + 1,
  }))
})
// Libreros de la biblioteca (centro de su base); se camina hasta su frente para buscar un libro.
export const LIBREROS = [
  ...[35, 41, 47, 53].map((x) => ({ x, y: 1.5, modelo: 'bookcaseClosedWide' })),
  { x: 56, y: 1.5, modelo: 'bookcaseOpen' },
]
const ANTE_LIBRERO = LIBREROS.map(({ x }) => ({ x, y: 6.5, pose: 'lee', mira: MIRA.atras }))
// Sillones de la biblioteca en L, de cara a la cámara: el sillón largo de espaldas a los libreros y dos individuales
// de espaldas al muro izquierdo. «giro» orienta el mueble (en cuartos de vuelta) y los asientos miran hacia afuera.
export const SOFA_LECTURA = { x: 43, y: 10.5, giro: 0 }
export const SILLONES_LECTURA = [{ x: 35.5, y: 15, giro: 1 }, { x: 35.5, y: 19.5, giro: 1 }]
export const MESA_LECTURA = [43, 17]

// Máquinas de refrescos y de papitas de la biblioteca (centro de su base; miran hacia la cámara). Se compra de pie
// frente a ellas y después se camina un rato con la lata o la bolsa en la mano (ver «lleva» en motor.js).
export const MAQUINAS = [
  { id: 'soda', x: 51.5, y: 22.5, giro: 0, lleva: 'lata', estado: 'Comprando un refresco' },
  { id: 'papitas', x: 56, y: 22.5, giro: 0, lleva: 'papitas', estado: 'Comprando papitas' },
]
export const LUGARES_MAQUINA = Object.fromEntries(MAQUINAS.map((m) => [m.id, {
  x: m.x, y: m.y + 3, pose: 'refri', mira: MIRA.atras, uso: m.id, luego: 'antojo', estado: m.estado, lleva: m.lleva,
}]))

// Sala de juegos: cuatro mesas en dos columnas, con los jugadores en lados opuestos.
export const FUTBOLITO = { x: 75.5, y: 84.5 }
export const PINGPONG = { x: 89.5, y: 84.5, largo: 8, ancho: 4.5 }
export const HOCKEY = { x: 75.5, y: 93, largo: 5.8, ancho: 2.75 }
export const BILLAR = { x: 89.5, y: 93, largo: 6.1, ancho: 3.3 }
export const JUEGOS = {
  futbolito: {
    pose: 'futbolito', estado: 'Jugando futbolito',
    lados: [{ x: FUTBOLITO.x, y: 80.3, mira: MIRA.frente },
      { x: FUTBOLITO.x, y: 88.7, mira: MIRA.atras }],
  },
  pingpong: {
    pose: 'pingpong', estado: 'Jugando ping-pong',
    lados: [{ x: 83.2, y: PINGPONG.y, mira: MIRA.der },
      { x: 95.8, y: PINGPONG.y, mira: MIRA.izq }],
  },
  hockey: {
    pose: 'juega', estado: 'Jugando air hockey',
    lados: [{ x: 70.3, y: HOCKEY.y, mira: MIRA.der },
      { x: 80.7, y: HOCKEY.y, mira: MIRA.izq }],
  },
  billar: {
    pose: 'juega', estado: 'Jugando billar',
    lados: [{ x: 84.15, y: BILLAR.y, mira: MIRA.der },
      { x: 94.85, y: BILLAR.y, mira: MIRA.izq }],
  },
}

// Recepción: la recepcionista (no es integrante) se sienta en su escritorio, de cara a la cámara; el teléfono queda a mano.
export const RECEPCIONISTA = { x: 48.6, y: 89.2, mira: MIRA.frente }
export const TELEFONO_RECEPCION = [53.4, 91.8]

const asientoBanca = (b, i = 0) => ({ x: b.x, y: b.y, pose: 'sentado', mira: b.mira, asiento: ALTO_BANCA, siesta: true,
  sillon: true, clave: `banca:${i}` })
// Grupitos para platicar: cada quien mira al centro del grupo.
const grupo = (cx, cy, puntos, extra = {}) => puntos.map(([x, y]) => ({ x, y, pose: 'platica', mira: hacia([x, y], [cx, cy]), ...extra }))

// Capacidad reservada por proyecto. Solo se dibujan los slots ocupados.
export const CAPACIDAD_SLOTS = 18
// Medidas en metros del módulo de una cama individual. La usa Muebles.jsx para dibujar todas las partes.
export const CAMA_MEDIDAS = { largo: 2.4, ancho: 1.0, desplazamientoX: 0 }

// Orientación validada en el navegador: cabecera al fondo, monito con la cabeza en la almohada y pies al pasillo.
const GIRO_CAMA_FINAL = Math.PI / 2

// Bloque compacto y centrado: 2 columnas para 4 o menos; 3 columnas para equipos mayores. Se llena por filas,
// nunca por esquinas.
function layoutCompacto(total, inicioX, inicioY, pasoX, pasoY) {
  const n = Math.max(1, Math.floor(Number(total) || 1))
  const columnas = n <= 4 ? Math.min(2, n) : 3
  const filas = Math.ceil(n / columnas)
  return (indice) => {
    const fila = Math.floor(indice / columnas)
    const columna = indice % columnas
    // Se llena desde la pared superior derecha hacia la izquierda y hacia abajo.
    return { x: inicioX - columna * pasoX, y: inicioY + fila * pasoY }
  }
}

export function escritorioEnPosicion(indice, total) {
  return layoutCompacto(total, 25.5, 38.5, 8.5, 9)(Math.max(0, Math.floor(Number(indice) || 0)))
}

export function camaEnPosicion(indice, total) {
  const n = Math.max(1, Math.floor(Number(total) || 1))
  const filas = Math.ceil(n / (n <= 4 ? 2 : 3))
  const pasoY = filas <= 2 ? 11 : filas <= 3 ? 9 : 6.8
  const posicion = layoutCompacto(total, 95, 39, 10, pasoY)(Math.max(0, Math.floor(Number(indice) || 0)))
  const alturaCama = CAMA_MEDIDAS.largo / ESCALA_PLANO
  posicion.actorX = posicion.x
  posicion.actorY = posicion.y + alturaCama / 2 - 0.05
  return {
    ...posicion,
    giro: GIRO_CAMA_FINAL,
    mira: MIRA.frente,
    clave: `dormitorio:${indice}`,
    pose: 'acostado',
    asiento: ALTO_CAMA,
  }
}

// Los slots ocupados se reacomodan compactos por orden de slot. No se dibuja ningún slot vacío.
export function camasParaSlots(slots = []) {
  const ordenados = [...new Set(slots.filter(Number.isInteger))].sort((a, b) => a - b)
  return ordenados.map((slot, indice) => ({ ...camaEnPosicion(indice, ordenados.length), slot }))
}

export function camasPara(cantidad) {
  const total = Math.min(CAPACIDAD_SLOTS, Math.max(0, Math.floor(Number(cantidad) || 0)))
  return Array.from({ length: total }, (_, indice) => camaEnPosicion(indice, total))
}

// Compatibilidad con consumidores que piden el slot concreto; en la escena se usa camasParaSlots.
export function camaParaSlot(slot) {
  return camaEnPosicion(Number(slot) || 0, CAPACIDAD_SLOTS)
}

// Lugares a los que van los agentes cuando no tienen nada que hacer, junto a los muebles de cada área. Cada uno
// dice la postura (pose), hacia dónde mira y, si es un asiento, su altura. «siesta» marca dónde se pueden quedar
// dormidos si descansan un buen rato y «sillon», a dónde se sienta mi monito si hago clic en ese mueble.
export const DESTINOS = {
  cafeteria: [
    ...BANCOS_BARRA.map(({ x, y }) => ({ x, y, pose: 'cafe', mira: MIRA.frente, asiento: ALTO_BANCO })),
    ...SILLAS_CAFE.map((s, i) => ({ x: s.x, y: s.y, pose: i % 3 === 1 ? 'come' : 'cafe', mira: s.mira, asiento: ALTO_JUNTAS })),
    ...SILLONES_CAFE.map((s) => ({ ...s, pose: 'sentado', asiento: ALTO_SOFA, siesta: true, sillon: true })),
    REFRI,
    CAFETERA,
  ],
  lectura: [
    ...[-2, 2].map((dx) => ({ x: SOFA_LECTURA.x + dx, y: SOFA_LECTURA.y, pose: 'lee', mira: MIRA.frente,
      asiento: ALTO_SOFA, siesta: true, sillon: true })),
    ...SILLONES_LECTURA.map(({ x, y }) => ({ x, y, pose: 'lee', mira: MIRA.der, asiento: ALTO_SOFA, siesta: true,
      sillon: true })),
    ...ANTE_LIBRERO.filter((_, i) => i % 2 === 0),
  ],
  // Donde se quedan de pie un rato con lo que compraron en las máquinas (la postura depende de lo que llevan)
  antojo: grupo(54.2, 15, [[52, 13.5], [56.4, 13.5], [54.2, 17.3]], { pose: 'snack' }),
  recreativa: [
    ...BANCAS_PATIO.map(asientoBanca),
    { x: 50, y: 48.5, pose: 'pie', mira: MIRA.atras },
    { x: 44.5, y: 44.5, pose: 'pie', mira: hacia([44.5, 44.5], FUENTE) },
    ...grupo(60, 66, [[58, 64.5], [62, 64.5], [60, 68]]),
  ],
  // Sala de juegos: quien llega aquí busca con quién jugar (ver motor.js); si no hay mesa libre o rival, mira el
  // partido de pie. Las mascotas solo se acercan a estos lugares.
  juegos: [
    { x: 70, y: 97, pose: 'pie', mira: MIRA.atras },
    { x: 95.5, y: 97, pose: 'pie', mira: MIRA.atras },
    { x: 70, y: 80.5, pose: 'pie', mira: MIRA.frente },
  ],
  ventana: [
    { x: 76, y: 91, pose: 'sentado', mira: MIRA.der, asiento: ALTO_SOFA, siesta: true, sillon: true },
    { x: 76, y: 95, pose: 'sentado', mira: MIRA.der, asiento: ALTO_SOFA, siesta: true, sillon: true },
    { x: 96.5, y: 96, pose: 'pie', mira: MIRA.der },
    { x: 83.5, y: 97.5, pose: 'pie', mira: MIRA.frente },
  ],
  // Sillones de la recepción
  sillones: [
    { x: 37, y: 88, pose: 'sentado', mira: MIRA.der, asiento: ALTO_SOFA, siesta: true, sillon: true },
    { x: 37, y: 93, pose: 'sentado', mira: MIRA.der, asiento: ALTO_SOFA, siesta: true, sillon: true },
  ],
  recepcion: [
    { x: 41, y: 91, pose: 'platica', mira: MIRA.der },
    { x: 45, y: 91, pose: 'platica', mira: MIRA.izq },
    { x: 58, y: 92, pose: 'platica', mira: MIRA.izq },
  ],
}

// Lugares a los que me lleva un clic en el librero: el frente de cada uno.
export const LUGARES_LIBRERO = ANTE_LIBRERO

// Día libre: pista de baile, bocinas, payaso, tiburón y mesa de bocadillos en el patio.
export const PISTA = { x: 42, y: 50.67, w: 16, h: 15.5 }
export const BOCINAS = [[40, 50.67], [58, 50.67], [40, 64.67], [58, 64.67]]
export const PAYASO = { x: 39.8, y: 57.5, mira: MIRA.der }
export const TIBURON = { x: 60.2, y: 57.5, mira: MIRA.izq }
export const DINOSAURIO = { x: 35, y: 66, mira: MIRA.der }
export const MESA_BOCADILLOS = [56, 63.67]

// 22 puntos exclusivos de la fiesta: 4 sofás + 18 lugares de pie/pista. Cada uno tiene una clave única y
// nadie puede ocupar dos veces el mismo. El motor reserva antes de caminar y libera al salir.
export const PUNTOS_FIESTA = [
  ...SOFA_ASIENTOS,
  ...[
    // Pista: dos filas separadas; la fila baja se aparta de la mesa de bocadillos y de la bocina derecha.
    [45, 54.87, 'baila'], [50, 54.87, 'baila'], [55, 54.87, 'baila'],
    [45, 59.5, 'baila'], [50, 59.5, 'baila'], [55, 59.5, 'baila'],
    // Laterales del patio, fuera de la pista y lejos del payaso, del tiburón y de las bocinas.
    [37, 54.5, 'platica'], [63, 54.5, 'platica'], [37, 60.5, 'platica'], [63, 60.5, 'platica'],
    // Cerca de los sofás y de la fuente, sin quedar dentro del área inflada de la fuente ni de los árboles.
    [43, 40, 'platica'], [57, 40, 'platica'], [43, 69.5, 'platica'], [57, 69.5, 'platica'],
  ].map(([x, y, actividad], i) => ({
    x, y, pose: actividad, mira: hacia([x, y], [50, 61.5]), actividad,
    clave: `fiesta:punto:${i}`,
  })),
]
// Actividades de la fiesta, cada una con sus lugares; cada cierto tiempo cada quien cambia de actividad.
export const FIESTA = {
  baila: [[46.5, 59.5], [50, 59], [53.5, 59.5], [46.5, 64], [50, 63.5], [53.5, 64]]
    .map(([x, y], i) => ({ x, y, pose: 'baila', mira: MIRA.frente + (i % 3 - 1) * 0.45 })),
  sentado: BANCAS_PATIO.map((b, i) => ({ ...asientoBanca(b, i), pose: i % 2 ? 'come' : 'sentado', siesta: false })),
  platica: [
    ...grupo(40, 48.2, [[38.5, 47], [41.5, 47], [40, 50]]),
    ...grupo(60, 48.2, [[58.5, 47], [61.5, 47], [60, 50]]),
  ],
  come: [
    { x: 56.5, y: 69.5, pose: 'come', mira: MIRA.der },
    { x: 63.5, y: 69.5, pose: 'come', mira: MIRA.izq },
    { x: 60, y: 73, pose: 'come', mira: MIRA.atras },
  ],
}
// Qué tanto se elige cada actividad de la fiesta
export const PESOS_FIESTA = [['baila', 0.42], ['platica', 0.26], ['sentado', 0.16], ['come', 0.16]]

// Asientos alrededor de la mesa de juntas (6 por lado), para las reuniones; «giro» orienta la silla en cuartos de
// vuelta y «mira» al agente sentado hacia la mesa.
export const SILLAS_JUNTAS = [
  ...[69, 73.5, 78, 82.5, 87, 91.5].map((x) => ({ x, y: 9, giro: 0, mira: MIRA.frente })),
  ...[69, 73.5, 78, 82.5, 87, 91.5].map((x) => ({ x, y: 19.5, giro: 2, mira: MIRA.atras })),
]

// Lugares de las macetas (los mismos puntos que usa Muebles.jsx)
export const MACETAS = [[64, 3.5], [96, 3.5], [42, 97], [58, 97], [96, 80], [4, 95], [96, 32]]
export const MACETAS_CHICAS = [[34, 23.5]]
// Decoración de la esquina izquierda de la cafetería: macetas en el piso y cuadros en la pared.
export const MACETAS_CAFE = [[3, 26]]
export const CUADROS_CAFE = [[0.45, 10, 1], [0.45, 20, 1]]

// Respaldo de un asiento: bloquea la parte de atrás, pero deja libre el asiento y su frente para llegar a él.
const respaldo = ({ x, y, mira = 0 }, ancho = 1.8, fondo = 1.2) => {
  const dx = Math.sin(mira)
  const dy = Math.cos(mira)
  const cx = x - dx * 0.9
  const cy = y - dy * 0.9
  return [cx - ancho / 2, cy - fondo / 2, cx + ancho / 2, cy + fondo / 2]
}

// Sillas y sillones: respaldos para que nadie pase por detrás. Las sillas de los escritorios, que no están aquí,
// se bloquean completas en ruta.js salvo el asiento propio al iniciar o terminar una ruta.
const RESPALDOS = [
  ...SILLAS_CAFE.map((s) => respaldo(s, 1.7, 1.1)),
  ...SILLONES_CAFE.map((s) => respaldo(s, 2.1, 1.2)),
  ...SILLONES_LECTURA.map((s) => respaldo({ ...s, mira: MIRA.der }, 2.1, 1.2)),
  ...BANCAS_PATIO.map((b) => respaldo(b, 3.4, 1.0)),
  ...[41, 45].map((x) => respaldo({ x, y: SOFA_LECTURA.y, mira: MIRA.frente }, 2.1, 1.2)),
  ...[37].flatMap((x) => [respaldo({ x, y: 88, mira: MIRA.der }, 2.1, 1.2),
    respaldo({ x, y: 93, mira: MIRA.der }, 2.1, 1.2)]),
]

// Plantas del patio: árboles, arbustos y flores (los mismos puntos que dibuja Muebles.jsx).
const PLANTAS = [
  [38.5, 34.5, 2.8], [61.5, 34.5, 2.4], [38.5, 71.5, 2.4], [61.5, 71.5, 2.2],
  [44, 34.2, 1.1], [56, 34.2, 1.1],
  [39.5, 49.8, 0.7], [60.5, 49.8, 0.7],
].map(([x, y, r]) => [x - r, y - r, x + r, y + r])

// Muebles grandes que los agentes rodean al caminar: rectángulos (x1, y1, x2, y2) del plano. Los escritorios se
// agregan según el equipo (ver ruta.js). Los respaldos de las sillas y las plantas también cuentan.
export const OBSTACULOS = [
  [2, 1, 8, 6], [8, 1, 16.5, 4], // refrigerador y dos gabinetes juntos
  [18.5, BARRA_Y - 1.5, 29, BARRA_Y + 1.5], // barra
  ...MESAS_CAFE.map(([x, y]) => [x - 3.3, y - 3.3, x + 3.3, y + 3.3]), // mesa redonda
  // Biblioteca: libreros, respaldos de los sillones en L (el frente del asiento queda libre para llegar a él), mesa
  // de centro, lámpara y máquinas
  [32, 0.5, 56, 3.5],
  [SOFA_LECTURA.x - 4.1, SOFA_LECTURA.y - 1.7, SOFA_LECTURA.x + 4.1, SOFA_LECTURA.y - 0.5],
  [SILLONES_LECTURA[0].x - 1.8, SILLONES_LECTURA[0].y - 2, SILLONES_LECTURA[0].x - 0.6, SILLONES_LECTURA[1].y + 2],
  [MESA_LECTURA[0] - 2.9, MESA_LECTURA[1] - 1.7, MESA_LECTURA[0] + 2.9, MESA_LECTURA[1] + 1.7], [49, 9, 50, 10],
  ...MAQUINAS.map(({ x, y }) => [x - 1.5, y - 1.3, x + 1.5, y + 1.3]),
  [65.7, 10.4, 94.3, 18], [77, 0.5, 83, 3], // mesa de juntas y TV
  [45.8, 38.8, 54.2, 47.2], [36.5, 32.5, 40.5, 36.5], [59.5, 32.5, 63.5, 36.5], [36.5, 69.5, 40.5, 73.5], [59.5, 69.5, 63.5, 73.5], // fuente y troncos
  [46.8, 91.2, 53.2, 94.2], [44.7, 83.1, 55.3, 84.1], // escritorio y letrero de recepción
  // Sala de juegos: futbolito, ping-pong, hockey, billar y respaldo del sillón largo
  [FUTBOLITO.x - 3.2, FUTBOLITO.y - 1.8, FUTBOLITO.x + 3.2, FUTBOLITO.y + 1.8],
  [PINGPONG.x - PINGPONG.largo / 2, PINGPONG.y - PINGPONG.ancho / 2, PINGPONG.x + PINGPONG.largo / 2,
    PINGPONG.y + PINGPONG.ancho / 2],
  [HOCKEY.x - HOCKEY.largo / 2, HOCKEY.y - HOCKEY.ancho / 2, HOCKEY.x + HOCKEY.largo / 2,
    HOCKEY.y + HOCKEY.ancho / 2],
  [BILLAR.x - BILLAR.largo / 2, BILLAR.y - BILLAR.ancho / 2, BILLAR.x + BILLAR.largo / 2,
    BILLAR.y + BILLAR.ancho / 2],
  // Macetas (cactus): nadie las atraviesa
  ...MACETAS.map(([x, y]) => [x - 1.4, y - 1.4, x + 1.4, y + 1.4]),
  ...MACETAS_CAFE.map(([x, y]) => [x - 1.4, y - 1.4, x + 1.4, y + 1.4]),
  ...MACETAS_CHICAS.map(([x, y]) => [x - 0.8, y - 0.8, x + 0.8, y + 0.8]),
  ...RESPALDOS,
  ...PLANTAS,
]

// Lo que se agrega en el día libre: bocinas y mesa de bocadillos (el payaso y el tiburón caminan: no son obstáculos).
export const OBSTACULOS_FIESTA = [
  ...BOCINAS.map(([x, y]) => [x - 1.3, y - 1.1, x + 1.3, y + 1.1]),
  [MESA_BOCADILLOS[0] - 1.5, MESA_BOCADILLOS[1] - 1.5, MESA_BOCADILLOS[0] + 1.5, MESA_BOCADILLOS[1] + 1.5],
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

// Frases ambientales de convivencia. No sustituyen una conversación real: dan vida a las pausas entre agentes.
export const FRASES_SOCIALES = {
  general: ['Jaja, qué bueno.', '¿Ya viste eso?', 'Mmm, no sé.', 'Oye, ¿y el café?', 'Luego te cuento.', 'Uf, qué día.',
    '¿Nos sentamos un rato?', 'Suena bien.', 'No manches…', 'Ah, mira.', '¿En serio?', 'Ya ni modo.'],
  cafeteria: ['¿Otro café?', 'Se antoja algo dulce.', 'Esta mesa está libre.', '¿Probaste lo nuevo?', 'Se enfrió mi café.'],
  lectura: ['Este libro está bueno.', '¿Viste lo que cambió?', 'Necesito revisar esto.', 'Shh, estoy leyendo.', 'Qué interesante.'],
  patio: ['Qué buen día.', '¿Vamos por un refresco?', 'Hace falta una pausa.', '¿Ya viste la fuente?', 'Mejor nos sentamos.'],
  juegos: ['¡Va, otra!', 'Ese tiro no cuenta.', 'Jaja, te gané.', '¿Jugamos?', 'Casi, casi.'],
  enojo: ['Eso no me gustó.', 'Oye, con calma.', 'No es justo.', 'Luego lo hablamos.', 'Mmm, mejor ya.'],
}

// Guiones de charla por zona. Cada secuencia tiene 3–5 líneas y se reparte por turnos entre quienes participan:
// habla uno, contesta el otro y, si hay tres, sigue el tercero. Son locales: no ejecutan IA ni consultan al servidor.
export const CONVERSACIONES = {
  general: [
    ['¿Ya viste lo del reporte?', 'Sí, casi lo termino.', 'Avísame si necesitas una mano.', 'Va, gracias.'],
    ['Oye, ¿tienes un minuto?', 'Claro, dime.', 'Es sobre la junta de la tarde.', 'Ah, sí. Yo llevo los datos.', 'Perfecto, nos vemos ahí.'],
    ['¿Cómo va todo?', 'Bien, un poco saturado.', 'Te entiendo. Vamos por un café.', 'Me parece.'],
    ['¿Nos sentamos un rato?', 'Suena bien.', 'Yo invito.', 'Jaja, va.'],
  ],
  cafeteria: [
    ['¿Otro café?', 'Sí, por favor. Este se enfrió.', 'Te lo cambio.', 'Gracias, qué amable.'],
    ['¿Probaste lo nuevo de la cafetería?', 'Todavía no. ¿Está bueno?', 'Sí, se antoja algo dulce.', 'Entonces lo pruebo.'],
    ['Esta mesa está libre.', 'Perfecto, me siento.', '¿Cómo va tu día?', 'Bien, con mucho trabajo.'],
    ['¿Ya viste el menú?', 'Sí, creo que voy por lo de siempre.', 'Yo también.', 'Entonces pedimos juntos.'],
  ],
  lectura: [
    ['Este libro está bueno.', '¿De qué trata?', 'De cómo organizar mejor el trabajo.', 'Ah, me interesa.', 'Te lo presto al terminar.'],
    ['Necesito revisar esto.', '¿Te ayudo?', 'Sí, mira estos datos.', 'Mmm, ya veo el problema.'],
    ['Shh, estoy leyendo.', 'Perdón, no te interrumpo.', 'Luego lo comentamos.', 'Va.'],
    ['¿Encontraste lo que buscabas?', 'Casi, me falta una sección.', 'Puedo buscarla contigo.', 'Gracias.'],
  ],
  // Las zonas del patio se llaman «recreativa» en el plano y «patio» en las frases sociales.
  recreativa: [
    ['Qué buen día.', 'Sí, hace falta una pausa.', '¿Vamos por un refresco?', 'Va, vamos.'],
    ['¿Ya viste la fuente?', 'Se ve tranquila hoy.', 'Mejor nos sentamos un rato.', 'De acuerdo.'],
    ['¿Todo bien?', 'Sí, solo estirando las piernas.', 'Te acompaño.', 'Gracias.'],
    ['Hace falta una pausa.', 'Totalmente.', '¿Cinco minutos?', 'Cinco minutos.'],
  ],
  juegos: [
    ['¡Va, otra!', 'Ese tiro no cuenta.', 'Jaja, sí cuenta.', '¡Revancha!'],
    ['¿Jugamos?', 'Claro, elige lado.', 'Yo empiezo.', 'Va, pero sin trampas.'],
    ['Casi, casi.', 'Te faltó poco.', 'La próxima es mía.', 'Eso veremos.'],
    ['¿Quién va ganando?', 'Vamos empatados.', 'Entonces esto se define ahora.', '¡Vamos!'],
  ],
  recepcion: [
    ['Buenos días, ¿en qué te ayudo?', 'Vengo a dejar un documento.', 'Perfecto, lo recibo.', 'Gracias.'],
    ['¿Ya llegó el paquete?', 'Sí, está en recepción.', 'Ah, qué bien.', 'Te lo paso en un momento.'],
    ['¿Tienes una pluma?', 'Sí, toma.', 'Gracias, solo era para firmar.', 'De nada.'],
  ],
  fiesta: [
    ['¡Qué buena fiesta!', '¡Sí! ¿Ya bailaste?', 'Todavía no, ¿me acompañas?', '¡Va!'],
    ['¿Probaste los bocadillos?', 'Sí, están buenísimos.', 'Yo voy por más.', 'Tráeme uno.'],
    ['¿Ya viste al payaso?', 'Jaja, sí, hace malabares.', 'Qué bueno está esto.', '¡Vamos a bailar!'],
    ['¿Todo bien?', '¡Mejor que nunca!', 'Así me gusta.', '¡Salud!'],
  ],
}

// Murmullos de quien está solo: tararea, silba o canta bajito. Son globos cortos y musicales, nunca una charla.
export const SONIDOS_SOLO = [
  '♪ Mmm, mmm… ♪', '♪ Fiu, fiu… ♪', '♪ La, la, la… ♪', '♪ Tan, tan… ♪', '♪ Mmm, qué día… ♪',
  '♪ Do, re, mi… ♪', '♪ Tararará… ♪', '♪ Mmm… ♪',
]

// Gancho opcional para una IA ocasional: si algún día se conecta «generar», puede devolver UNA línea para una
// conversación. Por defecto está apagado y el motor nunca llama al backend: todo sale de CONVERSACIONES.
export const CHARLA_IA = { probabilidad: 0.06, generar: null }

// Escritorios: la posición es la de la silla, donde se sienta el agente; el escritorio queda detrás (ver Muebles).
// La capacidad es de 18, pero el bloque visible se compacta al número actual de integrantes.
function escritorioPara(indice, total) {
  const posicion = escritorioEnPosicion(indice, total)
  return posicion
}

export const MASCOTAS = [
  {
    id: 'luna', nombre: 'Luna', tipo: 'mascota', especie: 'gata', color: '#5A4A6A',
    x: 46, y: 54, favoritas: ['recreativa', 'lectura', 'ventana', 'recepcion'],
    frase: 'Miau. Si me ves dormida, no me despiertes.',
  },
  {
    id: 'toby', nombre: 'Toby', tipo: 'mascota', especie: 'perro', color: '#B97612',
    x: 84, y: 84, favoritas: ['recreativa', 'recepcion', 'juegos', 'cafeteria'],
    frase: 'Guau. ¿Vamos por el futbolito?',
  },
]

// Dormideros de las mascotas sobre muebles. La altura es la del asiento, para que el cuerpo quede encima del cojín.
export const DORMIDEROS_MASCOTA = [
  { zona: 'lectura', clave: 'lectura:0', x: 41, y: SOFA_LECTURA.y, asiento: ALTO_SOFA },
  { zona: 'lectura', clave: 'lectura:1', x: 45, y: SOFA_LECTURA.y, asiento: ALTO_SOFA },
  { zona: 'lectura', clave: 'lectura:2', x: 35.5, y: 15, asiento: ALTO_SOFA },
  { zona: 'lectura', clave: 'lectura:3', x: 35.5, y: 19.5, asiento: ALTO_SOFA },
  { zona: 'ventana', clave: 'ventana:0', x: 76, y: 91, asiento: ALTO_SOFA },
  { zona: 'ventana', clave: 'ventana:1', x: 76, y: 95, asiento: ALTO_SOFA },
  { zona: 'sillones', clave: 'sillones:0', x: 37, y: 88, asiento: ALTO_SOFA },
  { zona: 'sillones', clave: 'sillones:1', x: 37, y: 93, asiento: ALTO_SOFA },
  ...BANCAS_PATIO.map((b, i) => ({ zona: 'recreativa', clave: `banca:${i}`, x: b.x, y: b.y, asiento: ALTO_BANCA })),
]

export const COLORES = ['#1F3A5F', '#6E2A2A', '#2F4F3E', '#A68A64', '#3B3B3B', '#5A3E5E']
export const PIELES = ['#F1C9A5', '#D9A47C', '#B97A55', '#8B5A3C', '#6A422C', '#4B2E22']
export const CABELLOS = ['#1C1B20', '#2E211C', '#4A3026', '#6B4A32', '#8A6A4A', '#7A7A76']
export const PEINADOS = ['corto', 'largo', 'chongo', 'rapado', 'cola', 'pelon', 'flequillo', 'afro', 'trenzas']
export const PRENDAS = ['camisa', 'playera', 'sudadera', 'polo']
export const TIPOS_PANTALON = ['largo', 'short']
export const ACCESORIOS_CABEZA = ['audifonos', 'gorra', 'navidad', 'cumpleanos', 'chistoso']
export const ACCESORIOS_EXTRA = ['bufanda', 'mochila']
export const ACCESORIOS = [...ACCESORIOS_CABEZA, ...ACCESORIOS_EXTRA]
export const ESTILOS_LENTES = ['ninguno', 'redondos', 'cuadrados', 'armazon', 'sol', 'deportivos']
export const PANTALONES = ['#1F2933', '#2E3A4F', '#4B4A45', '#6B5847', '#7A6A4F', '#35473D']

export const APARIENCIA_BASE = {
  peinado: 'corto', piel: PIELES[0], cabello: CABELLOS[0], camisa: COLORES[0], pantalon: PANTALONES[0],
  lentes: false, estilo_lentes: 'ninguno', prenda: 'camisa', tipo_pantalon: 'largo', accesorios: [],
}

// Rellena los campos nuevos sin romper las apariencias viejas, que solo tenían «lentes» booleano.
// Los colores de los NPC y de los disfraces no salen de las paletas de personalización; si el valor es un hex
// válido se respeta. Antes se cambiaban por el primer color de la paleta y el traje rojo terminaba azul.
const colorValido = (valor, paleta) => (/^#[0-9a-f]{6}$/i.test(valor ?? '') ? valor : paleta[0])

export function normalizarApariencia(apariencia) {
  const estilo = apariencia?.estilo_lentes ?? (apariencia?.lentes ? 'cuadrados' : 'ninguno')
  const lista = Array.isArray(apariencia?.accesorios)
    ? apariencia.accesorios.filter((accesorio) => ACCESORIOS.includes(accesorio))
    : []
  const cabeza = lista.find((a) => ACCESORIOS_CABEZA.includes(a))
  const extras = lista.filter((a) => ACCESORIOS_EXTRA.includes(a))
  return {
    ...APARIENCIA_BASE, ...apariencia,
    camisa: colorValido(apariencia?.camisa, COLORES),
    pantalon: colorValido(apariencia?.pantalon, PANTALONES),
    piel: colorValido(apariencia?.piel, PIELES),
    cabello: colorValido(apariencia?.cabello, CABELLOS),
    lentes: estilo !== 'ninguno', estilo_lentes: estilo,
    accesorios: cabeza ? [cabeza, ...extras] : extras,
  }
}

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
    estilo_lentes: n % 3 === 0 ? 'cuadrados' : 'ninguno',
    prenda: 'camisa',
    tipo_pantalon: 'largo',
    accesorios: [],
  }
}
// A dónde le gusta ir a cada quien: todos pasan por la cafetería, el patio, la biblioteca, algún sillón y la recepción.
const FAVORITAS = ['cafeteria', 'recreativa', 'lectura', 'ventana', 'sillones', 'juegos', 'recepcion']
const SIEMPRE = ['cafeteria', 'recreativa', 'lectura']

// Un agente por integrante, cada uno con su escritorio. Cada lugar de la rejilla es único: no se reciclan
// posiciones aunque el equipo crezca.
export function crearAgentes(integrantes = []) {
  const slotDe = (persona, campo) => Number.isInteger(persona[campo])
    ? persona[campo] : Math.max(0, (Number(persona.id) || 1) - 1)
  const ordenados = [...integrantes].sort((a, b) =>
    (slotDe(a, 'escritorio_slot') - slotDe(b, 'escritorio_slot')) || (a.id - b.id))
  return ordenados.map((persona, indice) => {
    const escritorio = escritorioPara(indice, ordenados.length)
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
      escritorioSlot: slotDe(persona, 'escritorio_slot'),
      camaSlot: slotDe(persona, 'cama_slot'),
      apariencia: normalizarApariencia(persona.apariencia ?? aparienciaDe(persona.id, color)),
      x: escritorio.x,
      y: escritorio.y,
      favoritas: FAVORITAS.filter((zona, i) => SIEMPRE.includes(zona) || (persona.id + i) % 3 !== 0),
    }
  })
}

export function crearActores(integrantes = []) {
  return [...crearAgentes(integrantes), ...MASCOTAS]
}
