import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending, BoxGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, ShaderMaterial, Shape, ShapeGeometry,
  SphereGeometry, Vector3,
} from 'three'

import { ALTO_PATIO, BOCINAS, DINOSAURIO, MESA_BOCADILLOS, OBSTACULOS_FIESTA, PAYASO, PISTA,
  PUNTOS_BAILE, TIBURON } from './datos'
import { girarHacia, usePaseoNpc } from './npc'
import { crearRejilla } from './ruta'
import { Persona } from './Personaje'
import { aMundo, ESCALA } from './plano'

// Decoración del día libre en el patio: pista de baile con luces, bola disco, bocinas, payaso, alguien disfrazado de
// tiburón, mesa de bocadillos, globos y banderines. Siempre está montada (así no se recompilan los materiales al cambiar las luces):
// al activar o quitar el día libre, cada pieza aparece o se va poco a poco, una tras otra.
const COLORES = ['#8FA8FF', '#C9A9F5', '#5FD8AC', '#F5B85A', '#FF938A']
const TRANSICION_S = 2.8 // lo que tarda en aparecer o irse toda la decoración
const RETRASO = 0.55 // qué parte de la transición se reparte entre las piezas (para que no salgan todas juntas)
const PULSO = 2 // golpes de la música por segundo
// La bola se eleva por encima de la gente y de los banderines. Avanza 3 unidades desde el punto 1 hacia el árbol T4.
const ALTO_BOLA_DISCO = 5.4
const T4 = { x: 61, y: 70.2 }
const AVANCE_BOLA = 3
const INICIO_BOLA = PUNTOS_BAILE[0]
const DISTANCIA_T4 = Math.hypot(T4.x - INICIO_BOLA.x, T4.y - INICIO_BOLA.y)
const BOLA_DISCO = {
  x: INICIO_BOLA.x + ((T4.x - INICIO_BOLA.x) / DISTANCIA_T4) * AVANCE_BOLA,
  y: INICIO_BOLA.y + ((T4.y - INICIO_BOLA.y) / DISTANCIA_T4) * AVANCE_BOLA,
}
// La luz de la bola es neutra para no teñir las losetas, que conservan sus colores y su animación.
const COLOR_LUZ_DISCO = '#FFF1D2'
// Cuatro haces en cruz. Los objetos giran con la bola y el alcance es mayor que antes.
const ALCANCE_LUZ = 2.8
const LUCES_DISCO = [0, 1, 2, 3].map((i) => ({
  x: Math.sin((i * Math.PI) / 2) * ALCANCE_LUZ,
  z: Math.cos((i * Math.PI) / 2) * ALCANCE_LUZ,
}))
const PISO_LOCAL = ALTO_PATIO - ALTO_BOLA_DISCO + 0.05
const HAZ = new ConeGeometry(1.25, 1, 20, 1, true)
const MANCHA = new PlaneGeometry(1, 1)
const VERTICE_MANCHA = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const FRAGMENTO_MANCHA = `
  varying vec2 vUv;
  uniform vec3 color;
  uniform float opacity;
  void main() {
    float distancia = distance(vUv, vec2(0.5));
    float alfa = 1.0 - smoothstep(0.05, 0.5, distancia);
    gl_FragColor = vec4(color, alfa * opacity);
  }
`
// Globos amarrados a las bocinas, la mesa y en la orilla del patio: lejos de donde se paran los monitos.
const GLOBOS = [
  ...BOCINAS.flatMap(([x, y], i) => [[x + (i ? 0.8 : -0.8), y - 0.9], [x + (i ? 1.3 : -1.3), y - 0.2]]),
  [MESA_BOCADILLOS[0] + 1.5, MESA_BOCADILLOS[1] - 1.6], [MESA_BOCADILLOS[0] - 1.5, MESA_BOCADILLOS[1] - 1.7],
  [38, 58],
]

