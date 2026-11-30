// Datos fijos de la oficina virtual: zonas, muros, escritorios y mascotas.
// Los agentes salen de los integrantes del proyecto elegido; nada de esto ejecuta IA ni consume tokens.

import { ESCALA as ESCALA_PLANO } from './plano.js'

// Coordenadas en el plano lógico de 0 a 120 (x hacia la derecha, y hacia el frente). La escena 3D las convierte a
// metros con plano.js: 1 unidad = 0.30 m y el centro es (60, 60).
export const ZONAS = [
  { id: 'cafeteria', nombre: 'Cafetería', color: '#B97612', piso: 'baldosa', x: 0, y: 0, w: 30, h: 26 },
  { id: 'lectura', nombre: 'Biblioteca', color: '#5A2D7C', piso: 'madera', x: 37, y: 0, w: 26, h: 24 },
  { id: 'juntas', nombre: 'Sala de juntas', color: '#244CA5', piso: 'madera', x: 70, y: 0, w: 50, h: 24 },
  { id: 'trabajo', nombre: 'Área de trabajo', color: '#244CA5', piso: 'madera', x: 0, y: 33, w: 30, h: 87 },
  { id: 'dormitorio', nombre: 'Dormitorio', color: '#5A4A6A', piso: 'alfombra', x: 70, y: 33, w: 50, h: 62 },
  { id: 'patio', nombre: 'Patio', color: '#2A8A68', piso: 'pasto', x: 37, y: 33, w: 26, h: 40 },
  { id: 'recepcion', nombre: 'Recepción', color: '#244CA5', piso: 'baldosa', x: 37, y: 80, w: 26, h: 40 },
  { id: 'juegos', nombre: 'Sala de juegos', color: '#2A8A68', piso: 'baldosa', x: 70, y: 102, w: 50, h: 18 },
]

// Único muro físico: el perímetro. La entrada principal V0 es el hueco de 44..56 en el muro inferior; no hay muros,
// puertas ni arcos interiores (las zonas se separan con piso y mobiliario).
export const MUROS = [
  { tipo: 'solido', x1: 0, y1: 0, x2: 120, y2: 0 },
  { tipo: 'solido', x1: 0, y1: 0, x2: 0, y2: 120 },
  { tipo: 'vidrio', x1: 120, y1: 0, x2: 120, y2: 120 },
  { tipo: 'vidrio', x1: 0, y1: 120, x2: 44, y2: 120 },
  { tipo: 'vidrio', x1: 56, y1: 120, x2: 120, y2: 120 },
]

// Límites del patio para las rutas: fuera de él se rodea por los pasillos A4–A7.
export const PATIO_LIMITES = [37, 33, 63, 73]
// El margen chico deja libres los pasillos de 2.1 m al rodear el patio.
export const OBSTACULO_PATIO = [[37, 33, 63, 73, 0.3]]

// Dentro del patio (para rodearlo con el pasillo en vez de cruzarlo).
export const enPatio = ({ x, y }) => x > PATIO_LIMITES[0] && x < PATIO_LIMITES[2]
  && y > PATIO_LIMITES[1] && y < PATIO_LIMITES[3]

// Hacia dónde mira un personaje (giro sobre el eje vertical): «frente» es hacia la cámara (+y del plano).
export const MIRA = { frente: 0, der: Math.PI / 2, atras: Math.PI, izq: -Math.PI / 2 }
const hacia = (desde, a) => Math.atan2(a[0] - desde[0], a[1] - desde[1])

// Los modelos de sillón tienen profundidad: si el monito se coloca en el centro del mueble, las piernas quedan
// dentro del cojín y se ve como si se hubiera metido al sillón. Cada asiento se recorre hacia el frente y se marca
// un punto de acceso delante, para que la ruta termine sentándose desde el borde y no por la espalda.
export const FRENTE_ASIENTO = 0.9
// Calibración por tipo de mueble: los sofás profundos necesitan más recorrido que los sillones individuales.
// Los sofás se corren 0.3 unidades extra hacia la orilla delantera para que el monito quede claramente sentado
// al borde del cojín, no en el centro.
export const FRENTE_SOFA_PATIO = 1.25
export const FRENTE_SOFA_RECEPCION = 1.1
export const FRENTE_SILLON_RECEPCION = 0.6
export const FRENTE_SOFA_JUEGOS = 1.15
export const FRENTE_SOFA_LECTURA = 1.25
export const FRENTE_SILLON_CAFE = 0.6
export const FRENTE_SILLA_CAFE = 0.45
// El acceso queda cerca del borde del cojín: si se aleja demasiado, en los sofás junto a la fuente cae dentro
// del área inflada de la fuente y el A* ya no encuentra una ruta limpia.
export const ACCESO_ASIENTO = 1.2
const alFrente = (punto, frente = FRENTE_ASIENTO) => {
  const mira = punto.mira ?? 0
  const x = punto.x + Math.sin(mira) * frente
  const y = punto.y + Math.cos(mira) * frente
  return {
    ...punto, x, y,
    acceso: { x: x + Math.sin(mira) * ACCESO_ASIENTO, y: y + Math.cos(mira) * ACCESO_ASIENTO },
  }
}

