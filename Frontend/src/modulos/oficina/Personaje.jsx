import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { BoxGeometry, MeshStandardMaterial } from 'three'

// Personajes articulados de bloques. Cada articulación es un grupo que gira; en cada cuadro se acerca suavemente a
// la postura pedida, así los cambios (caminar → sentarse) se ven continuos.
// Medidas sin escalar: la cadera queda a 0.6 del piso y la cabeza llega a 1.6.
const ESCALA_PERSONA = 1.25
const CADERA = 0.6
const ZAPATO = '#23262F'
const OJOS = '#2A2230'

// Giro hacia adelante (hacia donde mira el personaje) es negativo en x para piernas y brazos.
function objetivo(pose, t, asiento) {
  const sentado = asiento != null
  const p = {
    piernaI: 0, piernaD: 0, rodillaI: 0, rodillaD: 0, brazoI: 0.04, brazoD: 0.04, codoI: -0.12, codoD: -0.12,
    abreI: 0.06, abreD: -0.06, cabezaX: 0, cabezaY: 0, alto: 0, inclina: 0, taza: false, libro: false,
  }
  if (sentado) {
    Object.assign(p, { piernaI: -Math.PI / 2, piernaD: -Math.PI / 2, rodillaI: Math.PI / 2, rodillaD: Math.PI / 2,
      brazoI: -0.35, brazoD: -0.35, codoI: -0.7, codoD: -0.7, alto: asiento / ESCALA_PERSONA - CADERA + 0.08 })
  }
  const respira = Math.sin(t * 1.6) * 0.012
  switch (pose) {
    case 'camina': {
      // Ritmo acorde al avance (unos 1.3 m/s): la zancada cubre lo que se mueve el cuerpo, sin patinar. La rodilla
      // se dobla mientras la pierna va hacia adelante (cuando el ángulo del muslo baja), no al empujar hacia atrás.
      const w = t * 6.5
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
        cabezaY: sorbo ? 0 : Math.sin(t * 0.4) * 0.3, taza: true })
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
      // Brazos arriba moviéndose, rebote al ritmo y cabeza que va y viene
      const ritmo = t * 7
      Object.assign(p, { brazoI: -2.6 + Math.sin(ritmo) * 0.35, brazoD: -2.6 - Math.sin(ritmo) * 0.35,
        codoI: -0.3, codoD: -0.3, abreI: 0.35, abreD: -0.35, alto: Math.abs(Math.sin(ritmo)) * 0.08,
        cabezaY: Math.sin(t * 2.3) * 0.3, piernaI: Math.sin(ritmo) * 0.15, piernaD: -Math.sin(ritmo) * 0.15 })
      break
    }
    default:
      Object.assign(p, { cabezaY: Math.sin(t * 0.4) * 0.35, brazoI: 0.04 + Math.sin(t * 0.9) * 0.03,
        brazoD: 0.04 - Math.sin(t * 0.9) * 0.03 })
  }
  p.alto += respira
  return p
}

function acercar(obj, eje, meta, factor) {
  obj[eje] += (meta - obj[eje]) * factor
}

// Todos los bloques comparten una sola caja de 1 x 1 x 1 (escalada) y un material por color: con muchos agentes no
// se crean cientos de geometrías y materiales iguales.
const CAJA = new BoxGeometry(1, 1, 1)
const MATERIALES = new Map()
function material(color) {
  if (!MATERIALES.has(color)) MATERIALES.set(color, new MeshStandardMaterial({ color }))
  return MATERIALES.get(color)
}

function Bloque({ tam, pos, color, rot }) {
  return <mesh geometry={CAJA} material={material(color)} position={pos} rotation={rot} scale={tam} castShadow />
}