const CAJA = new BoxGeometry(1, 1, 1)
const ESFERA = new SphereGeometry(1, 16, 12)
const CILINDRO = new CylinderGeometry(1, 1, 1, 20)
const CONO = new ConeGeometry(1, 1, 12)
// Cono pequeño de los malabares del payaso y de los adornos del disfraz.
const RAYO = new ConeGeometry(0.45, 2.4, 16, 1, true)
const materiales = new Map()
function mat(color, extra = {}) {
  const clave = `${color}:${JSON.stringify(extra)}`
  if (!materiales.has(clave)) materiales.set(clave, new MeshStandardMaterial({ color, ...extra }))
  return materiales.get(clave)
}

const suave = (x) => {
  // Sale con un pequeño rebote (ease-out-back)
  const c = 1.70158
  const t = x - 1
  return 1 + (c + 1) * t * t * t + c * t * t
}

export default function Fiesta({ activo, noche, puestos = [] }) {
  const rejilla = useMemo(() => rejillaDe(puestos), [puestos])
  const raiz = useRef()
  const piezas = useRef([])
  const luces = useRef([])
  const progreso = useRef(activo ? 1 : 0)
  const sinMovimiento = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), [])
  const pieza = (i) => (nodo) => { piezas.current[i] = nodo }
  let n = 0

  useFrame(({ clock }, delta) => {
    const meta = activo ? 1 : 0
    const paso = sinMovimiento.matches ? 1 : delta / TRANSICION_S
    progreso.current = meta > progreso.current
      ? Math.min(meta, progreso.current + paso)
      : Math.max(meta, progreso.current - paso)
    const p = progreso.current
    if (raiz.current) raiz.current.visible = p > 0.001
    const total = piezas.current.length
    piezas.current.forEach((nodo, i) => {
      if (!nodo) return
      const inicio = (i / Math.max(1, total - 1)) * RETRASO
      const local = Math.min(1, Math.max(0, (p - inicio) / (1 - RETRASO)))
      nodo.visible = local > 0.001
      nodo.scale.setScalar(Math.max(0.001, suave(local)))
    })
    const t = clock.elapsedTime
    luces.current.forEach((luz, i) => {
      if (!luz) return
      luz.intensity = (noche ? 6 : 2.5) * p
      luz.color.setHSL((t * 0.08 + i / 3) % 1, 0.85, 0.55)
    })
  })

  const [cx, cz] = aMundo(PISTA.x + PISTA.w / 2, PISTA.y + PISTA.h / 2)
  const [bolaX, bolaZ] = aMundo(BOLA_DISCO.x, BOLA_DISCO.y)
  return (
    <group ref={raiz}>
      <group ref={pieza(n++)} position={[cx, ALTO_PATIO, cz]}><Pista /></group>
      {BOCINAS.map(([x, y], i) => {
        const [px, pz] = aMundo(x, y)
        const haciaPista = Math.atan2(cx - px, cz - pz)
        return <group key={`bocina-${i}`} ref={pieza(n++)} position={[px, ALTO_PATIO, pz]} rotation-y={haciaPista}><Bocina /></group>
      })}
      {/* La bola avanza 3 unidades hacia T4 y solo gira sobre su propio eje. */}
      <group ref={pieza(n++)} position={[bolaX, 0, bolaZ]}><BolaDisco /></group>
      <MesaBocadillos refPieza={pieza(n++)} />
      <Payaso refPieza={pieza(n++)} rejilla={rejilla} />
      <Tiburon refPieza={pieza(n++)} rejilla={rejilla} />
      <Dinosaurio refPieza={pieza(n++)} rejilla={rejilla} />
      {GLOBOS.map(([x, y], i) => {
        const [px, pz] = aMundo(x, y)
        return (
          <group key={`globo-${i}`} ref={pieza(n++)} position={[px, ALTO_PATIO, pz]}>
            <Globo color={COLORES[i % COLORES.length]} alto={2.2 + (i % 3) * 0.25} fase={i * 0.8} />
          </group>
        )
      })}
      <group ref={pieza(n++)}><Banderines desde={[39, 33.2]} hasta={[61, 33.2]} alto={2.9} /></group>
      <group ref={pieza(n++)}><Banderines desde={[37.2, 38]} hasta={[37.2, 54]} alto={2.9} /></group>
      {[0, 1, 2].map((i) => {
        const [px, pz] = aMundo(PISTA.x + 2 + i * 4, PISTA.y + PISTA.h / 2 + (i - 1) * 2)
        return (
          <pointLight key={`luz-${i}`} ref={(nodo) => { luces.current[i] = nodo }} position={[px, 2.2, pz]}
            color={COLORES[i]} intensity={0} distance={9} decay={2} />
        )
      })}
    </group>
  )
}