// Altura del asiento (en metros de la escena) de cada mueble.
export const ALTO_SILLA = 0.55
const ALTO_BANCO = 0.8 // los TB1–TB3 de la barra son taburetes más bajos
export const ALTO_SOFA = 0.5
export const ALTO_BANCA = 0.55 // sobre el pasto del patio, que ya sube al personaje (ver ALTO_PATIO)
export const ALTO_JUNTAS = 0.5
export const ALTO_CAMA = 0.5
export const ALTO_PATIO = 0.25
export const FUENTE = [50, 43]

// Cafetería: una mesa redonda, cuatro sillas y tres sillones pegados a la pared derecha.
export const MESAS_CAFE = [[11.67, 16.33]]
export const SILLAS_CAFE = [
  { x: 6.87, y: 16.33, giro: 1, mira: MIRA.der },
  { x: 16.47, y: 16.33, giro: 3, mira: MIRA.izq },
  { x: 11.67, y: 11.53, giro: 0, mira: MIRA.frente },
  { x: 11.67, y: 21.13, giro: 2, mira: MIRA.atras },
]
export const SILLONES_CAFE = [
  { x: 28, y: 14.07, giro: 3, mira: MIRA.izq },
  { x: 28, y: 17.47, giro: 3, mira: MIRA.izq },
  { x: 28, y: 20.87, giro: 3, mira: MIRA.izq },
]
// Barra alta al frente y sus tres taburetes detrás, mirando hacia la barra.
export const BARRA_Y = 8.25
export const MODULOS_BARRA = [21.4, 24, 26.6]
export const BANCOS_BARRA = MODULOS_BARRA.map((x) => ({ x, y: 5.5 }))
// Refrigerador y gabinetes: dos módulos juntos contra la pared superior; la cafetera va encima del primero.
export const REFRI_LUGAR = [4, 3.5]
export const REFRI = { x: 4, y: 7.1, pose: 'refri', mira: MIRA.atras, uso: 'refri', luego: 'cafeteria' }
export const GABINETES_CAFE = [10, 14]
export const CAFETERA_LUGAR = [12.7, 1.55]
export const CAFETERA = { x: 12.7, y: 4.5, pose: 'sirve', mira: MIRA.atras, uso: 'cafetera', luego: 'cafeteria' }
// Cuatro sofás del patio normal y del día libre, sin bancas ni sillas.
export const BANCAS_PATIO = [
  { x: 50, y: 34.75, giro: 0, mira: MIRA.frente },
  { x: 39.5, y: 42.5, giro: 1, mira: MIRA.der },
  { x: 60.5, y: 42.5, giro: 3, mira: MIRA.izq },
  { x: 50, y: 71.75, giro: 2, mira: MIRA.atras },
]

// El modelo KayKit «couch_pillows» mide 8.5 unidades de largo. Las plazas van hacia los extremos de sus dos
// cojines (no al centro del mueble): así cada monito queda en su orilla y el clic en una esquina elige esa plaza.
export const LARGO_SOFA = 8.5
export const FONDO_SOFA = 4.5
// Referencia de los sofás de la fiesta: no llevarlos más hacia las orillas. La biblioteca usa esta misma separación.
export const SEPARACION_ASIENTO_SOFA = 2.7
export const SOFA_ASIENTOS = BANCAS_PATIO.flatMap((b, i) => {
  const horizontal = Math.abs(Math.sin(b.mira)) < 0.5
  return [-1, 1].map((lado, j) => {
    return alFrente({
      x: b.x + (horizontal ? lado * SEPARACION_ASIENTO_SOFA : 0),
      y: b.y + (horizontal ? 0 : lado * SEPARACION_ASIENTO_SOFA),
      pose: 'sentado', mira: b.mira, asiento: ALTO_BANCA, sillon: true,
      clave: `fiesta:sillon:${i + 1}:${j + 1}`, etiqueta: `S${i + 1}-${j + 1}`,
      actividad: 'sentado', sofá: i + 1,
    }, FRENTE_SOFA_PATIO)
  })
})