// «leer» devuelve la posición vigente del motor (postura y asiento); se consulta en cada cuadro, sin redibujar React.
export function Persona({ apariencia, leer, desfase = 0, children }) {
  const nodos = useRef({})
  const fijar = (nombre) => (nodo) => { nodos.current[nombre] = nodo }
  const a = apariencia

  useFrame(({ clock }, delta) => {
    const n = nodos.current
    if (!n.cuerpo) return
    const actual = leer()
    const pose = actual?.pose ?? 'pie'
    const p = objetivo(pose, clock.elapsedTime + desfase, actual?.asiento)
    const f = Math.min(1, delta * 10)
    acercar(n.cuerpo.position, 'y', p.alto, pose === 'camina' ? 1 : f)
    acercar(n.torso.rotation, 'x', p.inclina, f)
    acercar(n.cabeza.rotation, 'x', p.cabezaX, f)
    acercar(n.cabeza.rotation, 'y', p.cabezaY, f)
    for (const lado of ['I', 'D']) {
      acercar(n[`pierna${lado}`].rotation, 'x', p[`pierna${lado}`], f)
      acercar(n[`rodilla${lado}`].rotation, 'x', p[`rodilla${lado}`], f)
      acercar(n[`brazo${lado}`].rotation, 'x', p[`brazo${lado}`], f)
      acercar(n[`brazo${lado}`].rotation, 'z', p[`abre${lado}`], f)
      acercar(n[`codo${lado}`].rotation, 'x', p[`codo${lado}`], f)
    }
    n.taza.visible = p.taza
    n.libro.visible = p.libro
  })

  const pierna = (lado, x) => (
    <group ref={fijar(`pierna${lado}`)} position={[x, CADERA, 0]}>
      <Bloque tam={[0.17, 0.32, 0.19]} pos={[0, -0.16, 0]} color={a.pantalon} />
      <group ref={fijar(`rodilla${lado}`)} position={[0, -0.32, 0]}>
        <Bloque tam={[0.16, 0.24, 0.18]} pos={[0, -0.12, 0]} color={a.pantalon} />
        <Bloque tam={[0.17, 0.06, 0.25]} pos={[0, -0.25, 0.03]} color={ZAPATO} />
      </group>
    </group>
  )
  const brazo = (lado, x) => (
    <group ref={fijar(`brazo${lado}`)} position={[x, 1.12, 0]}>
      <Bloque tam={[0.13, 0.28, 0.15]} pos={[0, -0.13, 0]} color={a.camisa} />
      <group ref={fijar(`codo${lado}`)} position={[0, -0.27, 0]}>
        <Bloque tam={[0.12, 0.24, 0.13]} pos={[0, -0.12, 0]} color={a.piel} />
        {lado === 'D' && (
          <mesh ref={fijar('taza')} position={[0, -0.26, 0.06]} visible={false} castShadow>
            <cylinderGeometry args={[0.055, 0.045, 0.11, 10]} />
            <meshStandardMaterial color="#FFFFFF" />
          </mesh>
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
        <group position={[0, -CADERA, 0]}>
          {brazo('I', -0.3)}
          {brazo('D', 0.3)}
          <mesh ref={fijar('libro')} position={[0, 0.98, 0.34]} rotation-x={-0.9} visible={false} castShadow>
            <boxGeometry args={[0.32, 0.24, 0.05]} />
            <meshStandardMaterial color="#B97612" />
          </mesh>
          <group ref={fijar('cabeza')} position={[0, 1.17, 0]}>
            <Bloque tam={[0.38, 0.36, 0.34]} pos={[0, 0.2, 0]} color={a.piel} />
            <Bloque tam={[0.055, 0.065, 0.02]} pos={[-0.085, 0.22, 0.171]} color={OJOS} />
            <Bloque tam={[0.055, 0.065, 0.02]} pos={[0.085, 0.22, 0.171]} color={OJOS} />
            <Bloque tam={[0.1, 0.02, 0.02]} pos={[0, 0.12, 0.171]} color="#B5655A" />
            {a.lentes && (
              <>
                <Bloque tam={[0.13, 0.1, 0.015]} pos={[-0.085, 0.22, 0.183]} color="#3A3F52" />
                <Bloque tam={[0.13, 0.1, 0.015]} pos={[0.085, 0.22, 0.183]} color="#3A3F52" />
              </>
            )}
            <Cabello peinado={a.peinado} color={a.cabello} />
          </group>
        </group>
      </group>
      {children}
    </group>
    </group>
  )
}

function Cabello({ peinado, color }) {
  const tapa = <Bloque tam={[0.4, peinado === 'rapado' ? 0.05 : 0.1, 0.36]} pos={[0, peinado === 'rapado' ? 0.395 : 0.42, 0]} color={color} />
  const nuca = <Bloque tam={[0.4, 0.22, 0.07]} pos={[0, 0.3, -0.16]} color={color} />
  switch (peinado) {
    case 'rapado':
      return tapa
    case 'largo':
      return (
        <>
          {tapa}
          <Bloque tam={[0.42, 0.46, 0.08]} pos={[0, 0.18, -0.17]} color={color} />
          <Bloque tam={[0.05, 0.32, 0.3]} pos={[-0.2, 0.24, -0.02]} color={color} />
          <Bloque tam={[0.05, 0.32, 0.3]} pos={[0.2, 0.24, -0.02]} color={color} />
        </>
      )
    case 'chongo':
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.17, 0.15, 0.15]} pos={[0, 0.5, -0.1]} color={color} />
        </>
      )
    case 'cola':
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.1, 0.28, 0.1]} pos={[0, 0.16, -0.22]} color={color} rot={[0.25, 0, 0]} />
        </>
      )
    default:
      return (
        <>
          {tapa}
          {nuca}
          <Bloque tam={[0.38, 0.06, 0.06]} pos={[0, 0.37, 0.16]} color={color} />
        </>
      )
  }
}

// Mascota de cuatro patas: mueve las patas al caminar y la cola todo el tiempo.
export function Mascota({ color, especie, leer, desfase = 0, children }) {
  const patas = [useRef(), useRef(), useRef(), useRef()]
  const cola = useRef()
  const cabeza = useRef()
  const perro = especie === 'perro'
  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime + desfase
    const f = Math.min(1, delta * 10)
    const camina = leer()?.pose === 'camina'
    patas.forEach((pata, i) => {
      if (!pata.current) return
      const meta = camina ? Math.sin(t * 12 + (i % 2 === 0 ? 0 : Math.PI) + (i > 1 ? Math.PI : 0)) * 0.6 : 0
      acercar(pata.current.rotation, 'x', meta, f)
    })
    if (cola.current) cola.current.rotation.z = Math.sin(t * (perro ? 10 : 2.5)) * (perro ? 0.5 : 0.3)
    if (cabeza.current) acercar(cabeza.current.rotation, 'y', camina ? 0 : Math.sin(t * 0.5) * 0.4, f)
  })
  const oscuro = '#2A2230'
  return (
    <group>
      <Bloque tam={[0.3, 0.24, 0.52]} pos={[0, 0.34, 0]} color={color} />
      <group ref={cabeza} position={[0, 0.48, 0.3]}>
        <Bloque tam={[0.26, 0.24, 0.24]} pos={[0, 0, 0.04]} color={color} />
        <Bloque tam={[0.04, 0.05, 0.02]} pos={[-0.06, 0.03, 0.17]} color={oscuro} />
        <Bloque tam={[0.04, 0.05, 0.02]} pos={[0.06, 0.03, 0.17]} color={oscuro} />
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