// Losetas de colores que cambian con la música (una sola malla con instancias).
function Pista() {
  const columnas = 4
  const filas = 3
  const ancho = (PISTA.w * ESCALA) / columnas
  const fondo = (PISTA.h * ESCALA) / filas
  const malla = useMemo(() => {
    const m = new InstancedMesh(CAJA, new MeshBasicMaterial({ color: '#FFFFFF', toneMapped: false }), columnas * filas)
    const matriz = new Matrix4()
    for (let i = 0; i < columnas * filas; i++) {
      const c = i % columnas
      const f = Math.floor(i / columnas)
      matriz.makeScale(ancho * 0.94, 0.03, fondo * 0.94)
      matriz.setPosition((c - (columnas - 1) / 2) * ancho, 0.02, (f - (filas - 1) / 2) * fondo)
      m.setMatrixAt(i, matriz)
      m.setColorAt(i, new Color(COLORES[i % COLORES.length]))
    }
    m.receiveShadow = true
    m.computeBoundingSphere()
    return m
  }, [ancho, fondo])
  useEffect(() => () => {
    malla.material.dispose()
    malla.dispose()
  }, [malla])
  const nodo = useRef()
  const golpe = useRef(-1)
  const color = useMemo(() => new Color(), [])
  useFrame(({ clock }) => {
    const losetas = nodo.current
    const actual = Math.floor(clock.elapsedTime * PULSO)
    if (!losetas?.instanceColor || actual === golpe.current) return
    golpe.current = actual
    for (let i = 0; i < columnas * filas; i++) {
      const tono = ((i * 7 + actual * 3) % 10) / 10
      losetas.setColorAt(i, color.setHSL(tono, 0.75, (i + actual) % 3 === 0 ? 0.7 : 0.5))
    }
    losetas.instanceColor.needsUpdate = true
  })
  return <primitive ref={nodo} object={malla} />
}

// Bocina con dos conos; el grande late con la música.
function Bocina() {
  const cono = useRef()
  useFrame(({ clock }) => {
    if (!cono.current) return
    const golpe = 1 - ((clock.elapsedTime * PULSO) % 1)
    cono.current.scale.set(0.22 * (1 + golpe * golpe * 0.12), 0.05, 0.22 * (1 + golpe * golpe * 0.12))
  })
  return (
    <group>
      <mesh geometry={CAJA} material={mat('#23262F')} position={[0, 0.65, 0]} scale={[0.7, 1.3, 0.6]} castShadow />
      <mesh ref={cono} geometry={CILINDRO} material={mat('#4A5068')} position={[0, 0.45, 0.31]} rotation-x={Math.PI / 2}
        scale={[0.22, 0.05, 0.22]} />
      <mesh geometry={CILINDRO} material={mat('#4A5068')} position={[0, 1.0, 0.31]} rotation-x={Math.PI / 2}
        scale={[0.1, 0.05, 0.1]} />
    </group>
  )
}