// Biblioteca: cinco libreros, tres asientos (L2, L3 y L4), mesa baja, lámpara y dos máquinas.
export const LIBREROS = [
  ...[39.5, 42.7, 45.9, 49.1, 52.3].map((x) => ({ x, y: 2.1, modelo: 'bookcaseClosedWide' })),
]
const ANTE_LIBRERO = LIBREROS.map(({ x }) => ({ x, y: 5.5, pose: 'lee', mira: MIRA.atras }))
// L2 es el sofá principal, de cara a la mesa (+x); L3 y L4 completan la U alrededor de la mesa baja.
export const SOFA_LECTURA = { x: 41.5, y: 11.6, giro: 1, mira: MIRA.der }
export const SILLONES_LECTURA = [
  { x: 58.5, y: 11.6, giro: 3, mira: MIRA.izq },
  // L4 se recorre un paso hacia atrás para dejar más aire entre la mesa baja y el sillón.
  { x: 50, y: 20.1, giro: 2, mira: MIRA.atras },
]
export const MESA_LECTURA = [50, 13.5]

// L2, L3 y L4 usan el mismo modelo de sofá que los del patio y por tanto también tienen dos plazas.
const asientosLectura = (sillon, id) => {
  const horizontal = Math.abs(Math.sin(sillon.mira)) < 0.5
  return [-1, 1].map((lado, i) => alFrente({
    x: sillon.x + (horizontal ? lado * SEPARACION_ASIENTO_SOFA : 0),
    y: sillon.y + (horizontal ? 0 : lado * SEPARACION_ASIENTO_SOFA),
    pose: 'lee', mira: sillon.mira, asiento: ALTO_SOFA, siesta: true, sillon: true,
    clave: `lectura:${id}:${i + 1}`,
  }, FRENTE_SOFA_LECTURA))
}
export const ASIENTOS_LECTURA = [
  ...asientosLectura(SOFA_LECTURA, 'sofa'),
  ...SILLONES_LECTURA.flatMap((sillon, i) => asientosLectura(sillon, `sillon${i + 1}`)),
]

// Máquinas de refrescos y papitas de la biblioteca (centro de su base; miran hacia la cámara).
// Se recorren un poco hacia el fondo para dejar libre el pasillo del frente: el monito debe llegar por delante,
// no colocarse detrás de la máquina.
export const MAQUINAS = [
  { id: 'soda', x: 60.35, y: 20.2, giro: 0, lleva: 'lata', estado: 'Comprando un refresco' },
  { id: 'papitas', x: 56.95, y: 20.2, giro: 0, lleva: 'papitas', estado: 'Comprando papitas' },
]
export const LUGARES_MAQUINA = Object.fromEntries(MAQUINAS.map((m) => [m.id, {
  // Pasillo frente a las máquinas (+y, hacia la cámara). Miran hacia atrás para quedar de cara al mueble.
  x: m.x, y: 23.7, pose: 'refri', mira: MIRA.atras, uso: m.id, luego: 'antojo', estado: m.estado, lleva: m.lleva,
}]))

// Sala de juegos: cuatro mesas en dos columnas y dos filas; los jugadores quedan en lados opuestos.
// «largo» es la medida mayor de la mesa y «giro» su orientación en el plano.
export const FUTBOLITO = { x: 75.5, y: 106.67, largo: 7, ancho: 3.2, giro: Math.PI / 2 }
export const PINGPONG = { x: 89.5, y: 106.67, largo: 7.3, ancho: 4, giro: 0 }
export const HOCKEY = { x: 75.5, y: 117.17, largo: 7, ancho: 3.3, giro: 0 }
export const BILLAR = { x: 89.5, y: 117.17, largo: 7.3, ancho: 4, giro: 0 }
export const JUEGOS = {
  futbolito: {
    pose: 'futbolito', estado: 'Jugando futbolito',
    lados: [{ x: 71.3, y: FUTBOLITO.y, mira: MIRA.der },
      { x: 79.7, y: FUTBOLITO.y, mira: MIRA.izq }],
  },
  pingpong: {
    pose: 'pingpong', estado: 'Jugando ping-pong',
    lados: [{ x: 83.4, y: PINGPONG.y, mira: MIRA.der },
      { x: 95.6, y: PINGPONG.y, mira: MIRA.izq }],
  },
  hockey: {
    pose: 'juega', estado: 'Jugando air hockey',
    lados: [{ x: 70, y: HOCKEY.y, mira: MIRA.der },
      { x: 80.5, y: HOCKEY.y, mira: MIRA.izq }],
  },
  billar: {
    pose: 'juega', estado: 'Jugando billar',
    lados: [{ x: 83.3, y: BILLAR.y, mira: MIRA.der },
      { x: 95.7, y: BILLAR.y, mira: MIRA.izq }],
  },
}
// Sofá de la sala de juegos y sus dos asientos.
export const SOFA_JUEGOS = { x: 113.5, y: 103.95, giro: 0, mira: MIRA.frente }
export const ASIENTOS_JUEGOS = [-1, 1].map((lado, i) => alFrente({
  x: SOFA_JUEGOS.x + lado * SEPARACION_ASIENTO_SOFA, y: SOFA_JUEGOS.y, pose: 'sentado', mira: SOFA_JUEGOS.mira,
  asiento: ALTO_SOFA, siesta: true, sillon: true, clave: `juegos:sillon:${i + 1}`,
}, FRENTE_SOFA_JUEGOS))
// Máquinas expendedoras de la esquina inferior derecha, frente al sofá.
export const MAQUINAS_JUEGOS = [
  { id: 'soda_juegos', tipo: 'soda', x: 112.6, y: 117.7, giro: 2, lleva: 'lata', estado: 'Comprando un refresco' },
  { id: 'papitas_juegos', tipo: 'papitas', x: 116.2, y: 117.7, giro: 2, lleva: 'papitas', estado: 'Comprando papitas' },
]

