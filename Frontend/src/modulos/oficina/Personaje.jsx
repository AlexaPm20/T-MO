import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { BoxGeometry, CylinderGeometry, Euler, Quaternion, TorusGeometry } from 'three'

import { Audifonos, Bufanda, Gorra, GorroChistoso, GorroCumple, GorroNavidad, Mochila } from './Accesorios'
import { estaSentado } from './charlas'
import { normalizarApariencia } from './datos'

import { CAJA, material } from './materiales'
import { Auricular, Bloque, Celular, ESCALA_PROP, Lata, Paleta, Papita, Papitas, Platito, Taza } from './Props'

// Personajes articulados de bloques. Cada articulación es un grupo que gira; en cada cuadro se acerca suavemente a
// la postura pedida, así los cambios (caminar → sentarse) se ven continuos.
// Medidas sin escalar: la cadera queda a 0.6 del piso y la cabeza llega a 1.6.
const ESCALA_PERSONA = 1.25
// Cuánto más grande es la cabeza que en el modelo original (estilo chibi)
const CABEZA_CHIBI = 1.4
const CADERA = 0.6
// Largo del muslo y de la pantorrilla con el zapato, sin escalar. Al sentarse, el muslo baja lo justo para que el
// zapato llegue al piso cuando el asiento es bajo; en un banco alto los pies quedan colgando.
const MUSLO = 0.32
const PANTORRILLA = 0.28
const INCLINACION_MAXIMA = 0.9
const ZAPATO = '#23262F'
const OJOS = '#2A2230'

// Cada quien baila a su ritmo y con su propio paso (ver «baila»).
const ESTILO_BASE = { ritmo: 7, paso: 0 }

// Lo que puede llevar en la mano; cada bandera enciende ese objeto en el cuadro.
const OBJETOS = ['taza', 'platito', 'lata', 'lataI', 'papitas', 'papita', 'paleta', 'auricular', 'plato', 'bocado',
  'libro', 'celular']

// Suaviza un tramo 0 → 1
const suave = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

// Toma una papita de la bolsa (mano izquierda) y la lleva a la boca con la derecha. «fase» son los segundos desde
// que empezó el bocado: 0–0.6 entra a la bolsa, 0.6–1.1 sube, 1.1–1.6 la come y baja. Fuera de ese tramo no toca nada.
function comePapita(p, fase) {
  if (fase > 1.9) return
  const sube = fase < 0.6 ? 0 : fase < 1.1 ? suave((fase - 0.6) / 0.5) : 1 - suave((fase - 1.3) / 0.6)
  const entra = fase < 0.6 ? suave(fase / 0.35) : 1 - suave((fase - 0.6) / 0.4)
  const mano = Math.max(entra, sube)
  // De la postura que traía a la bolsa (entra) y de la bolsa a la boca (sube)
  const enBolsa = { brazoD: -0.3, codoD: -1.2, abreD: -0.8 }
  const enBoca = { brazoD: -0.85, codoD: -2.2, abreD: -0.3 }
  for (const k of ['brazoD', 'codoD', 'abreD']) {
    const meta = enBolsa[k] + (enBoca[k] - enBolsa[k]) * sube
    p[k] += (meta - p[k]) * mano
  }
  p.papita = fase > 0.45 && fase < 1.2
  if (fase > 1.1 && fase < 1.9) p.cabezaX += Math.sin(fase * 28) * 0.03 // mastica
  else p.cabezaX = p.cabezaX * (1 - sube) - sube * 0.12
}

// Da un trago de la lata que lleva en la mano izquierda (tr de 0 a 1).
function tragoIzquierda(p, tr) {
  p.brazoI = -0.45 - tr * 0.35
  p.codoI = -1.0 - tr * 1.25
  p.abreI = 0.12
  p.cabezaX = -tr * 0.25
  p.tragoI = tr
}

// Camina mirando el teléfono: conserva el vaivén de las piernas de «camina» y sube el teléfono al pecho, con la
// cabeza inclinada hacia la pantalla. El motor enciende «celular» solo durante una parte del trayecto.
function mirandoCelular(p, t) {
  const scroll = Math.sin(t * 2.3) * 0.03
  Object.assign(p, {
    brazoD: -0.5 + scroll * 0.4, codoD: -1.25, abreD: -0.1, tuerceD: -0.2,
    cabezaX: 0.4 + scroll * 0.5, cabezaY: 0, inclina: Math.max(p.inclina, 0.08), celular: true,
  })
}

// Poses en las que la mano izquierda queda libre para cargar lo que trae («lleva»). Las papitas piden también la
// derecha para comer, así que solo van donde esa mano no está ocupada.
const MANO_LIBRE = new Set(['camina', 'pie', 'platica', 'refri', 'sentado', 'pingpong', 'acaricia'])
const CON_PAPITAS = new Set(['camina', 'pie', 'platica', 'sentado'])
function llevar(p, lleva, pose, t) {
  if (lleva === 'lata' && MANO_LIBRE.has(pose)) {
    p.lataI = true
    if (pose === 'camina') {
      p.brazoI = p.brazoI * 0.4 - 0.25
      p.codoI = -0.85
    } else if (pose !== 'acaricia') {
      p.brazoI = Math.min(p.brazoI, -0.3)
      p.codoI = Math.min(p.codoI, -0.85)
    }
    // Un trago cada ocho segundos, también caminando
    const ciclo = (t % 8) / 8
    if (pose !== 'acaricia' && pose !== 'pingpong' && ciclo > 0.8) tragoIzquierda(p, Math.sin(((ciclo - 0.8) / 0.2) * Math.PI))
  } else if (lleva === 'papitas' && CON_PAPITAS.has(pose)) {
    Object.assign(p, { papitas: true, brazoI: -0.1, codoI: -1.3, abreI: 0.6 })
    comePapita(p, t % 7)
  }
}