// Bola disco que gira sobre la pista y proyecta cuatro haces de luz neutra. Las manchas se dibujan encima de
// las losetas con un degradado blanco; no cambian el material ni los colores de la pista.
function BolaDisco() {
  const grupo = useRef()
  const objetivos = useMemo(() => LUCES_DISCO.map(() => new Object3D()), [])
  const materialHaz = useMemo(() => new MeshBasicMaterial({
    color: COLOR_LUZ_DISCO, transparent: true, opacity: 0.055, blending: AdditiveBlending, depthWrite: false,
    side: DoubleSide, toneMapped: false,
  }), [])
  const materialMancha = useMemo(() => new ShaderMaterial({
    uniforms: { color: { value: new Color(COLOR_LUZ_DISCO) }, opacity: { value: 0.12 } },
    vertexShader: VERTICE_MANCHA,
    fragmentShader: FRAGMENTO_MANCHA,
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  }), [])
  useEffect(() => () => {
    materialHaz.dispose()
    materialMancha.dispose()
  }, [materialHaz, materialMancha])
  const haces = useMemo(() => LUCES_DISCO.map(({ x, z }) => {
    const objetivo = new Vector3(x, PISO_LOCAL, z)
    const desdeBola = objetivo.clone().multiplyScalar(-1).normalize()
    return {
      x, z, largo: objetivo.length(),
      posicion: objetivo.clone().multiplyScalar(0.5),
      quaternion: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), desdeBola),
    }
  }), [])
  useFrame((_, delta) => {
    if (grupo.current) grupo.current.rotation.y += delta * 0.35
  })
  return (
    <group position={[0, ALTO_BOLA_DISCO, 0]}>
      <mesh geometry={CILINDRO} material={mat('#9AA0B4')} position={[0, 0.5, 0]} scale={[0.01, 1, 0.01]} />
      <group ref={grupo}>
        <mesh geometry={ESFERA} scale={0.42} castShadow>
          <meshStandardMaterial color="#DDE3F0" metalness={0.9} roughness={0.15} flatShading />
        </mesh>
        {haces.map((haz, i) => (
          <group key={`luz-disco-${i}`}>
            <mesh geometry={HAZ} material={materialHaz} position={haz.posicion.toArray()}
              quaternion={haz.quaternion} scale={[1, haz.largo, 1]} />
            <mesh geometry={MANCHA} material={materialMancha} position={[haz.x, PISO_LOCAL, haz.z]}
              rotation={[-Math.PI / 2, 0, 0]} scale={[5, 5, 1]} renderOrder={2} />
            <spotLight color={COLOR_LUZ_DISCO} intensity={16} distance={28} angle={0.85} penumbra={0.95}
              decay={2} target={objetivos[i]} position={[0, 0, 0]} />
            <primitive object={objetivos[i]} position={[haz.x, PISO_LOCAL, haz.z]} />
          </group>
        ))}
      </group>
    </group>
  )
}

function MesaBocadillos({ refPieza }) {
  const [px, pz] = aMundo(...MESA_BOCADILLOS)
  return (
    <group ref={refPieza} position={[px, ALTO_PATIO, pz]}>
      <mesh geometry={CILINDRO} material={mat('#F4F4F6')} position={[0, 0.76, 0]} scale={[0.62, 0.04, 0.62]} castShadow receiveShadow />
      <mesh geometry={CILINDRO} material={mat('#C9A9F5')} position={[0, 0.66, 0]} scale={[0.64, 0.16, 0.64]} />
      <mesh geometry={CILINDRO} material={mat('#5C6275')} position={[0, 0.3, 0]} scale={[0.05, 0.6, 0.05]} />
      <mesh geometry={CILINDRO} material={mat('#FF938A')} position={[0, 0.88, 0]} scale={[0.2, 0.2, 0.2]} castShadow />
      <mesh geometry={CILINDRO} material={mat('#FFFFFF')} position={[0, 1.0, 0]} scale={[0.21, 0.04, 0.21]} />
      {[[0.38, 0.1], [-0.34, 0.22], [0.05, -0.4]].map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, 0.79, z]}>
          <mesh geometry={CILINDRO} material={mat('#FFFFFF')} scale={[0.12, 0.015, 0.12]} />
          <mesh geometry={CAJA} material={mat('#F5B85A')} position={[0, 0.03, 0]} scale={[0.08, 0.04, 0.06]} />
        </group>
      ))}
    </group>
  )
}