// Recepción: escritorio alineado, silla, teléfono y letrero; dos sofás y dos sillones alrededor.
export const RECEPCIONISTA = { x: 48.6, y: 89.2, mira: MIRA.frente }
export const TELEFONO_RECEPCION = [53.4, 91.8]
export const SOFAS_RECEPCION = [
  { x: 41, y: 110.25, giro: 1, mira: MIRA.der, modelo: 'sofa' },
  { x: 59, y: 110.25, giro: 3, mira: MIRA.izq, modelo: 'sofa' },
  // Los sillones pequeños comparten el eje de sus sofás para que la pareja quede alineada. Van un poco más al
  // frente para que sus cajas de clic no se encimen con las esquinas del sofá.
  { x: 41, y: 103.75, giro: 1, mira: MIRA.der, modelo: 'sillon' },
  { x: 59, y: 103.75, giro: 3, mira: MIRA.izq, modelo: 'sillon' },
]
// Los asientos se reparten por el eje largo real del sofá, no siempre en Y.
export const ASIENTOS_RECEPCION = SOFAS_RECEPCION.flatMap((s, i) => {
  const lados = s.modelo === 'sofa' ? [-1, 1] : [0]
  const horizontal = Math.abs(Math.sin(s.mira)) < 0.5
  return lados.map((lado, j) => alFrente({
    x: s.x + (horizontal ? lado * SEPARACION_ASIENTO_SOFA : 0),
    y: s.y + (horizontal ? 0 : lado * SEPARACION_ASIENTO_SOFA),
    pose: 'sentado', mira: s.mira, asiento: ALTO_SOFA, siesta: true, sillon: true,
    clave: `recepcion:sillon:${i + 1}:${j + 1}`,
  }, s.modelo === 'sofa' ? FRENTE_SOFA_RECEPCION : FRENTE_SILLON_RECEPCION))
})

// Grupitos para platicar: cada quien mira al centro del grupo.
const grupo = (cx, cy, puntos, extra = {}) => puntos.map(([x, y]) => ({ x, y, pose: 'platica', mira: hacia([x, y], [cx, cy]), ...extra }))

// Capacidad reservada por proyecto. Solo se dibujan los slots ocupados.
export const CAPACIDAD_SLOTS = 18
// Medidas en metros del módulo de una cama individual. La usa Muebles.jsx para dibujar todas las partes.
export const CAMA_MEDIDAS = { largo: 2.4, ancho: 1.0, desplazamientoX: 0 }

// Orientación validada en el navegador: cabecera al fondo, monito con la cabeza en la almohada y pies al pasillo.
const GIRO_CAMA_FINAL = Math.PI / 2

// Escritorios P1–P18: 3 columnas y 6 filas. La posición pública es la silla (frente al escritorio, +y).
export const ESCRITORIOS = [39, 52, 65, 78, 91, 104].flatMap((y) => [5, 15, 25].map((x) => ({ x, y })))
const DESPLAZAMIENTO_SILLA = 4.3

export function escritorioEnPosicion(indice) {
  const i = Math.max(0, Math.min(ESCRITORIOS.length - 1, Math.floor(Number(indice) || 0)))
  const escritorio = ESCRITORIOS[i]
  return { x: escritorio.x, y: escritorio.y + DESPLAZAMIENTO_SILLA }
}