// Giro hacia adelante (hacia donde mira el personaje) es negativo en x para piernas y brazos. «abre» gira el brazo de
// lado (positivo en el izquierdo y negativo en el derecho lo acercan al cuerpo), «tuerce» lo gira sobre el hombro,
// «giro» voltea el torso y «ladea» inclina la cabeza hacia el hombro izquierdo. «trago» inclina hacia la boca lo que
// lleva cada mano. «extra» es el estado del motor, por si pide un objeto en particular (taza, plato).
function objetivo(pose, t, asiento, estilo = ESTILO_BASE, extra = null) {
  const sentado = estaSentado(pose, asiento)
  const p = {
    piernaI: 0, piernaD: 0, rodillaI: 0, rodillaD: 0, brazoI: 0.04, brazoD: 0.04, codoI: -0.12, codoD: -0.12,
    abreI: 0.06, abreD: -0.06, separaPiernaI: 0, separaPiernaD: 0, tuerceI: 0, tuerceD: 0,
    cabezaX: 0, cabezaY: 0, ladea: 0, alto: 0, inclina: 0, giro: 0, trago: 0, tragoI: 0,
  }
  for (const objeto of OBJETOS) p[objeto] = false
  if (sentado) {
    const alto = asiento / ESCALA_PERSONA - CADERA + 0.08
    // La cadera sube con el asiento. El muslo se inclina hacia abajo lo necesario para que el pie toque el piso;
    // si el asiento es demasiado alto, se limita la inclinación y los pies cuelgan (bancos de barra).
    const caida = Math.max(0, alto + CADERA - PANTORRILLA)
    const inclinacion = Math.min(INCLINACION_MAXIMA, Math.asin(Math.min(1, caida / MUSLO)))
    Object.assign(p, {
      piernaI: -Math.PI / 2 + inclinacion, piernaD: -Math.PI / 2 + inclinacion,
      rodillaI: Math.PI / 2 - inclinacion, rodillaD: Math.PI / 2 - inclinacion,
      // Las rodillas se abren un poco y el torso se inclina apenas: la postura se lee como sentado, no como
      // si estuviera metido entre los cojines.
      separaPiernaI: -0.06, separaPiernaD: 0.06,
      brazoI: -0.3, brazoD: -0.3, codoI: -0.62, codoD: -0.62, alto, inclina: 0.045,
    })
  }
  const respira = Math.sin(t * 1.6) * 0.012
  switch (pose) {
    case 'camina': {
      // Ritmo acorde al avance (unos 1.3 m/s): la zancada cubre lo que se mueve el cuerpo, sin patinar. La rodilla
      // se dobla mientras la pierna va hacia adelante (cuando el ángulo del muslo baja), no al empujar hacia atrás.
      const w = t * 5.5
      const s = Math.sin(w)
      const c = Math.cos(w)
      Object.assign(p, { piernaI: s * 0.45, piernaD: -s * 0.45, rodillaI: Math.max(0, -c) * 0.75,
        rodillaD: Math.max(0, c) * 0.75, brazoI: -s * 0.4, brazoD: s * 0.4, codoI: -0.35, codoD: -0.35,
        alto: Math.abs(c) * 0.03, inclina: 0.06, cabezaX: -0.03 })
      break
    }
    case 'teclea': {
      const golpe = Math.sin(t * 15)
      Object.assign(p, { brazoI: -0.55, brazoD: -0.55, codoI: -0.95 + golpe * 0.09, codoD: -0.95 - golpe * 0.09,
        abreI: 0.15, abreD: -0.15, cabezaX: 0.12 + Math.sin(t * 0.7) * 0.03, cabezaY: Math.sin(t * 0.31) * 0.12,
        inclina: 0.08 })
      break
    }
    case 'cafe': {
      // Da un sorbo cada pocos segundos: sube el antebrazo con la taza hasta la boca.
      const ciclo = (t % 6) / 6
      const sorbo = ciclo > 0.7 ? Math.sin(((ciclo - 0.7) / 0.3) * Math.PI) : 0
      Object.assign(p, { brazoD: -0.45 - sorbo * 0.35, codoD: -1.0 - sorbo * 1.25, abreD: -0.12, cabezaX: -sorbo * 0.15,
        cabezaY: sorbo ? 0 : Math.sin(t * 0.4) * 0.3, taza: true, trago: sorbo })
      break
    }
    case 'lee':
      Object.assign(p, { brazoI: -0.5, brazoD: -0.5, codoI: -1.15, codoD: -1.15, abreI: 0.25, abreD: -0.25,
        cabezaX: 0.3, cabezaY: Math.sin(t * 0.5) * 0.06, libro: true })
      break
    case 'juega': {
      const jalon = Math.sin(t * 9)
      Object.assign(p, { piernaI: -0.15, piernaD: -0.15, rodillaI: 0.3, rodillaD: 0.3, brazoI: -1.0 + jalon * 0.18,
        brazoD: -1.0 - jalon * 0.18, codoI: -0.35, codoD: -0.35, abreI: 0.2, abreD: -0.2, cabezaX: 0.25,
        alto: -0.04, inclina: 0.2 })
      break
    }
    case 'platica':
      Object.assign(p, { brazoD: -0.55 + Math.sin(t * 3) * 0.25, codoD: -0.9 + Math.sin(t * 2.2) * 0.2, abreD: -0.2,
        cabezaX: Math.sin(t * 2) * 0.07, cabezaY: Math.sin(t * 0.6) * 0.2 })
      break
    case 'sentado':
      Object.assign(p, { cabezaY: Math.sin(t * 0.35) * 0.35, cabezaX: Math.sin(t * 0.5) * 0.05 })
      break
    case 'baila': {
      const r = t * estilo.ritmo
      const s = Math.sin(r)
      const rebote = Math.abs(s)
      if (estilo.paso === 1) {
        // Brazos al pecho y rodillas que se doblan al ritmo
        Object.assign(p, { brazoI: -0.9 + s * 0.4, brazoD: -0.9 - s * 0.4, codoI: -1.5, codoD: -1.5, abreI: 0.3, abreD: -0.3,
          piernaI: -rebote * 0.25, piernaD: -rebote * 0.25, rodillaI: rebote * 0.5, rodillaD: rebote * 0.5,
          alto: -rebote * 0.06, cabezaY: s * 0.25, inclina: 0.05 })
      } else if (estilo.paso === 2) {
        // Paso de un lado a otro: sube una rodilla y luego la otra, con los brazos bombeando
        const izq = Math.max(0, s)
        const der = Math.max(0, -s)
        Object.assign(p, { piernaI: -izq * 0.5, rodillaI: izq * 0.8, piernaD: -der * 0.5, rodillaD: der * 0.8,
          brazoI: -0.6 - der * 0.8, brazoD: -0.6 - izq * 0.8, codoI: -1.2, codoD: -1.2, abreI: 0.25, abreD: -0.25,
          alto: rebote * 0.05, cabezaY: Math.cos(r) * 0.2, cabezaX: -0.05 })
      } else if (estilo.paso === 3) {
        // Aplaude por encima de la cabeza
        const aplauso = Math.abs(Math.sin(r * 0.5))
        Object.assign(p, { brazoI: -2.7, brazoD: -2.7, codoI: -0.25, codoD: -0.25, abreI: 0.05 + aplauso * 0.35,
          abreD: -0.05 - aplauso * 0.35, alto: rebote * 0.07, cabezaY: Math.sin(r * 0.25) * 0.3,
          piernaI: s * 0.12, piernaD: -s * 0.12 })
      } else if (estilo.paso === 4) {
        // Robot urbano: bloques de brazos y hombros con pausas marcadas
        const bloque = Math.round(s * 2) / 2
        Object.assign(p, { brazoI: -1.05 + bloque * 0.35, brazoD: -1.05 - bloque * 0.35,
          codoI: -1.45, codoD: -1.45, abreI: 0.55 + bloque * 0.2, abreD: -0.55 + bloque * 0.2,
          tuerceI: bloque * 0.25, tuerceD: -bloque * 0.25, cabezaY: -bloque * 0.35,
          alto: 0.02 + Math.abs(bloque) * 0.035, piernaI: -rebote * 0.12, piernaD: rebote * 0.12 })
      } else if (estilo.paso === 5) {
        // Floss / tendencia: barrido alterno de brazos y cadera
        const barrido = Math.sin(r * 0.7)
        Object.assign(p, { brazoI: -1.05 + barrido * 0.45, brazoD: -1.05 - barrido * 0.45,
          codoI: -0.55, codoD: -0.55, abreI: 0.45 + barrido * 0.35, abreD: -0.45 + barrido * 0.35,
          tuerceI: barrido * 0.55, tuerceD: barrido * 0.55, giro: barrido * 0.15,
          cabezaY: barrido * 0.25, alto: rebote * 0.035, piernaI: barrido * 0.15, piernaD: -barrido * 0.15 })
      } else if (estilo.paso === 6) {
        // Disco: señalar al aire alternando los brazos
        const punto = Math.sin(r * 0.55)
        const izquierda = punto > 0
        Object.assign(p, { brazoI: izquierda ? -2.35 : -0.85, brazoD: izquierda ? -0.85 : -2.35,
          codoI: izquierda ? -0.3 : -0.8, codoD: izquierda ? -0.8 : -0.3, abreI: 0.25, abreD: -0.25,
          giro: punto * 0.2, cabezaY: punto * 0.3, cabezaX: -0.04,
          alto: rebote * 0.05, piernaI: s * 0.12, piernaD: -s * 0.12 })
      } else if (estilo.paso === 7) {
        // Running man: rodillas alternas y brazos en oposición
        const avance = Math.sin(r)
        const izquierda = Math.max(0, avance)
        const derecha = Math.max(0, -avance)
        Object.assign(p, { brazoI: -avance * 0.75, brazoD: avance * 0.75,
          codoI: -0.9, codoD: -0.9, abreI: 0.12, abreD: -0.12,
          piernaI: -izquierda * 0.55, rodillaI: izquierda * 0.9,
          piernaD: -derecha * 0.55, rodillaD: derecha * 0.9,
          alto: Math.abs(avance) * 0.04, cabezaX: -0.03, inclina: 0.05 })
      } else if (estilo.paso === 8) {
        // Salto de fiesta: pequeño rebote con brazos arriba
        const salto = Math.abs(Math.sin(r * 0.55))
        Object.assign(p, { brazoI: -2.55 + s * 0.3, brazoD: -2.55 - s * 0.3, codoI: -0.35, codoD: -0.35,
          abreI: 0.25, abreD: -0.25, alto: salto * 0.12, piernaI: -salto * 0.18, piernaD: -salto * 0.18,
          rodillaI: salto * 0.35, rodillaD: salto * 0.35, cabezaY: Math.sin(r * 0.5) * 0.25 })
      } else if (estilo.paso === 9) {
        // Shimmy: vibración de hombros y cintura, brazos semiflexionados
        const vibra = Math.sin(r * 4)
        Object.assign(p, { brazoI: -0.85 + vibra * 0.3, brazoD: -0.85 - vibra * 0.3,
          codoI: -1.15, codoD: -1.15, abreI: 0.35, abreD: -0.35,
          tuerceI: vibra * 0.25, tuerceD: -vibra * 0.25, giro: Math.sin(r * 2) * 0.14,
          cabezaY: vibra * 0.2, alto: Math.abs(vibra) * 0.03, piernaI: s * 0.1, piernaD: -s * 0.1 })
      } else {
        // Brazos arriba moviéndose, rebote al ritmo y cabeza que va y viene
        Object.assign(p, { brazoI: -2.6 + s * 0.35, brazoD: -2.6 - s * 0.35, codoI: -0.3, codoD: -0.3, abreI: 0.35,
          abreD: -0.35, alto: rebote * 0.08, cabezaY: Math.sin(t * 2.3) * 0.3, piernaI: s * 0.15, piernaD: -s * 0.15 })
      }
      break
    }
    case 'refri':
      // Abre la puerta con la mano derecha y se asoma
      Object.assign(p, { brazoD: -1.25, codoD: -0.25, abreD: -0.12, cabezaX: -0.08 + Math.sin(t * 0.8) * 0.04,
        cabezaY: Math.sin(t * 0.6) * 0.15, inclina: 0.06 })
      break
    case 'sirve': {
      // Frente a la cafetera, con la taza en la mano
      const mueve = Math.sin(t * 1.5) * 0.08
      Object.assign(p, { brazoI: -0.85, brazoD: -0.9 + mueve, codoI: -0.75, codoD: -0.8, abreI: 0.12, abreD: -0.12,
        cabezaX: 0.22, taza: true, inclina: 0.05 })
      break
    }
    case 'soda': {
      // Toma de la lata cada pocos segundos
      const ciclo = (t % 5) / 5
      const trago = ciclo > 0.65 ? Math.sin(((ciclo - 0.65) / 0.35) * Math.PI) : 0
      Object.assign(p, { brazoD: -0.45 - trago * 0.35, codoD: -1.0 - trago * 1.25, abreD: -0.12, cabezaX: -trago * 0.25,
        cabezaY: trago ? 0 : Math.sin(t * 0.5) * 0.3, lata: true, trago })
      break
    }
    case 'come': {
      // Plato en la mano izquierda y bocados con la derecha
      const ciclo = (t % 3.5) / 3.5
      const bocado = ciclo > 0.6 ? Math.sin(((ciclo - 0.6) / 0.4) * Math.PI) : 0
      Object.assign(p, { brazoI: -0.5, codoI: -1.0, abreI: 0.15, brazoD: -0.45 - bocado * 0.4, codoD: -1.0 - bocado * 1.2,
        abreD: -0.12, cabezaX: 0.12 - bocado * 0.12 + (bocado ? 0 : Math.sin(t * 9) * 0.02), plato: true, bocado: true })
      break
    }
    case 'sentado_mesa': {
      // A la mesa: con taza y platito, o con plato y bocados (según lo que pida el motor, o el estilo de cada quien)
      const comida = extra?.plato ?? (!extra?.taza && estilo.paso % 2 === 1)
      if (comida) {
        const ciclo = (t % 4.5) / 4.5
        const bocado = ciclo > 0.6 ? Math.sin(((ciclo - 0.6) / 0.4) * Math.PI) : 0
        Object.assign(p, { brazoI: -0.5, codoI: -0.95, abreI: 0.2, brazoD: -0.45 - bocado * 0.4,
          codoD: -1.0 - bocado * 1.2, abreD: -0.12, cabezaX: 0.15 - bocado * 0.15, cabezaY: Math.sin(t * 0.3) * 0.1,
          plato: true, bocado: true })
      } else {
        const ciclo = (t % 7) / 7
        const sorbo = ciclo > 0.72 ? Math.sin(((ciclo - 0.72) / 0.28) * Math.PI) : 0
        Object.assign(p, { brazoI: -0.5, codoI: -0.95, abreI: 0.25, brazoD: -0.5 - sorbo * 0.3,
          codoD: -0.95 - sorbo * 1.3, abreD: -0.15, cabezaX: -sorbo * 0.15 + (sorbo ? 0 : Math.sin(t * 0.5) * 0.05),
          cabezaY: sorbo ? 0 : Math.sin(t * 0.35) * 0.25, taza: true, platito: true, trago: sorbo })
      }
      break
    }
    case 'snack': {
      // De pie con la bolsa de papitas: una papita a la boca cada tres segundos
      Object.assign(p, { brazoI: -0.1, codoI: -1.3, abreI: 0.6, cabezaX: 0.08, cabezaY: Math.sin(t * 0.4) * 0.12,
        papitas: true })
      comePapita(p, t % 3)
      break
    }
    case 'telefono': {
      // Auricular en la mano izquierda junto a la oreja, cabeza ladeada; la derecha acompaña la plática
      const habla = Math.sin(t * 2.6)
      Object.assign(p, { brazoI: -2.0, codoI: -2.2, abreI: -0.4, tuerceI: 0.4, ladea: 0.22, auricular: true,
        cabezaX: 0.05, cabezaY: Math.sin(t * 0.5) * 0.12, brazoD: -0.5 + habla * 0.22,
        codoD: -1.05 + Math.sin(t * 1.9) * 0.3, abreD: -0.15 + Math.sin(t * 1.3) * 0.08 })
      break
    }
    case 'celular': {
      // De pie o sentado, con el teléfono en la mano derecha y la mirada en la pantalla; el pulgar recorre la lista.
      const scroll = Math.sin(t * 2.4) * 0.035
      Object.assign(p, { brazoD: -0.52 + scroll * 0.4, codoD: -1.28, abreD: -0.1, tuerceD: -0.2,
        brazoI: -0.24, codoI: -0.6, abreI: 0.06, cabezaX: 0.36 + scroll * 0.5,
        cabezaY: Math.sin(t * 0.3) * 0.04, inclina: 0.06, celular: true })
      break
    }
    case 'futbolito': {
      // Inclinado sobre la mesa, con las manos en las barras: muñecas que giran rápido y vaivén de un lado al otro
      const munieca = Math.sin(t * 9)
      const vaiven = Math.sin(t * 2.3)
      Object.assign(p, { inclina: 0.28, piernaI: -0.12, piernaD: 0.06, rodillaI: 0.25, rodillaD: 0.12, alto: -0.02,
        brazoI: -0.8 + munieca * 0.12, brazoD: -0.8 - munieca * 0.12, codoI: -0.5, codoD: -0.5,
        abreI: -0.1 + vaiven * 0.07, abreD: 0.1 + vaiven * 0.07, cabezaX: 0.2, cabezaY: Math.sin(t * 1.7) * 0.12,
        giro: vaiven * 0.06 })
      break
    }
    case 'pingpong': {
      // Golpes alternados: de derecha (brazo afuera) y de revés (brazo cruzado), con el torso acompañando
      const golpe = Math.sin(t * 4.5)
      Object.assign(p, { piernaI: -0.25, piernaD: 0.1, rodillaI: 0.4, rodillaD: 0.25, alto: -0.04, inclina: 0.15,
        giro: golpe * 0.3, brazoD: -0.95 - Math.abs(golpe) * 0.15, codoD: -0.8 + golpe * 0.3, abreD: golpe * 0.55,
        brazoI: -0.6, codoI: -0.9, abreI: 0.15, cabezaX: 0.05, cabezaY: -golpe * 0.25, paleta: true })
      break
    }
    case 'acaricia': {
      // Hincado junto a la mascota (rodilla derecha al piso): la mano llega unos 0.35 al frente y va y viene sobre
      // su lomo; la izquierda descansa en la rodilla.
      const caricia = Math.sin(t * 4)
      Object.assign(p, { piernaI: -1.0, rodillaI: 1.9, piernaD: -0.25, rodillaD: 1.82, alto: -0.25, inclina: 0.55,
        brazoD: -0.5 + caricia * 0.12, codoD: -0.15 - caricia * 0.05, abreD: -0.35, brazoI: -0.25, codoI: -0.9,
        abreI: 0.05, cabezaX: -0.2, cabezaY: -0.1 })
      break
    }
    case 'saluda': {
      // De pie, con el brazo derecho arriba moviendo la mano de un lado a otro
      const vaiven = Math.sin(t * 7)
      Object.assign(p, { brazoD: -2.75, codoD: -0.35 + vaiven * 0.1, abreD: 0.25 + vaiven * 0.3, cabezaY: -0.1,
        cabezaX: -0.05, ladea: vaiven * 0.04, alto: Math.abs(Math.sin(t * 3.5)) * 0.015 })
      break
    }
    case 'duerme':
      // Dormido en su asiento: cabeza caída, manos en el regazo y respiración lenta
      Object.assign(p, { brazoI: -0.3, brazoD: -0.3, codoI: -0.9, codoD: -0.9, cabezaX: 0.5 + Math.sin(t * 0.8) * 0.03,
        cabezaY: 0.25, inclina: 0.12 })
      p.alto += Math.sin(t * 0.9) * 0.015
      break
    case 'acostado':
      // En la cama: el cuerpo entero se gira en el Actor; aquí solo se relajan las extremidades.
      Object.assign(p, { brazoI: 0.08, brazoD: -0.08, codoI: -0.1, codoD: -0.1, cabezaX: 0, cabezaY: 0,
        inclina: 0, giro: 0, alto: 0 })
      p.alto += Math.sin(t * 0.8) * 0.01
      break
    case 'malabares': {
      // El payaso hace malabares: antebrazos al frente que suben y bajan alternados
      const m = Math.sin(t * 6)
      Object.assign(p, { brazoI: -0.75 + m * 0.18, brazoD: -0.75 - m * 0.18, codoI: -0.9, codoD: -0.9, abreI: 0.2,
        abreD: -0.2, cabezaX: -0.25, alto: Math.abs(Math.sin(t * 3)) * 0.03 })
      break
    }
    default:
      Object.assign(p, { cabezaY: Math.sin(t * 0.4) * 0.35, brazoI: 0.04 + Math.sin(t * 0.9) * 0.03,
        brazoD: 0.04 - Math.sin(t * 0.9) * 0.03 })
  }
  // El motor puede pedir un objeto aunque la pose no lo traiga
  if (extra) for (const objeto of OBJETOS) if (extra[objeto] === true) p[objeto] = true
  p.alto += respira
  return p
}