// Payaso haciendo malabares junto a la pista: el mismo monito de la oficina, maquillado.
const APARIENCIA_PAYASO = {
  camisa: '#D92D36', pantalon: '#D92D36', zapato: '#A81E27',
  piel: '#FFE9DE', cabello: '#FF8A1F', peinado: 'largo', lentes: false,
}
const ESTILO_PAYASO = { ritmo: 6, paso: 0 }
// Lugares por donde pasea cada NPC de la fiesta (plano 0–120); el primero es su lugar de siempre. Se eligieron lejos
// de los lugares de baile, las bancas y la mesa de bocadillos para no pararse encima de nadie.
// Los NPC de la fiesta se quedan mucho más tiempo en cada lugar. No son parte del paseo de los integrantes y
// no deben estar cambiando de sitio cada pocos segundos.
const LUGARES_PAYASO = [
  { x: PAYASO.x, y: PAYASO.y, pose: 'malabares', mira: PAYASO.mira, estancia: [70000, 120000] },
]
const LUGARES_TIBURON = [
  { x: TIBURON.x, y: TIBURON.y, pose: 'baila', mira: TIBURON.mira, estancia: [80000, 130000] },
]
const LUGARES_DINOSAURIO = [
  { x: DINOSAURIO.x, y: DINOSAURIO.y, pose: 'baila', mira: DINOSAURIO.mira, estancia: [80000, 130000] },
]

// El sofá de abajo del patio. Los NPC no deben pararse en su frente ni dentro de una zona de 4 unidades.
const S5 = { x: 50, y: 71.75 }
const enFrenteS5 = (x, y) => x >= 39 && x <= 61 && y >= 66 && y <= 80
const dentroPatio = (x, y) => x > 37 && x < 63 && y > 33 && y < 73
const dentroPista = (x, y) => x > PISTA.x - 1 && x < PISTA.x + PISTA.w + 1
  && y > PISTA.y - 1 && y < PISTA.y + PISTA.h + 1
const cercaBocina = (x, y) => BOCINAS.some(([bx, by]) => Math.hypot(x - bx, y - by) < 3)
const cercaMesa = (x, y) => Math.hypot(x - MESA_BOCADILLOS[0], y - MESA_BOCADILLOS[1]) < 3

// Genera destinos aleatorios alrededor de la pista. Se vuelven a elegir al montar la escena, pero nunca
// caen dentro de la pista, sobre una bocina, frente al S5 ni fuera del patio.
function crearCandidatosNpc(nombre, pose) {
  const puntos = []
  for (let intento = 0; intento < 120 && puntos.length < 10; intento++) {
    const banda = Math.floor(Math.random() * 3)
    let x
    let y
    if (banda === 0) {
      x = 40 + Math.random() * 20
      y = 47.5 + Math.random() * 3
    } else {
      x = banda === 1 ? 38.5 + Math.random() * 2 : 59.5 + Math.random() * 2
      y = 50 + Math.random() * 17
    }
    if (!dentroPatio(x, y) || dentroPista(x, y) || cercaBocina(x, y) || cercaMesa(x, y)) continue
    if (enFrenteS5(x, y) || Math.hypot(x - S5.x, y - S5.y) < 4) continue
    puntos.push({
      x, y, pose, mira: Math.atan2(PISTA.x + PISTA.w / 2 - x, PISTA.y + PISTA.h / 2 - y),
      estancia: [70000, 130000],
    })
  }
  return puntos
}
// Rejilla de la fiesta para que los NPC rodeen escritorios, bocinas, mesa, fuente y árboles
const rejillaDe = (puestos) => crearRejilla(puestos, OBSTACULOS_FIESTA)

