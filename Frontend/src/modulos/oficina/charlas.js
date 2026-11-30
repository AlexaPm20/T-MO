// Lógica pura de las conversaciones de la oficina: quién puede charlar con quién, cómo se forman los grupos y cómo
// avanzan los turnos. No usa React, ni temporizadores por agente, ni el backend: el motor la llama en cada cuadro.
import { CHARLA_IA, CONVERSACIONES } from './datos.js'

// Posturas en las que alguien puede echarse una plática sin dejar lo que está haciendo. Caminar, jugar, dormir o
// usar una máquina quedan fuera a propósito. En la fiesta se sigue bailando mientras se charla, así que «baila»
// también cuenta.
export const POSES_SOCIALES = new Set([
  'platica', 'pie', 'sentado', 'sentado_mesa', 'cafe', 'come', 'lee', 'snack', 'soda', 'baila',
])

// Posturas que de verdad se apoyan en un asiento. Las de pie no se sientan aunque la posición conserve la altura
// de un asiento anterior (por ejemplo, al pasar de una silla a un grupo del piso): así una charla en el piso
// siempre se ve de pie.
const POSES_CON_ASIENTO = new Set([
  'sentado', 'sentado_mesa', 'teclea', 'cafe', 'come', 'lee', 'duerme', 'telefono', 'celular',
])

export function estaSentado(pose, asiento) {
  return asiento != null && POSES_CON_ASIENTO.has(pose)
}

// Un turno dura lo suficiente para leer la frase sin que el globo parpadee.
const DURACION_TURNO = [2800, 4300]

// Número estable entre 0 y 1 a partir de un texto (misma semilla, mismo resultado).
function azar(texto, n = 0) {
  const base = `${texto}:${n}`.split('').reduce((suma, c) => (suma * 31 + c.charCodeAt(0)) % 100000, 7)
  return ((Math.sin(base) * 10000) % 1 + 1) % 1
}

const entre = ([minimo, maximo], t) => minimo + t * (maximo - minimo)

// Los asientos que comparten mueble. En la cafetería, los índices 3 y 4 son las dos sillas de la primera mesa y
// 5 y 6 las de la segunda; el resto son bancos de barra o asientos sueltos.
export function grupoAsiento(clave) {
  if (!clave) return null
  if (clave.startsWith('cafeteria:')) {
    const indice = Number(clave.slice('cafeteria:'.length))
    if (indice >= 3 && indice <= 6) return `mesa:${indice <= 4 ? 0 : 1}`
    return clave
  }
  if (clave.startsWith('lectura:sofa:')) return 'sofa:lectura'
  if (clave.startsWith('lectura:sillon1:')) return 'sofa:lectura:sillon1'
  if (clave.startsWith('lectura:sillon2:')) return 'sofa:lectura:sillon2'
  if (clave === 'ventana:0' || clave === 'ventana:1') return 'ventana'
  if (clave === 'sillones:0' || clave === 'sillones:1') return 'sillones'
  // Los tres lugares de la mesa de bocadillos de la fiesta comparten mesa aunque estén separados.
  if (clave.startsWith('fiesta:come:')) return 'mesa:bocadillos'
  return clave
}

// ¿Mira «a» en dirección de «b»? Se usa la orientación del plano: adelante = (sin mira, cos mira).
function miraHacia(a, b) {
  if (a.mira == null) return false
  const dx = b.x - a.x
  const dy = b.y - a.y
  const distancia = Math.hypot(dx, dy)
  if (distancia < 0.001) return false
  const punto = (Math.sin(a.mira) * dx + Math.cos(a.mira) * dy) / distancia
  return punto >= 0.22
}

const distanciaEntre = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)

// En la fiesta no siempre se miran de frente: se baila, se come o se platica en grupos abiertos. Basta con compartir
// el espacio, sin encimarse, y sin que la charla cruce de un extremo del patio al otro.
const CHARLA_FIESTA = { cerca: 5.6, encimados: 1.2, mueble: 9.6 }

// Dos personas pueden charlar si están en la misma zona y cerca. Se prefiere que se vean de frente; si están
// sentadas, basta con compartir mesa, sillón, banca o estar muy cerca (dos asientos contiguos de la barra). En la
// fiesta la cercanía es suficiente, porque bailando o comiendo se mira hacia otro lado.
export function compatibleParaCharla(a, b) {
  if (!a || !b || a.id === b.id) return false
  if (a.zona == null || b.zona == null || a.zona !== b.zona) return false
  const distancia = distanciaEntre(a, b)
  const mismoMueble = Boolean(a.clave && b.clave && grupoAsiento(a.clave) === grupoAsiento(b.clave))
  const sentados = estaSentado(a.pose, a.asiento) && estaSentado(b.pose, b.asiento)
  if (a.zona === 'fiesta') {
    if (distancia < CHARLA_FIESTA.encimados) return false
    return (mismoMueble && distancia <= CHARLA_FIESTA.mueble) || distancia <= CHARLA_FIESTA.cerca
  }
  const limite = mismoMueble ? 9.6 : sentados ? 5.2 : 4.2
  if (distancia > limite) return false
  if (mismoMueble) return true
  if (miraHacia(a, b) && miraHacia(b, a)) return true
  // Sentados lado a lado (barra, sofá, ventana) no se miran, pero pueden platicar.
  return sentados && distancia <= 4.8
}