// Camas B1–B18: 5 columnas y 4 filas; la última fila solo tiene B16–B18.
export const CAMAS = [43, 57, 71, 85].flatMap((y, fila) =>
  [77.7, 86.2, 94.7, 103.2, 111.7].slice(0, fila === 3 ? 3 : 5).map((x) => ({ x, y })))

export function camaEnPosicion(indice) {
  const i = Math.max(0, Math.min(CAMAS.length - 1, Math.floor(Number(indice) || 0)))
  const posicion = { ...CAMAS[i] }
  const alturaCama = CAMA_MEDIDAS.largo / ESCALA_PLANO
  posicion.actorX = posicion.x
  posicion.actorY = posicion.y + alturaCama / 2 - 0.05
  return {
    ...posicion,
    giro: GIRO_CAMA_FINAL,
    mira: MIRA.frente,
    clave: `dormitorio:${i}`,
    pose: 'acostado',
    asiento: ALTO_CAMA,
  }
}

// Los slots ocupados conservan su posición fija de B1–B18; no se dibuja ningún slot vacío.
export function camasParaSlots(slots = []) {
  const ordenados = [...new Set(slots.filter(Number.isInteger))].sort((a, b) => a - b)
  return ordenados.map((slot) => ({ ...camaEnPosicion(slot), slot }))
}

export function camasPara(cantidad) {
  const total = Math.min(CAPACIDAD_SLOTS, Math.max(0, Math.floor(Number(cantidad) || 0)))
  return Array.from({ length: total }, (_, indice) => camaEnPosicion(indice))
}

// Compatibilidad con consumidores que piden el slot concreto; en la escena se usa camasParaSlots.
export function camaParaSlot(slot) {
  return camaEnPosicion(Number(slot) || 0)
}

// Lugares a los que van los agentes cuando no tienen nada que hacer, junto a los muebles de cada área. Cada uno
// dice la postura (pose), hacia dónde mira y, si es un asiento, su altura. «siesta» marca dónde se pueden quedar
// dormidos si descansan un buen rato y «sillon», a dónde se sienta mi monito si hago clic en ese mueble.
export const DESTINOS = {
  cafeteria: [
    ...BANCOS_BARRA.map(({ x, y }) => ({ x, y, pose: 'cafe', mira: MIRA.frente, asiento: ALTO_BANCO })),
    ...SILLAS_CAFE.map((s, i) => alFrente({ x: s.x, y: s.y, pose: i % 3 === 1 ? 'come' : 'cafe', mira: s.mira,
      asiento: ALTO_JUNTAS }, FRENTE_SILLA_CAFE)),
    ...SILLONES_CAFE.map((s) => alFrente({ ...s, pose: 'sentado', asiento: ALTO_SOFA, siesta: true, sillon: true },
      FRENTE_SILLON_CAFE)),
    REFRI,
    CAFETERA,
  ],
  lectura: [
    ...ASIENTOS_LECTURA,
    ...ANTE_LIBRERO.filter((_, i) => i % 2 === 0),
  ],
  // Donde se quedan de pie un rato con lo que compraron en las máquinas.
  antojo: grupo(51.5, 22.8, [[49.5, 22.5], [52.5, 22.5], [51, 24]], { pose: 'snack' }),
  recreativa: [
    // Los cuatro sofás también son de dos plazas cuando alguien descansa: nunca una sola persona en el centro.
    ...SOFA_ASIENTOS,
    { x: 50, y: 50.5, pose: 'pie', mira: MIRA.atras },
    { x: 43, y: 40, pose: 'pie', mira: hacia([43, 40], FUENTE) },
    // El grupo que estaba a la derecha se corre arriba de la pista: su lugar lo ocupa la mesa de postres.
    ...grupo(54, 49, [[52, 48.5], [55, 48.5], [54, 50.5]]),
  ],
  // Sala de juegos: quien llega aquí busca con quién jugar (ver motor.js); si no hay mesa libre o rival, mira el
  // partido de pie. Las mascotas solo se acercan a estos lugares.
  juegos: [
    { x: 70.5, y: 104.5, pose: 'pie', mira: MIRA.atras },
    { x: 101, y: 104.5, pose: 'pie', mira: MIRA.atras },
    { x: 70.5, y: 112, pose: 'pie', mira: MIRA.frente },
  ],
  ventana: [
    ...ASIENTOS_JUEGOS,
    { x: 95.5, y: 104.5, pose: 'pie', mira: MIRA.der },
    { x: 101, y: 112.5, pose: 'pie', mira: MIRA.izq },
  ],
  // Sillones y sofás de la recepción.
  sillones: ASIENTOS_RECEPCION,
  recepcion: [
    { x: 39, y: 90, pose: 'platica', mira: MIRA.der },
    { x: 43, y: 98, pose: 'platica', mira: MIRA.der },
    { x: 57, y: 98, pose: 'platica', mira: MIRA.izq },
    { x: 61, y: 90, pose: 'platica', mira: MIRA.izq },
  ],
}