// Mueve el grupo del NPC a donde dice su paseo y lo gira con suavidad. Devuelve «fijar» (ref del grupo, que también
// avisa a la animación de aparición) y «leer» (la postura para Persona).
function useMoverNpc(paseo, poseInicial, refPieza) {
  const cuerpo = useRef()
  const estado = useRef({ pose: poseInicial })
  const fijar = useCallback((nodo) => { cuerpo.current = nodo; refPieza(nodo) }, [refPieza])
  const leer = useCallback(() => estado.current, [])
  useFrame(({ clock }, delta) => {
    const ahora = paseo(clock.elapsedTime)
    estado.current = ahora
    if (!cuerpo.current) return
    const [x, z] = aMundo(ahora.x, ahora.y)
    cuerpo.current.position.x = x
    cuerpo.current.position.z = z
    cuerpo.current.rotation.y = girarHacia(cuerpo.current.rotation.y, ahora.mira ?? 0, Math.min(1, delta * 6))
  })
  return { fijar, leer }
}

function Payaso({ refPieza, rejilla }) {
  const pelotas = useRef([])
  const lugares = useMemo(() => [...LUGARES_PAYASO, ...crearCandidatosNpc('payaso', 'malabares')], [])
  const paseo = usePaseoNpc('payaso', lugares, rejilla)
  const { fijar, leer } = useMoverNpc(paseo, 'malabares', refPieza)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const malabarea = leer().pose === 'malabares'
    pelotas.current.forEach((pelota, i) => {
      if (!pelota) return
      pelota.visible = malabarea
      const a = t * 4 + (i * Math.PI * 2) / 3
      pelota.position.set(Math.cos(a) * 0.28, 1.75 + Math.sin(a) * 0.4, 0.5)
    })
  })
  const adornos = (
    <>
      <mesh geometry={ESFERA} material={mat('#E5484D')} position={[0, 0.17, 0.2]} scale={0.055} />
      <mesh geometry={RAYO} material={mat('#5FD8AC')} position={[0, 0.6, 0]} scale={[0.28, 0.13, 0.28]} />
      <mesh geometry={ESFERA} material={mat('#F5B85A')} position={[0, 0.77, 0]} scale={0.045} />
      <mesh geometry={CILINDRO} material={mat('#FFFFFF')} position={[0, -0.01, 0]} scale={[0.27, 0.05, 0.22]} />
    </>
  )
  const [px, pz] = aMundo(PAYASO.x, PAYASO.y)
  return (
    <group ref={fijar} position={[px, ALTO_PATIO, pz]} rotation-y={PAYASO.mira}>
      <Persona apariencia={APARIENCIA_PAYASO} leer={leer} desfase={0.8} estilo={ESTILO_PAYASO} adornos={adornos} />
      {COLORES.slice(0, 3).map((color, i) => (
        <mesh key={color} ref={(nodo) => { pelotas.current[i] = nodo }} geometry={ESFERA} material={mat(color)} scale={0.07} />
      ))}
    </group>
  )
}

// Alguien disfrazado de tiburón (el disfraz lo dibuja Personaje con aspecto «tiburon»): baila junto a la pista y cada
// tanto saluda a los monitos.
const APARIENCIA_TIBURON = { camisa: '#7C8CA6', pantalon: '#7C8CA6', piel: '#F1C9A5', cabello: '#2B2230', peinado: 'corto', lentes: false }
const ESTILO_TIBURON = { ritmo: 5.6, paso: 2 }
function Tiburon({ refPieza, rejilla }) {
  const lugares = useMemo(() => [...LUGARES_TIBURON, ...crearCandidatosNpc('tiburon', 'baila')], [])
  const paseo = usePaseoNpc('tiburon', lugares, rejilla)
  const { fijar, leer } = useMoverNpc(paseo, 'baila', refPieza)
  const [px, pz] = aMundo(TIBURON.x, TIBURON.y)
  return (
    <group ref={fijar} position={[px, ALTO_PATIO, pz]} rotation-y={TIBURON.mira}>
      <Persona apariencia={APARIENCIA_TIBURON} aspecto="tiburon" leer={leer} desfase={2.3} estilo={ESTILO_TIBURON} />
    </group>
  )
}