// Candidato del motor: posición + agenda resumidas. Facilita probar la lógica sin montar la escena.
export function puedeCharlar(candidato) {
  if (!candidato) return false
  if (candidato.tipo && candidato.tipo !== 'persona') return false
  if (candidato.fase && candidato.fase !== 'estancia') return false
  if (candidato.deber || candidato.dormido) return false
  if (candidato.uso || candidato.juego) return false
  if (candidato.zona == null) return false
  return POSES_SOCIALES.has(candidato.pose)
}

// Busca el grupo de «yo»: primero la persona compatible más cercana y, a veces, una tercera que encaje con ambos.
// El resultado es estable para la misma semilla y los mismos candidatos.
export function elegirGrupo(yo, candidatos = [], { maximo = 3, semilla = '' } = {}) {
  if (!puedeCharlar(yo)) return null
  const grupoPropio = grupoAsiento(yo.clave)
  const mismaMesa = (otro) => Boolean(grupoPropio && grupoAsiento(otro.clave) === grupoPropio)
  const opciones = candidatos
    .filter((otro) => otro && otro.id !== yo.id && puedeCharlar(otro) && compatibleParaCharla(yo, otro))
    .sort((a, b) => (mismaMesa(a) === mismaMesa(b) ? 0 : mismaMesa(a) ? -1 : 1)
      || distanciaEntre(yo, a) - distanciaEntre(yo, b) || String(a.id).localeCompare(String(b.id)))
  if (!opciones.length) return null
  const pareja = opciones[0]
  const grupo = [yo, pareja]
  if (maximo >= 3 && azar(`${semilla}:grupo`, 6) < 0.45) {
    const tercero = opciones.slice(1).find((otro) => compatibleParaCharla(pareja, otro))
    if (tercero) grupo.push(tercero)
  }
  return grupo
}

// Elige una secuencia local de 3–5 líneas. Si la zona no tiene guion propio, usa el general.
export function elegirDialogo(zona, semilla) {
  const banco = CONVERSACIONES[zona] ?? CONVERSACIONES.general
  const indice = Math.min(banco.length - 1, Math.floor(azar(`${zona}:${semilla}:sec`, 1) * banco.length))
  const secuencia = banco[indice] ?? []
  const cuantas = Math.min(secuencia.length, 3 + Math.floor(azar(`${semilla}:lineas`, 2) * 3))
  const inicio = Math.floor(azar(`${semilla}:inicio`, 3) * Math.max(1, secuencia.length - cuantas + 1))
  const lineas = secuencia.slice(inicio, inicio + cuantas)
  if (lineas.length >= 3) return lineas
  return CONVERSACIONES.general[0].slice(0, 3)
}

// Arma una conversación con sus turnos ya calculados. «miembros» puede ser una lista de ids o de candidatos.
// El gancho CHARLA_IA es opcional y síncrono: si no hay generador, nunca se intenta llamar a nada externo.
export function crearCharla({ miembros, zona, semilla = '', ahora = 0 }) {
  const ids = miembros.map((miembro) => (typeof miembro === 'string' ? miembro : miembro.id))
  if (ids.length < 2) return null
  const textos = elegirDialogo(zona, semilla)
  if (CHARLA_IA?.generar && azar(`${semilla}:ia`, 4) < (CHARLA_IA.probabilidad ?? 0)) {
    try {
      const linea = CHARLA_IA.generar({ zona, miembros: [...ids], textos: [...textos] })
      if (typeof linea === 'string' && linea.trim()) textos[textos.length - 1] = linea.trim()
    } catch {
      // Si el gancho falla, la charla sigue con el guion local.
    }
  }
  const inicio = ahora
  const desfase = Math.floor(azar(`${semilla}:turno`, 5) * ids.length)
  let cursor = ahora
  const turnos = textos.map((texto, i) => {
    const duracion = entre(DURACION_TURNO, azar(`${semilla}:dura`, 10 + i))
    const turno = {
      actorId: ids[(desfase + i) % ids.length], texto, indice: i, desde: cursor, hasta: cursor + duracion,
    }
    cursor += duracion
    return turno
  })
  return {
    id: `charla:${ids.join('|')}:${Math.round(ahora)}`,
    miembros: ids,
    zona,
    turnos,
    inicio,
    fin: cursor,
  }
}

// Turno que se está mostrando en este instante, o null si la charla ya terminó.
export function turnoActual(charla, ahora) {
  if (!charla || ahora >= charla.fin) return null
  for (const turno of charla.turnos) {
    if (ahora >= turno.desde && ahora < turno.hasta) return turno
  }
  return null
}