// Lugares a los que me lleva un clic en el librero: el frente de cada uno.
export const LUGARES_LIBRERO = ANTE_LIBRERO

// Día libre: pista de baile, bocinas, bola disco, payaso, tiburón y mesa de bocadillos en el patio. La pista se
// desplazó hacia la fuente para dejar más aire frente a los sofás del patio.
export const PISTA = { x: 41, y: 51.5, w: 16, h: 15.5 }
export const BOCINAS = [[39, 54], [59, 54], [39, 67], [59, 67]]
export const PAYASO = { x: 39.8, y: 58.25, mira: MIRA.der }
export const TIBURON = { x: 60.2, y: 58.25, mira: MIRA.izq }
export const DINOSAURIO = { x: 38.8, y: 61.5, mira: MIRA.der }
// La mesa de postres sale de la pista y queda en su costado derecho, lejos del tiburón y de la bocina de abajo.
export const MESA_BOCADILLOS = [60.8, 63]

// Una posición por cada cuadro de la pista. La celda inferior derecha se deja libre como paso.
export const PISTA_CELDAS = [0, 1, 2].flatMap((fila) => [0, 1, 2, 3].map((columna) => ({
  x: PISTA.x + (columna + 0.5) * (PISTA.w / 4),
  y: PISTA.y + (fila + 0.5) * (PISTA.h / 3),
  fila, columna,
}))).filter(({ fila, columna }) => !(fila === 2 && columna === 3))

export const PUNTOS_BAILE = PISTA_CELDAS.map((celda, i) => ({
  x: celda.x, y: celda.y, pose: 'baila', actividad: 'baila',
  mira: hacia([celda.x, celda.y], [50, 59.25]),
  clave: `fiesta:baile:${i + 1}`,
}))

// 22 puntos exclusivos de la fiesta: 8 asientos de los 4 sofás + 11 lugares de baile + 3 puntos de pie.
// Cada uno tiene una clave única y nadie puede ocupar dos veces el mismo. El motor reserva antes de caminar.
export const PUNTOS_FIESTA = [
  ...SOFA_ASIENTOS,
  ...PUNTOS_BAILE,
  ...[
    // Tres puntos de pie en la periferia, sin bloquear las 11 celdas de la pista ni las bocinas.
    [37.8, 58.5, 'platica'], [37.8, 63, 'platica'], [50, 48.5, 'platica'],
  ].map(([x, y, actividad], i) => ({
    x, y, pose: actividad, mira: hacia([x, y], [50, 59.25]), actividad,
    clave: `fiesta:punto:${i}`,
  })),
]

// La celda de baile libre más cercana al clic. Devuelve null solo cuando las once están ocupadas por otros.
export function elegirBaile(x, y, ocupados = new Map(), propio = null) {
  let elegido = null
  for (const punto of PUNTOS_BAILE) {
    const quien = ocupados.get(punto.clave)
    if (quien && quien !== propio) continue
    const distancia = Math.hypot(punto.x - x, punto.y - y)
    if (!elegido || distancia < elegido.distancia) elegido = { distancia, punto }
  }
  return elegido?.punto ?? null
}
// Actividades de la fiesta, cada una con sus lugares; cada cierto tiempo cada quien cambia de actividad.
export const FIESTA = {
  baila: PUNTOS_BAILE.map((punto) => ({ x: punto.x, y: punto.y, pose: 'baila', mira: punto.mira })),
  sentado: SOFA_ASIENTOS.map((asiento, i) => ({ ...asiento, pose: i % 2 ? 'come' : 'sentado', siesta: false })),
  platica: [
    ...grupo(44, 56.5, [[42.5, 56], [45.5, 56], [44, 59]]),
    ...grupo(59, 56.5, [[57.5, 56], [60.5, 56], [59, 59]]),
  ],
  come: [
    { x: 52.5, y: 60.5, pose: 'come', mira: MIRA.der },
    { x: 59.5, y: 60.5, pose: 'come', mira: MIRA.izq },
    { x: 51, y: 64.5, pose: 'come', mira: MIRA.atras },
  ],
}
// Qué tanto se elige cada actividad de la fiesta
export const PESOS_FIESTA = [['baila', 0.65], ['platica', 0.15], ['sentado', 0.1], ['come', 0.1]]