function acercar(obj, eje, meta, factor) {
  obj[eje] += (meta - obj[eje]) * factor
}

const PLATO = new CylinderGeometry(0.13, 0.1, 0.025, 14)
// Libro en formato vertical, no horizontal.
const LIBRO = new BoxGeometry(0.24, 0.32, 0.05)

// Temporales para nivelar lo que va en la mano (se reutilizan en cada cuadro, sin crear objetos)
const CADENA = new Quaternion()
const INCLINA = new Quaternion()
const ANGULOS = new Euler()

// Mantiene derecho (boca arriba) lo que lleva la mano aunque el brazo gire, y lo inclina hacia la boca al tomar.
// «lado» es 1 en la mano derecha y -1 en la izquierda.
function nivelar(nivel, torso, brazo, codo, trago, lado) {
  CADENA.copy(torso.quaternion).multiply(brazo.quaternion).multiply(codo.quaternion).invert()
  INCLINA.setFromEuler(ANGULOS.set(-trago * 1.1, 0, lado * trago * 0.6))
  nivel.quaternion.copy(CADENA).multiply(INCLINA)
}

// Aspectos especiales para personajes que no son integrantes
const APARIENCIA_RECEPCION = { piel: '#E8B98C', cabello: '#4A2E25', peinado: 'chongo', lentes: false }
const SACO = '#2B3550'
const TIBURON = '#4F7C9E'
const TIBURON_OSCURO = '#2F5068'
const PANZA = '#EEF2F5'
const DINO = '#2FBF71'
const DINO_OSCURO = '#1F7A4D'
const DINO_CLARO = '#A8E063'
const DINO_MORADO = '#6C4AA8'