// Dinosaurio con traje propio verde/lima; no comparte colores con payaso ni tiburón.
const APARIENCIA_DINOSAURIO = { camisa: '#2FBF71', pantalon: '#1F7A4D', piel: '#CFF6B0', cabello: '#A8E063', peinado: 'corto', lentes: false }
const ESTILO_DINOSAURIO = { ritmo: 6.4, paso: 3 }
function Dinosaurio({ refPieza, rejilla }) {
  const lugares = useMemo(() => [...LUGARES_DINOSAURIO, ...crearCandidatosNpc('dinosaurio', 'baila')], [])
  const paseo = usePaseoNpc('dinosaurio', lugares, rejilla)
  const { fijar, leer } = useMoverNpc(paseo, 'baila', refPieza)
  const adornos = (
    <>
      <mesh geometry={CONO} material={mat('#A8E063')} position={[0, 0.66, 0.02]} scale={[0.1, 0.22, 0.1]} />
      <mesh geometry={CONO} material={mat('#6C4AA8')} position={[0, 0.55, -0.18]} scale={[0.06, 0.13, 0.06]} />
      <mesh geometry={CONO} material={mat('#6C4AA8')} position={[0, 0.55, 0.18]} scale={[0.06, 0.13, 0.06]} />
      <mesh geometry={ESFERA} material={mat('#1F7A4D')} position={[0, 0.05, 0.23]} scale={0.055} />
    </>
  )
  const [px, pz] = aMundo(DINOSAURIO.x, DINOSAURIO.y)
  return (
    <group ref={fijar} position={[px, ALTO_PATIO, pz]} rotation-y={DINOSAURIO.mira}>
      <Persona apariencia={APARIENCIA_DINOSAURIO} aspecto="dinosaurio" leer={leer} desfase={3.7} estilo={ESTILO_DINOSAURIO} adornos={adornos} />
    </group>
  )
}

function Globo({ color, alto, fase }) {
  const globo = useRef()
  useFrame(({ clock }) => {
    if (globo.current) globo.current.position.y = alto + Math.sin(clock.elapsedTime * 0.9 + fase) * 0.12
  })
  return (
    <group>
      <group ref={globo} position={[0, alto, 0]}>
        <mesh geometry={ESFERA} material={mat(color)} scale={[0.3, 0.36, 0.3]} castShadow />
      </group>
      <mesh geometry={CILINDRO} material={mat('#B8BCCB')} position={[0, alto / 2 - 0.1, 0]} scale={[0.008, alto - 0.2, 0.008]} />
    </group>
  )
}

const TRIANGULO = (() => {
  const forma = new Shape()
  forma.moveTo(0, 0)
  forma.lineTo(-0.2, 0.36)
  forma.lineTo(0.2, 0.36)
  forma.closePath()
  return new ShapeGeometry(forma)
})()

function Banderines({ desde, hasta, alto = 2.2, cuantos = 9 }) {
  const [x1, z1] = aMundo(...desde)
  const [x2, z2] = aMundo(...hasta)
  const giro = -Math.atan2(z2 - z1, x2 - x1)
  const largo = Math.hypot(x2 - x1, z2 - z1)
  return (
    <group position={[(x1 + x2) / 2, alto, (z1 + z2) / 2]} rotation-y={giro}>
      <mesh geometry={CILINDRO} material={mat('#9AA0B4')} position={[0, 0.36, 0]} rotation-z={Math.PI / 2}
        scale={[0.012, largo, 0.012]} />
      {Array.from({ length: cuantos }, (_, i) => (
        <mesh key={i} geometry={TRIANGULO} position={[((i + 0.5) / cuantos - 0.5) * largo, 0, 0]}
          material={mat(COLORES[i % COLORES.length], { side: DoubleSide })} />
      ))}
    </group>
  )
}