// Asientos alrededor de la mesa de juntas (6 por lado), para las reuniones; «giro» orienta la silla en cuartos de
// vuelta y «mira» al agente sentado hacia la mesa.
export const SILLAS_JUNTAS = [
  ...[84.9, 88.7, 92.5, 96.3, 100.1, 103.9].map((x) => ({ x, y: 9.6, giro: 0, mira: MIRA.frente })),
  ...[84.9, 88.7, 92.5, 96.3, 100.1, 103.9].map((x) => ({ x, y: 18.8, giro: 2, mira: MIRA.atras })),
]

// Plantas PL1–PL15 del plano (PL14 eliminada). Son decorativas y también bloquean el paso.
export const MACETAS = [
  [1.2, 24], [28.8, 1.1], [28.8, 24.4],
  [38, 22], [71, 22], [119, 22],
  [1.2, 33.8], [28.8, 118.2],
  [71, 34.3], [119, 92.3],
  [38.2, 81.2], [61.8, 118],
  [119, 107.5],
]
export const MACETAS_CHICAS = []
// La maceta de la esquina de la cafetería ya está incluida como PL1 en MACETAS; se conserva una sola.
export const MACETAS_CAFE = []
export const CUADROS_CAFE = [[0.45, 10, 1], [0.45, 20, 1]]

// Respaldo de un asiento: bloquea la parte de atrás, pero deja libre el asiento y su frente para llegar a él.
// «ancho» siempre se mide a lo largo del respaldo (perpendicular a la mirada) y «fondo» es su grosor.
const respaldo = ({ x, y, mira = 0 }, ancho = 1.8, fondo = 1.2) => {
  const dx = Math.sin(mira)
  const dy = Math.cos(mira)
  const cx = x - dx * 0.9
  const cy = y - dy * 0.9
  if (Math.abs(dx) < 0.5) return [cx - ancho / 2, cy - fondo / 2, cx + ancho / 2, cy + fondo / 2]
  return [cx - fondo / 2, cy - ancho / 2, cx + fondo / 2, cy + ancho / 2]
}

// Sillas y sillones: respaldos para que nadie pase por detrás. Las sillas de los escritorios, que no están aquí,
// se bloquean completas en ruta.js.
const RESPALDOS = [
  ...SILLAS_CAFE.map((s) => respaldo(s, 1.7, 1.1)),
  ...SILLONES_CAFE.map((s) => respaldo(s, 3.0, 1.2)),
  ...SILLAS_JUNTAS.map((s) => respaldo(s, 1.7, 1.1)),
  ...SOFAS_RECEPCION.map((s) => respaldo(s, s.modelo === 'sofa' ? LARGO_SOFA : 4, 1.2)),
  respaldo({ x: SOFA_LECTURA.x, y: SOFA_LECTURA.y, mira: SOFA_LECTURA.mira }, 6, 1.2),
  ...SILLONES_LECTURA.map((s) => respaldo(s, 4, 1.2)),
  ...BANCAS_PATIO.map((b) => respaldo(b, 9, 1.0)),
  respaldo({ x: SOFA_JUEGOS.x, y: SOFA_JUEGOS.y, mira: SOFA_JUEGOS.mira }, 7, 1.0),
]

// Plantas del patio: árboles, arbustos y flores (los mismos puntos que dibuja Muebles.jsx).
const PLANTAS = [
  [39, 35.2, 2.2], [61, 35.2, 2.0], [38.8, 70.2, 2.1], [61, 70.2, 2.0],
  [44, 34.2, 1.3], [56, 34.2, 1.3],
  [39.5, 49.8, 0.7], [60.5, 49.8, 0.7],
].map(([x, y, r]) => [x - r, y - r, x + r, y + r])