function aparienciaDe(apariencia, aspecto) {
  if (aspecto === 'recepcionista') {
    return { ...APARIENCIA_RECEPCION, ...apariencia, camisa: SACO, pantalon: '#3A3F4F' }
  }
  if (aspecto === 'tiburon') {
    return { piel: '#E8B98C', ...apariencia, camisa: TIBURON, pantalon: TIBURON, mano: TIBURON_OSCURO,
      zapato: TIBURON_OSCURO, lentes: false }
  }
  if (aspecto === 'dinosaurio') {
    return { piel: '#D8F3B5', ...apariencia, camisa: DINO, pantalon: DINO_OSCURO, mano: DINO_OSCURO,
      zapato: DINO_OSCURO, lentes: false }
  }
  return apariencia
}

// Prendas: la base del torso cambia de forma y detalles, no solo de color.
function Prenda({ a, prenda }) {
  const color = a.camisa
  if (prenda === 'sudadera') {
    return (
      <>
        <Bloque tam={[0.3, 0.13, 0.06]} pos={[0, 0.57, -0.11]} color={color} suave />
        <Bloque tam={[0.23, 0.02, 0.02]} pos={[0, 0.5, 0.14]} color={color} />
        <Bloque tam={[0.2, 0.13, 0.02]} pos={[0, 0.18, 0.145]} color={color} />
        <Bloque tam={[0.025, 0.17, 0.015]} pos={[-0.045, 0.33, 0.15]} color="#E8E2D8" />
        <Bloque tam={[0.025, 0.17, 0.015]} pos={[0.045, 0.33, 0.15]} color="#E8E2D8" />
      </>
    )
  }
  if (prenda === 'playera') {
    return <Bloque tam={[0.18, 0.035, 0.02]} pos={[0, 0.51, 0.135]} color={color} recto />
  }
  return (
    <>
      <Bloque tam={[0.14, 0.055, 0.025]} pos={[-0.09, 0.52, 0.14]} color={color} rot={[0, 0, -0.3]} />
      <Bloque tam={[0.14, 0.055, 0.025]} pos={[0.09, 0.52, 0.14]} color={color} rot={[0, 0, 0.3]} />
      <Bloque tam={[0.018, 0.32, 0.018]} pos={[0, 0.32, 0.145]} color="#E8E2D8" />
      {[0.44, 0.34, 0.24].map((y) => <Bloque key={y} tam={[0.035, 0.025, 0.022]} pos={[0, y, 0.152]} color="#3A3F52" recto />)}
      {prenda === 'polo' && <Bloque tam={[0.12, 0.04, 0.02]} pos={[0, 0.5, 0.148]} color={color} />}
    </>
  )
}

// Los lentes tienen estilos; «lentes» viejo se normaliza a cuadrados.
const ARO_LENTE = new TorusGeometry(0.055, 0.008, 6, 14)
function Gafas({ estilo }) {
  if (estilo === 'ninguno') return null
  if (estilo === 'redondos') {
    return (
      <>
        <mesh geometry={ARO_LENTE} material={material('#3A3F52')} position={[-0.085, 0.21, 0.183]} />
        <mesh geometry={ARO_LENTE} material={material('#3A3F52')} position={[0.085, 0.21, 0.183]} />
        <Bloque tam={[0.035, 0.012, 0.015]} pos={[0, 0.22, 0.183]} color="#3A3F52" recto />
      </>
    )
  }
  if (estilo === 'sol') {
    return (
      <>
        <Bloque tam={[0.14, 0.095, 0.018]} pos={[-0.085, 0.22, 0.183]} color="#20242C" />
        <Bloque tam={[0.14, 0.095, 0.018]} pos={[0.085, 0.22, 0.183]} color="#20242C" />
        <Bloque tam={[0.04, 0.012, 0.016]} pos={[0, 0.22, 0.184]} color="#3A3F52" recto />
      </>
    )
  }
  if (estilo === 'deportivos') {
    return (
      <>
        <Bloque tam={[0.3, 0.075, 0.018]} pos={[0, 0.22, 0.183]} color="#20242C" />
        <Bloque tam={[0.34, 0.018, 0.016]} pos={[0, 0.26, 0.184]} color="#3A3F52" recto />
      </>
    )
  }
  if (estilo === 'armazon') {
    return (
      <>
        {[-0.085, 0.085].map((x) => (
          <group key={x}>
            <Bloque tam={[0.13, 0.008, 0.012]} pos={[x, 0.26, 0.183]} color="#3A3F52" recto />
            <Bloque tam={[0.13, 0.008, 0.012]} pos={[x, 0.16, 0.183]} color="#3A3F52" recto />
            <Bloque tam={[0.008, 0.1, 0.012]} pos={[x - 0.061, 0.21, 0.183]} color="#3A3F52" recto />
            <Bloque tam={[0.008, 0.1, 0.012]} pos={[x + 0.061, 0.21, 0.183]} color="#3A3F52" recto />
          </group>
        ))}
        <Bloque tam={[0.035, 0.008, 0.012]} pos={[0, 0.22, 0.183]} color="#3A3F52" recto />
      </>
    )
  }
  return (
    <>
      <Bloque tam={[0.13, 0.1, 0.015]} pos={[-0.085, 0.22, 0.183]} color="#3A3F52" />
      <Bloque tam={[0.13, 0.1, 0.015]} pos={[0.085, 0.22, 0.183]} color="#3A3F52" />
    </>
  )
}