// Muebles grandes que los agentes rodean al caminar: rectángulos (x1, y1, x2, y2) del plano. Los escritorios se
// agregan según el equipo (ver ruta.js). Los respaldos de las sillas y las plantas también cuentan.
export const OBSTACULOS = [
  [2, 2, 6, 5], [8, 1.1, 16, 1.9], // refrigerador y dos gabinetes juntos
  [19.4, 6.8, 28.6, 9.7], // barra
  ...MESAS_CAFE.map(([x, y]) => [x - 2.5, y - 2.5, x + 2.5, y + 2.5]), // mesa redonda
  // Biblioteca: libreros, sofás, mesa, lámpara y máquinas
  [38, 1.2, 53.8, 3.0],
  [40.4, 8.6, 42.6, 14.6],
  [57.4, 8.6, 59.6, 14.6], [47, 18, 53, 20.2],
  [47.1, 11.8, 52.9, 15.2], [58.8, 5.8, 60.2, 7.2],
  ...MAQUINAS.map(({ x, y }) => [x - 1.5, y - 1.3, x + 1.5, y + 1.3]),
  [82, 11.5, 106, 16.5], [88, 1.4, 100, 4.5], // mesa de juntas y TV
  [47.1, 40.1, 52.9, 45.9], [36.8, 33, 41.2, 37.4], [59, 33, 63, 37.2],
  [36.7, 68.2, 41, 72.4], [59, 68.2, 63, 72.2], // fuente y troncos
  [45, 91, 55, 95], [44.7, 83.1, 55.3, 84.1], // escritorio y letrero de recepción
  // Sala de juegos: futbolito (girado), ping-pong, hockey, billar y sofá
  [FUTBOLITO.x - FUTBOLITO.ancho / 2, FUTBOLITO.y - FUTBOLITO.largo / 2,
    FUTBOLITO.x + FUTBOLITO.ancho / 2, FUTBOLITO.y + FUTBOLITO.largo / 2],
  [PINGPONG.x - PINGPONG.largo / 2, PINGPONG.y - PINGPONG.ancho / 2, PINGPONG.x + PINGPONG.largo / 2,
    PINGPONG.y + PINGPONG.ancho / 2],
  [HOCKEY.x - HOCKEY.largo / 2, HOCKEY.y - HOCKEY.ancho / 2, HOCKEY.x + HOCKEY.largo / 2,
    HOCKEY.y + HOCKEY.ancho / 2],
  [BILLAR.x - BILLAR.largo / 2, BILLAR.y - BILLAR.ancho / 2, BILLAR.x + BILLAR.largo / 2,
    BILLAR.y + BILLAR.ancho / 2],
  ...MAQUINAS_JUEGOS.map(({ x, y }) => [x - 1.5, y - 1.4, x + 1.5, y + 1.4]),
  // Macetas: nadie las atraviesa
  ...MACETAS.map(([x, y]) => [x - 1.2, y - 1.2, x + 1.2, y + 1.2]),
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

export const MASCOTAS = [
  {
    id: 'luna', nombre: 'Luna', tipo: 'mascota', especie: 'gata', color: '#5A4A6A',
    x: 46, y: 50, favoritas: ['recreativa', 'lectura', 'ventana', 'recepcion'],
    frase: 'Miau. Si me ves dormida, no me despiertes.',
  },
  {
    id: 'toby', nombre: 'Toby', tipo: 'mascota', especie: 'perro', color: '#B97612',
    x: 108, y: 110, favoritas: ['recreativa', 'recepcion', 'juegos', 'cafeteria'],
    frase: 'Guau. ¿Vamos por el futbolito?',
  },
]

// Dormideros de las mascotas sobre muebles. La altura es la del asiento, para que el cuerpo quede encima del cojín.
export const DORMIDEROS_MASCOTA = [
  { zona: 'lectura', clave: 'lectura:sofa', x: SOFA_LECTURA.x, y: SOFA_LECTURA.y, asiento: ALTO_SOFA },
  ...SILLONES_LECTURA.map((s, i) => ({ zona: 'lectura', clave: `lectura:sillon:${i}`, x: s.x, y: s.y, asiento: ALTO_SOFA })),
  ...ASIENTOS_JUEGOS.map((a) => ({ zona: 'ventana', clave: a.clave, x: a.x, y: a.y, asiento: ALTO_SOFA })),
  ...ASIENTOS_RECEPCION.map((a) => ({ zona: 'sillones', clave: a.clave, x: a.x, y: a.y, asiento: ALTO_SOFA })),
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

// Un agente por integrante, cada uno con su escritorio. La posición sale del slot asignado por el backend, así
// los escritorios y las camas no se mueven cuando cambia el número de integrantes.
export function crearAgentes(integrantes = []) {
  const slotDe = (persona, campo) => Number.isInteger(persona[campo])
    ? persona[campo] : Math.max(0, (Number(persona.id) || 1) - 1)
  const ordenados = [...integrantes].sort((a, b) =>
    (slotDe(a, 'escritorio_slot') - slotDe(b, 'escritorio_slot')) || (a.id - b.id))
  return ordenados.map((persona) => {
    const escritorio = escritorioEnPosicion(slotDe(persona, 'escritorio_slot'))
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