// «leer» devuelve la posición vigente del motor (postura y asiento); se consulta en cada cuadro, sin redibujar React.
// «estilo» da el ritmo y el paso de baile de cada quien; «adornos» se dibujan en la cabeza (la nariz del payaso).
// «lleva» ('papitas' | 'lata') es lo que trae en la mano izquierda, también al caminar; «aspecto» ('recepcionista' |
// 'tiburon') viste a los personajes que no son integrantes.
export function Persona({ apariencia, leer, desfase = 0, estilo = ESTILO_BASE, adornos = null, lleva = null, aspecto,
  children }) {
  const nodos = useRef({})
  const fijar = (nombre) => (nodo) => { nodos.current[nombre] = nodo }
  const a = normalizarApariencia(aparienciaDe(apariencia, aspecto))
  const tiburon = aspecto === 'tiburon'
  const dinosaurio = aspecto === 'dinosaurio'
  const prenda = a.prenda ?? 'camisa'
  const tipoPantalon = a.tipo_pantalon ?? 'largo'
  const estiloLentes = a.estilo_lentes ?? (a.lentes ? 'cuadrados' : 'ninguno')
  const accesorios = a.accesorios ?? []
  const conAccesorios = !tiburon && !dinosaurio && aspecto !== 'recepcionista'
  const cabeza = accesorios.find((a) => ['audifonos', 'gorra', 'navidad', 'cumpleanos', 'chistoso'].includes(a))

  useFrame(({ clock }, delta) => {
    const n = nodos.current
    if (!n.cuerpo) return
    const actual = leer()
    const pose = actual?.pose ?? 'pie'
    const t = clock.elapsedTime + desfase
    // Mientras baila rota entre los 10 pasos cada 22–40 s, con un desfase propio por monito.
    const periodoBaile = 22 + (Math.floor(Math.abs(desfase) * 11) % 19)
    const estiloBaile = pose === 'baila'
      ? { ...estilo, paso: (estilo.paso + Math.floor(t / periodoBaile)) % 10 }
      : estilo
    const p = objetivo(pose, t, actual?.asiento, estiloBaile, actual)
    const mirandoCelularAhora = Boolean(actual?.celular) && pose === 'camina'
    if (mirandoCelularAhora) mirandoCelular(p, t)
    const carga = lleva ?? actual?.lleva
    if (carga && !mirandoCelularAhora) llevar(p, carga, pose, t)
    const transicionando = Boolean(actual?.transicion) && performance.now() < actual.transicion.hasta
    // Sentarse/levantarse y acostarse/despertar necesitan más tiempo que un cambio de mirada.
    const f = Math.min(1, delta * (transicionando ? 6 : 10))
    const escalaCuerpo = pose === 'acostado' ? 0.88 : 1
    acercar(n.cuerpo.position, 'y', p.alto, pose === 'camina' ? 1 : f)
    acercar(n.cuerpo.rotation, 'x', pose === 'acostado' ? -Math.PI / 2 : 0, f)
    acercar(n.cuerpo.rotation, 'z', 0, f)
    acercar(n.cuerpo.scale, 'x', escalaCuerpo, f)
    acercar(n.cuerpo.scale, 'y', escalaCuerpo, f)
    acercar(n.cuerpo.scale, 'z', escalaCuerpo, f)
    acercar(n.torso.rotation, 'x', p.inclina, f)
    acercar(n.torso.rotation, 'y', p.giro, f)
    acercar(n.cabeza.rotation, 'x', p.cabezaX, f)
    acercar(n.cabeza.rotation, 'y', p.cabezaY, f)
    acercar(n.cabeza.rotation, 'z', p.ladea, f)
    for (const lado of ['I', 'D']) {
      acercar(n[`pierna${lado}`].rotation, 'x', p[`pierna${lado}`], f)
      acercar(n[`pierna${lado}`].rotation, 'z', p[`separaPierna${lado}`], f)
      acercar(n[`rodilla${lado}`].rotation, 'x', p[`rodilla${lado}`], f)
      acercar(n[`brazo${lado}`].rotation, 'x', p[`brazo${lado}`], f)
      acercar(n[`brazo${lado}`].rotation, 'y', p[`tuerce${lado}`], f)
      acercar(n[`brazo${lado}`].rotation, 'z', p[`abre${lado}`], f)
      acercar(n[`codo${lado}`].rotation, 'x', p[`codo${lado}`], f)
    }
    for (const objeto of OBJETOS) if (n[objeto]) n[objeto].visible = p[objeto]
    if (n.ojos) n.ojos.visible = pose !== 'duerme' && pose !== 'acostado'
    if (n.ojosCerrados) n.ojosCerrados.visible = pose === 'duerme' || pose === 'acostado'
    nivelar(n.nivelD, n.torso, n.brazoD, n.codoD, p.trago, 1)
    nivelar(n.nivelI, n.torso, n.brazoI, n.codoI, p.tragoI, -1)
    if (n.cola) n.cola.rotation.y = Math.sin(t * (pose === 'baila' ? estilo.ritmo : 2)) * 0.35
  })

  const pierna = (lado, x) => (
    <group ref={fijar(`pierna${lado}`)} position={[x, CADERA, 0]}>
      <Bloque tam={[0.17, 0.32, 0.19]} pos={[0, -0.16, 0]} color={a.pantalon} />
      <group ref={fijar(`rodilla${lado}`)} position={[0, -0.32, 0]}>
        <Bloque tam={[0.16, 0.24, 0.18]} pos={[0, -0.12, 0]} color={tipoPantalon === 'short' ? a.piel : a.pantalon} />
        <Bloque tam={[0.17, 0.06, 0.25]} pos={[0, -0.25, 0.03]} color={a.zapato ?? ZAPATO} />
      </group>
    </group>
  )
  const brazo = (lado, x) => (
    <group ref={fijar(`brazo${lado}`)} position={[x, 1.12, 0]}>
      <Bloque tam={[0.13, 0.28, 0.15]} pos={[0, -0.13, 0]} color={a.camisa} />
      {tiburon && (
        // Aleta pectoral del disfraz, hacia afuera del brazo
        <Bloque tam={[0.05, 0.14, 0.1]} pos={[lado === 'D' ? 0.08 : -0.08, -0.1, -0.03]} color={TIBURON_OSCURO}
          rot={[0.5, 0, lado === 'D' ? 0.4 : -0.4]} />
      )}
      {dinosaurio && (
        <Bloque tam={[0.055, 0.13, 0.09]} pos={[lado === 'D' ? 0.08 : -0.08, -0.1, -0.03]} color={DINO_CLARO}
          rot={[0.45, 0, lado === 'D' ? 0.4 : -0.4]} />
      )}
      <group ref={fijar(`codo${lado}`)} position={[0, -0.27, 0]}>
        <Bloque tam={[0.12, 0.24, 0.13]} pos={[0, -0.12, 0]} color={prenda === 'sudadera' || prenda === 'camisa' ? a.camisa : (a.mano ?? a.piel)} />
        {/* Lo que va derecho en la mano (nivelado en cada cuadro) */}
        <group ref={fijar(`nivel${lado}`)} position={[0, -0.22, 0]}>
          {lado === 'D' ? (
            <>
              <group position={[-0.035, -0.04, 0.06]}>
                <Taza ref={fijar('taza')} asa={1} />
                <Lata ref={fijar('lata')} />
              </group>
              <group position={[-0.02, -0.01, 0.07]}>
                <Papita ref={fijar('papita')} />
              </group>
              <group position={[-0.012, -0.02, 0.085]} rotation-y={Math.PI}>
                <Celular ref={fijar('celular')} />
              </group>
            </>
          ) : (
            <>
              <group position={[0.035, -0.04, 0.06]}>
                <Lata ref={fijar('lataI')} color="#2F9E6B" />
              </group>
              <group position={[0.04, -0.09, 0.03]}>
                <Papitas ref={fijar('papitas')} />
              </group>
              <group position={[0.03, -0.03, 0.1]}>
                <Platito ref={fijar('platito')} />
              </group>
              <mesh ref={fijar('plato')} geometry={PLATO} material={material('#F4F4F6')} position={[0.03, -0.03, 0.1]}
                scale={ESCALA_PROP} visible={false} castShadow />
              {/* Auricular sobre la mejilla: audífono en la oreja y bocina hacia la boca */}
              <group position={[0.04, -0.06, 0.07]} rotation={[-0.9, Math.PI / 2, 0]}>
                <Auricular ref={fijar('auricular')} />
              </group>
            </>
          )}
        </group>
        {lado === 'D' && (
          <>
            <mesh ref={fijar('bocado')} geometry={CAJA} material={material('#C98A3E')} position={[0, -0.25, 0.08]}
              scale={[0.07 * ESCALA_PROP, 0.05 * ESCALA_PROP, 0.07 * ESCALA_PROP]} visible={false} />
            <group position={[0, -0.24, 0.02]}>
              <Paleta ref={fijar('paleta')} />
            </group>
          </>
        )}
      </group>
    </group>
  )

  return (
    <group scale={ESCALA_PERSONA}>
    <group ref={fijar('cuerpo')}>
      {pierna('I', -0.11)}
      {pierna('D', 0.11)}
      <group ref={fijar('torso')} position={[0, CADERA, 0]}>
        <Bloque tam={[0.46, 0.56, 0.26]} pos={[0, 0.29, 0]} color={a.camisa} />
        <Bloque tam={[0.47, 0.06, 0.27]} pos={[0, 0.02, 0]} color={a.pantalon} />
        {!tiburon && !dinosaurio && <Prenda a={a} prenda={prenda} />}
        {conAccesorios && accesorios.includes('bufanda') && <Bufanda />}
        {conAccesorios && accesorios.includes('mochila') && <Mochila />}
        {aspecto === 'recepcionista' && <Saco />}
        {tiburon && <CuerpoTiburon fijar={fijar} />}
        {dinosaurio && <CuerpoDino fijar={fijar} />}
        <group position={[0, -CADERA, 0]}>
          {brazo('I', -0.3)}
          {brazo('D', 0.3)}
          <mesh ref={fijar('libro')} geometry={LIBRO} material={material('#B97612')} position={[0, 0.85, 0.34]}
            scale={1} rotation-x={0} visible={false} castShadow />
          <group ref={fijar('cabeza')} position={[0, 1.17, 0]}>
          {/* Estilo chibi: la cabeza (con cara, cabello y accesorios) es más grande que el cuerpo */}
          <group scale={CABEZA_CHIBI}>
            <Bloque tam={[0.4, 0.38, 0.36]} pos={[0, 0.2, 0]} color={a.piel} suave />
            {/* Orejas */}
            <Bloque tam={[0.045, 0.08, 0.06]} pos={[-0.2, 0.17, 0]} color={a.piel} suave />
            <Bloque tam={[0.045, 0.08, 0.06]} pos={[0.2, 0.17, 0]} color={a.piel} suave />
            {/* Ojos grandes con un brillo blanco; al dormir se cambian por párpados cerrados */}
            <group ref={fijar('ojos')}>
              <Bloque tam={[0.06, 0.085, 0.02]} pos={[-0.085, 0.21, 0.171]} color={OJOS} />
              <Bloque tam={[0.06, 0.085, 0.02]} pos={[0.085, 0.21, 0.171]} color={OJOS} />
              <Bloque tam={[0.02, 0.022, 0.01]} pos={[-0.073, 0.232, 0.182]} color="#FFFFFF" recto />
              <Bloque tam={[0.02, 0.022, 0.01]} pos={[0.097, 0.232, 0.182]} color="#FFFFFF" recto />
            </group>
            <group ref={fijar('ojosCerrados')} visible={false}>
              <Bloque tam={[0.075, 0.014, 0.02]} pos={[-0.085, 0.21, 0.172]} color={OJOS} />
              <Bloque tam={[0.075, 0.014, 0.02]} pos={[0.085, 0.21, 0.172]} color={OJOS} />
            </group>
            {/* Mejillas y sonrisa */}
            <Bloque tam={[0.05, 0.025, 0.01]} pos={[-0.125, 0.15, 0.172]} color="#F2A3A0" recto />
            <Bloque tam={[0.05, 0.025, 0.01]} pos={[0.125, 0.15, 0.172]} color="#F2A3A0" recto />
            <Bloque tam={[0.07, 0.018, 0.02]} pos={[0, 0.125, 0.171]} color="#B5655A" />
            {!tiburon && !dinosaurio && <Gafas estilo={estiloLentes} />}
            {tiburon ? <Capucha /> : dinosaurio ? <CapuchaDino /> : <Cabello peinado={a.peinado} color={a.cabello} />}
            {conAccesorios && cabeza === 'audifonos' && <Audifonos />}
            {conAccesorios && cabeza === 'gorra' && <Gorra color={a.camisa} />}
            {conAccesorios && cabeza === 'navidad' && <GorroNavidad />}
            {conAccesorios && cabeza === 'cumpleanos' && <GorroCumple />}
            {conAccesorios && cabeza === 'chistoso' && <GorroChistoso />}
            {aspecto === 'recepcionista' && a.diadema !== false && <Diadema />}
            {adornos}
          </group>
          </group>
        </group>
      </group>
      {children}
    </group>
    </group>
  )
}

// Recepcionista: saco oscuro con solapas sobre una blusa clara y un botón
function Saco() {
  return (
    <>
      <Bloque tam={[0.16, 0.3, 0.02]} pos={[0, 0.41, 0.131]} color="#F4F1EA" />
      <Bloque tam={[0.06, 0.3, 0.025]} pos={[-0.075, 0.4, 0.134]} color="#1F2740" rot={[0, 0, -0.25]} />
      <Bloque tam={[0.06, 0.3, 0.025]} pos={[0.075, 0.4, 0.134]} color="#1F2740" rot={[0, 0, 0.25]} />
      <Bloque tam={[0.1, 0.04, 0.03]} pos={[0, 0.54, 0.12]} color="#F4F1EA" />
      <Bloque tam={[0.03, 0.03, 0.02]} pos={[0, 0.2, 0.135]} color="#C9A44C" />
    </>
  )
}

// Diadema de auriculares con micrófono, para la recepción
function Diadema() {
  return (
    <>
      <Bloque tam={[0.44, 0.03, 0.05]} pos={[0, 0.48, 0]} color="#2E3140" />
      <Bloque tam={[0.03, 0.2, 0.05]} pos={[-0.215, 0.37, 0]} color="#2E3140" />
      <Bloque tam={[0.03, 0.2, 0.05]} pos={[0.215, 0.37, 0]} color="#2E3140" />
      <Bloque tam={[0.04, 0.1, 0.1]} pos={[-0.215, 0.24, 0]} color="#3A3F4D" />
      <Bloque tam={[0.04, 0.1, 0.1]} pos={[0.215, 0.24, 0]} color="#3A3F4D" />
      <Bloque tam={[0.02, 0.02, 0.16]} pos={[-0.205, 0.17, 0.09]} color="#2E3140" rot={[0, 0.35, 0]} />
      <Bloque tam={[0.04, 0.03, 0.03]} pos={[-0.165, 0.15, 0.17]} color="#E5484D" />
    </>
  )
}

// Disfraz de tiburón: panza blanca, cola que se menea (más al bailar)
function CuerpoTiburon({ fijar }) {
  return (
    <>
      <Bloque tam={[0.32, 0.44, 0.02]} pos={[0, 0.26, 0.131]} color={PANZA} />
      <group ref={fijar('cola')} position={[0, 0.06, -0.13]}>
        <Bloque tam={[0.16, 0.14, 0.18]} pos={[0, 0, -0.08]} color={TIBURON} />
        <Bloque tam={[0.1, 0.1, 0.14]} pos={[0, 0.02, -0.22]} color={TIBURON} />
        <Bloque tam={[0.05, 0.22, 0.08]} pos={[0, 0.12, -0.3]} color={TIBURON_OSCURO} rot={[-0.5, 0, 0]} />
        <Bloque tam={[0.05, 0.14, 0.07]} pos={[0, -0.06, -0.29]} color={TIBURON_OSCURO} rot={[0.6, 0, 0]} />
      </group>
    </>
  )
}

// Botarga de dinosaurio: panza clara, cola y púas propias (no comparte el traje del tiburón).
function CuerpoDino({ fijar }) {
  return (
    <>
      <Bloque tam={[0.32, 0.44, 0.02]} pos={[0, 0.26, 0.131]} color={DINO_CLARO} />
      <group ref={fijar('cola')} position={[0, 0.06, -0.13]}>
        <Bloque tam={[0.16, 0.14, 0.2]} pos={[0, 0, -0.08]} color={DINO} suave />
        <Bloque tam={[0.1, 0.1, 0.16]} pos={[0, 0.02, -0.23]} color={DINO} suave />
        <Bloque tam={[0.06, 0.2, 0.1]} pos={[0, 0.13, -0.31]} color={DINO_MORADO} rot={[-0.5, 0, 0]} />
      </group>
      {[-0.12, 0, 0.12].map((x) => (
        <Bloque key={x} tam={[0.07, 0.12, 0.06]} pos={[x, 0.56, -0.08]} color={DINO_MORADO}
          rot={[0.1, 0, 0]} />
      ))}
    </>
  )
}

// Capucha de dinosaurio: hocico, ojos laterales y púas; colores exclusivos del dino.
function CapuchaDino() {
  return (
    <>
      <Bloque tam={[0.5, 0.14, 0.5]} pos={[0, 0.44, 0]} color={DINO} suave />
      <Bloque tam={[0.06, 0.44, 0.44]} pos={[-0.22, 0.21, 0]} color={DINO} suave />
      <Bloque tam={[0.06, 0.44, 0.44]} pos={[0.22, 0.21, 0]} color={DINO} suave />
      <Bloque tam={[0.5, 0.48, 0.06]} pos={[0, 0.22, -0.2]} color={DINO} suave />
      <Bloque tam={[0.34, 0.15, 0.22]} pos={[0, 0.31, 0.25]} color={DINO_CLARO} suave />
      <Bloque tam={[0.38, 0.05, 0.24]} pos={[0, 0.23, 0.25]} color={DINO_OSCURO} />
      <Bloque tam={[0.02, 0.035, 0.03]} pos={[-0.12, 0.27, 0.36]} color={DINO_OSCURO} />
      <Bloque tam={[0.02, 0.035, 0.03]} pos={[0.12, 0.27, 0.36]} color={DINO_OSCURO} />
      <Bloque tam={[0.025, 0.06, 0.06]} pos={[-0.255, 0.4, 0.17]} color="#20242C" />
      <Bloque tam={[0.025, 0.06, 0.06]} pos={[0.255, 0.4, 0.17]} color="#20242C" />
      {[-0.14, 0, 0.14].map((x) => (
        <Bloque key={x} tam={[0.07, 0.16, 0.08]} pos={[x, 0.56, -0.08]} color={DINO_MORADO} rot={[-0.4, 0, 0]} />
      ))}
    </>
  )
}

// Capucha de tiburón: la cara del monito asoma por la boca, con dientes arriba y abajo y ojitos a los lados
const DIENTES = [-0.14, -0.07, 0, 0.07, 0.14]
function Capucha() {
  return (
    <>
      <Bloque tam={[0.5, 0.13, 0.52]} pos={[0, 0.445, 0.03]} color={TIBURON} />
      <Bloque tam={[0.42, 0.08, 0.14]} pos={[0, 0.47, 0.27]} color={TIBURON} />
      <Bloque tam={[0.06, 0.46, 0.46]} pos={[-0.22, 0.2, 0.01]} color={TIBURON} />
      <Bloque tam={[0.06, 0.46, 0.46]} pos={[0.22, 0.2, 0.01]} color={TIBURON} />
      <Bloque tam={[0.5, 0.5, 0.06]} pos={[0, 0.22, -0.2]} color={TIBURON} />
      <Bloque tam={[0.5, 0.08, 0.38]} pos={[0, 0.0, 0.05]} color={PANZA} />
      {/* Encía alrededor de la cara */}
      <Bloque tam={[0.4, 0.025, 0.04]} pos={[0, 0.375, 0.215]} color="#C0485A" />
      <Bloque tam={[0.4, 0.025, 0.04]} pos={[0, 0.045, 0.215]} color="#C0485A" />
      {DIENTES.map((x) => (
        <Bloque key={`a${x}`} tam={[0.04, 0.04, 0.02]} pos={[x, 0.355, 0.225]} color="#FFFFFF" rot={[0, 0, Math.PI / 4]} />
      ))}
      {DIENTES.map((x) => (
        <Bloque key={`b${x}`} tam={[0.04, 0.04, 0.02]} pos={[x, 0.065, 0.225]} color="#FFFFFF" rot={[0, 0, Math.PI / 4]} />
      ))}
      <Bloque tam={[0.02, 0.05, 0.05]} pos={[-0.255, 0.4, 0.17]} color={OJOS} />
      <Bloque tam={[0.02, 0.05, 0.05]} pos={[0.255, 0.4, 0.17]} color={OJOS} />
      {/* Aleta dorsal sobre la capucha */}
      <Bloque tam={[0.05, 0.16, 0.2]} pos={[0, 0.56, -0.04]} color={TIBURON_OSCURO} rot={[-0.5, 0, 0]} />
      <Bloque tam={[0.05, 0.1, 0.1]} pos={[0, 0.65, -0.1]} color={TIBURON_OSCURO} rot={[-0.8, 0, 0]} />
    </>
  )
}

function Cabello({ peinado, color }) {
  // Casco de cabello redondeado sobre la cabeza chibi (deja libre la frente y los ojos) y nuca que cubre la parte de atrás
  const tapa = peinado === 'rapado'
    ? <Bloque tam={[0.41, 0.12, 0.37]} pos={[0, 0.36, 0]} color={color} suave />
    : <Bloque tam={[0.43, 0.2, 0.39]} pos={[0, 0.36, -0.005]} color={color} suave />
  const nuca = <Bloque tam={[0.41, 0.26, 0.14]} pos={[0, 0.25, -0.13]} color={color} suave />
  switch (peinado) {
    case 'rapado':
      return tapa
    case 'pelon':
      return null
    case 'flequillo':
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.34, 0.07, 0.08]} pos={[0, 0.4, 0.17]} color={color} suave />
        </>
      )
    case 'afro':
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.5, 0.24, 0.4]} pos={[0, 0.4, -0.02]} color={color} suave />
          <Bloque tam={[0.1, 0.28, 0.14]} pos={[-0.24, 0.32, -0.02]} color={color} suave />
          <Bloque tam={[0.1, 0.28, 0.14]} pos={[0.24, 0.32, -0.02]} color={color} suave />
        </>
      )
    case 'trenzas':
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.08, 0.34, 0.1]} pos={[-0.21, 0.16, -0.06]} color={color} suave />
          <Bloque tam={[0.08, 0.34, 0.1]} pos={[0.21, 0.16, -0.06]} color={color} suave />
        </>
      )
    case 'largo':
      return (
        <>
          {tapa}
          <Bloque tam={[0.42, 0.46, 0.08]} pos={[0, 0.18, -0.17]} color={color} suave />
          <Bloque tam={[0.05, 0.32, 0.3]} pos={[-0.2, 0.24, -0.02]} color={color} suave />
          <Bloque tam={[0.05, 0.32, 0.3]} pos={[0.2, 0.24, -0.02]} color={color} suave />
        </>
      )
    case 'chongo':
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.17, 0.15, 0.15]} pos={[0, 0.5, -0.1]} color={color} suave />
        </>
      )
    case 'cola':
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.1, 0.28, 0.1]} pos={[0, 0.16, -0.22]} color={color} rot={[0.25, 0, 0]} suave />
        </>
      )
    default:
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.38, 0.06, 0.06]} pos={[0, 0.37, 0.16]} color={color} suave />
        </>
      )
  }
}

// Mascota de cuatro patas: mueve las patas al caminar y la cola todo el tiempo. Dormida se echa (patas estiradas y
// cabeza abajo); feliz (cuando la acarician) mueve la cola más rápido y levanta la cabeza.
export function Mascota({ color, especie, leer, desfase = 0, children }) {
  const cuerpo = useRef()
  const patas = [useRef(), useRef(), useRef(), useRef()]
  const cola = useRef()
  const cabeza = useRef()
  const ojos = useRef()
  const ojosCerrados = useRef()
  const perro = especie === 'perro'
  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime + desfase
    const f = Math.min(1, delta * 10)
    const pose = leer()?.pose
    const camina = pose === 'camina'
    const dormida = pose === 'duerme'
    const feliz = pose === 'feliz'
    patas.forEach((pata, i) => {
      if (!pata.current) return
      let meta = camina ? Math.sin(t * 6 + (i % 2 === 0 ? 0 : Math.PI) + (i > 1 ? Math.PI : 0)) * 0.55 : 0
      if (dormida) meta = i < 2 ? -1.3 : 1.3
      acercar(pata.current.rotation, 'x', meta, f)
    })
    if (cuerpo.current) acercar(cuerpo.current.position, 'y', dormida ? -0.17 : 0, f)
    if (cola.current) {
      const rapidez = feliz ? (perro ? 18 : 7) : perro ? 10 : 2.5
      const amplitud = dormida ? 0.05 : feliz ? 0.7 : perro ? 0.5 : 0.3
      cola.current.rotation.z = Math.sin(t * rapidez) * amplitud
    }
    if (cabeza.current) {
      const giro = camina || dormida ? 0 : feliz ? Math.sin(t * 2) * 0.15 : Math.sin(t * 0.5) * 0.4
      acercar(cabeza.current.rotation, 'y', giro, f)
      acercar(cabeza.current.rotation, 'x', dormida ? 0.4 : feliz ? -0.25 : 0, f)
    }
    if (ojos.current) ojos.current.visible = !dormida
    if (ojosCerrados.current) ojosCerrados.current.visible = dormida
  })
  const oscuro = '#2A2230'
  return (
    <group ref={cuerpo}>
      <Bloque tam={[0.3, 0.24, 0.52]} pos={[0, 0.34, 0]} color={color} />
      <group ref={cabeza} position={[0, 0.48, 0.3]}>
        <Bloque tam={[0.26, 0.24, 0.24]} pos={[0, 0, 0.04]} color={color} />
        <group ref={ojos}>
          <Bloque tam={[0.04, 0.05, 0.02]} pos={[-0.06, 0.03, 0.17]} color={oscuro} />
          <Bloque tam={[0.04, 0.05, 0.02]} pos={[0.06, 0.03, 0.17]} color={oscuro} />
        </group>
        <group ref={ojosCerrados} visible={false}>
          <Bloque tam={[0.05, 0.012, 0.02]} pos={[-0.06, 0.03, 0.18]} color={oscuro} />
          <Bloque tam={[0.05, 0.012, 0.02]} pos={[0.06, 0.03, 0.18]} color={oscuro} />
        </group>
        <Bloque tam={[0.05, 0.04, 0.03]} pos={[0, -0.04, 0.18]} color={oscuro} />
        <Bloque tam={[0.07, perro ? 0.12 : 0.1, 0.05]} pos={[-0.09, 0.15, 0]} color={color} rot={perro ? [0, 0, 0.4] : [0, 0, 0]} />
        <Bloque tam={[0.07, perro ? 0.12 : 0.1, 0.05]} pos={[0.09, 0.15, 0]} color={color} rot={perro ? [0, 0, -0.4] : [0, 0, 0]} />
      </group>
      {[[-0.1, 0.18], [0.1, 0.18], [-0.1, -0.18], [0.1, -0.18]].map(([x, z], i) => (
        <group key={i} ref={patas[i]} position={[x, 0.24, z]}>
          <Bloque tam={[0.08, 0.24, 0.08]} pos={[0, -0.12, 0]} color={color} />
        </group>
      ))}
      <group ref={cola} position={[0, 0.42, -0.26]}>
        <Bloque tam={[0.06, perro ? 0.2 : 0.3, 0.06]} pos={[0, perro ? 0.1 : 0.15, -0.02]} color={color} rot={[-0.5, 0, 0]} />
      </group>
      {children}
    </group>
  )
}
