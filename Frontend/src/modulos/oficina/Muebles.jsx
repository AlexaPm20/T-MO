import { useFrame, useLoader } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry, Box3, CanvasTexture, Color, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry,
  SRGBColorSpace, Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

import { BANCAS_PATIO, BANCOS_BARRA, FUENTE, LIBREROS, SILLAS_CAFE, SILLAS_JUNTAS } from './datos'
import urlModelos from './modelos/oficina.glb?url'
import { aMundo } from './plano'

// Muebles y vegetación de la oficina. Los modelos son de Kenney (Furniture Kit y Nature Kit, CC0), unidos en un solo
// GLB (una escena por modelo, con vértices cuantizados). Cada tipo de mueble se dibuja como instancias: una sola
// llamada de dibujo por pieza, sin importar cuántas copias haya. La fuente, el futbolito, la mesa de juntas y el
// letrero se arman con figuras simples.
const ESCALA_MUEBLE = 2.6
const ESCALA_PLANTA = 3
const ALTO_PATIO = 0.25
const COLOR_COJIN = '#7083C2'
const REFRI_LUGAR = [5, 3.5]
const CAFETERA_LUGAR = [15.5, 3.6]

// Colocación de un modelo con su base centrada en (x, y) del plano: «giro» en cuartos de vuelta, «alto» lo sube.
const m = (nombre, x, y, extra = {}) => ({ nombre, x, y, giro: 0, escala: ESCALA_MUEBLE, alto: 0, ...extra })
const planta = (nombre, x, y, extra = {}) => m(nombre, x, y, { escala: ESCALA_PLANTA, alto: ALTO_PATIO, ...extra })

// Escritorio de cada integrante: (x, y) es la silla, donde se sienta su agente mirando a la computadora.
const puesto = ({ x, y }) => [
  m('desk', x, y - 2.7, { giro: 2 }),
  m('computerScreen', x, y - 3.3, { giro: 0, alto: 0.99 }),
  m('computerKeyboard', x, y - 2, { giro: 0, alto: 0.99 }),
  m('chairDesk', x, y, { giro: 2 }),
]

const FIJOS = [
  // Cafetería: los bancos van detrás de la barra (quien se sienta mira a la cámara) y hay sillas en cada mesa
  m('kitchenFridgeLarge', ...REFRI_LUGAR),
  ...[11, 15.5, 20, 24.5].map((x) => m('kitchenCabinet', x, 3.5)),
  m('kitchenCoffeeMachine', ...CAFETERA_LUGAR, { alto: 1.09 }),
  ...[9, 13.5, 18, 22.5].map((x) => m('kitchenBar', x, 12)),
  ...BANCOS_BARRA.map(({ x, y }) => m('stoolBar', x, y, { giro: 2 })),
  m('tableRound', 9, 21), m('tableRound', 22, 21),
  ...SILLAS_CAFE.map((s) => m('chair', s.x, s.y, { giro: s.giro })),
  // Biblioteca
  ...LIBREROS.map((l) => m(l.modelo, l.x, l.y)),
  m('rugRectangle', 45, 15), m('loungeSofa', 42, 20, { giro: 2 }), m('tableCoffee', 42, 15),
  m('loungeChair', 52, 13, { giro: 3 }), m('loungeChair', 52, 18, { giro: 3 }), m('lampRoundFloor', 57, 22),
  m('plantSmall1', 34, 23),
  // Sala de juntas
  ...SILLAS_JUNTAS.map((s) => m('chair', s.x, s.y, { giro: s.giro })),
  m('cabinetTelevision', 80, 1.6), m('televisionModern', 80, 1.6, { alto: 0.81 }),
  m('pottedPlant', 64, 3.5), m('pottedPlant', 96, 3.5),
  // Patio (el doble de grande): árboles en las esquinas, arbustos, flores y bancas alrededor de la fuente
  m('tree_oak', 38, 34.5, { escala: 2.6, alto: ALTO_PATIO }), m('tree_default', 62.5, 34.5, { escala: 2.2, alto: ALTO_PATIO }),
  m('tree_oak', 37.5, 72, { escala: 2.2, alto: ALTO_PATIO }),
  ...[[44.5, 33], [55.5, 33], [35.5, 44], [64.5, 47], [64.5, 74.5], [35.5, 61.5], [50, 74.5]]
    .map(([x, y]) => planta('plant_bushLarge', x, y)),
  ...[[47, 52.5, 'flower_yellowA'], [53, 52.5, 'flower_purpleA'], [48, 34, 'flower_redA'], [52, 34, 'flower_yellowA'],
    [35.5, 67, 'flower_purpleA'], [64.5, 52, 'flower_redA'], [43, 69, 'flower_redA'], [64.5, 62.5, 'flower_yellowA'],
    [41.5, 38, 'flower_yellowA'], [58.5, 38, 'flower_purpleA'], [35.5, 50, 'flower_redA']].map(([x, y, n]) => planta(n, x, y)),
  planta('rock_smallA', 64.5, 39), planta('plant_bush', 36, 38),
  ...BANCAS_PATIO.map((b) => m('benchCushion', b.x, b.y, { giro: b.giro, alto: ALTO_PATIO })),
  // Recepción
  m('desk', 46, 86), m('desk', 54, 86), m('computerScreen', 50, 85.5, { giro: 2, alto: 0.99 }), m('chairDesk', 50, 83),
  m('pottedPlant', 42, 97), m('pottedPlant', 58, 97), m('loungeChair', 37, 93, { giro: 1 }), m('loungeChair', 37, 88, { giro: 1 }),
  // Sala de juegos
  m('loungeSofaLong', 76, 93, { giro: 1 }), m('tableCoffee', 80, 93),
  m('cabinetTelevision', 92, 95, { giro: 2 }), m('televisionModern', 92, 95, { giro: 2, alto: 0.81 }),
  m('pottedPlant', 96, 80),
  // Plantas en las esquinas
  m('pottedPlant', 4, 95), m('pottedPlant', 28, 32), m('pottedPlant', 96, 32), m('pottedPlant', 67.5, 78),
]

// Partes (geometría, material y matriz relativa a la base centrada) de cada modelo del GLB.
function partesDe(gltf) {
  const partes = {}
  // El nombre se toma del GLB y no del objeto cargado: GLTFLoader vuelve únicos los nombres y, como la silla de
  // escritorio tiene una pieza llamada «chair», la silla de juntas llegaría como «chair_1».
  const nombres = gltf.parser.json.scenes.map((escena) => escena.name)
  gltf.scenes.forEach((escena, indice) => {
    escena.updateMatrixWorld(true)
    const caja = new Box3().setFromObject(escena)
    const centro = caja.getCenter(new Vector3())
    const base = new Matrix4().makeTranslation(-centro.x, -caja.min.y, -centro.z)
    const lista = []
    escena.traverse((nodo) => {
      if (!nodo.isMesh) return
      // Los cojines de Kenney vienen en coral; se pasan a un azul suave que va con la paleta de T'MO.
      if (nodo.material?.name === 'carpet') nodo.material.color.set(COLOR_COJIN)
      // La puerta derecha del refri se dibuja aparte para poder abrirla
      const puerta = nodo.name.startsWith('Mesh_doorRight') || nodo.parent?.name?.startsWith('doorRight')
      lista.push({ geometria: nodo.geometry, material: nodo.material, matriz: base.clone().multiply(nodo.matrixWorld), puerta })
    })
    partes[nombres[indice]] = lista
  })
  return partes
}

function Instancias({ partes, colocaciones }) {
  const mallas = useMemo(() => {
    const porModelo = {}
    for (const c of colocaciones) (porModelo[c.nombre] ??= []).push(c)
    const resultado = []
    const lugar = new Matrix4()
    const giro = new Matrix4()
    const escala = new Matrix4()
    for (const [nombre, lista] of Object.entries(porModelo)) {
      for (const parte of partes[nombre] ?? []) {
        const malla = new InstancedMesh(parte.geometria, parte.material, lista.length)
        malla.castShadow = true
        malla.receiveShadow = true
        lista.forEach((c, i) => {
          const [px, pz] = aMundo(c.x, c.y)
          lugar.makeTranslation(px, c.alto, pz)
          giro.makeRotationY((c.giro * Math.PI) / 2)
          escala.makeScale(c.escala, c.escala, c.escala)
          malla.setMatrixAt(i, lugar.clone().multiply(giro).multiply(escala).multiply(parte.matriz))
        })
        malla.computeBoundingSphere()
        resultado.push(malla)
      }
    }
    return resultado
  }, [partes, colocaciones])
  // Las geometrías y materiales son del GLB (compartidos); solo se libera lo propio de cada instancia.
  useEffect(() => () => mallas.forEach((malla) => malla.dispose()), [mallas])
  return mallas.map((malla) => <primitive key={malla.uuid} object={malla} />)
}

// «posiciones» (del motor) dice si alguien está abriendo el refri o sirviéndose café.
export default memo(function Muebles({ puestos, posiciones }) {
  const gltf = useLoader(GLTFLoader, urlModelos)
  const partes = useMemo(() => partesDe(gltf), [gltf])
  const fijas = useMemo(() => ({ ...partes, kitchenFridgeLarge: partes.kitchenFridgeLarge?.filter((p) => !p.puerta) }), [partes])
  const colocaciones = useMemo(() => [...puestos.flatMap(puesto), ...FIJOS], [puestos])
  return (
    <group>
      <Instancias partes={fijas} colocaciones={colocaciones} />
      <PuertaRefri partes={partes.kitchenFridgeLarge ?? []} posiciones={posiciones} />
      <Vapor posiciones={posiciones} />
      <Libros />
      <MesaJuntas />
      <Fuente x={FUENTE[0]} y={FUENTE[1]} />
      <Letrero x={50} y={81} />
      <Futbolito x={85} y={86} />
    </group>
  )
})

// ¿Alguien en la oficina está usando el refri (con la puerta abierta) o la cafetera?
function enUso(posiciones, que) {
  const todas = posiciones?.current
  for (const id in todas) {
    const p = todas[id]
    if (que === 'refri' ? p?.abre : p?.uso === que) return true
  }
  return false
}

// Puerta derecha del refrigerador: gira sobre su bisagra cuando alguien lo abre y se ve el interior iluminado.
function PuertaRefri({ partes, posiciones }) {
  const pivote = useRef()
  const interior = useRef()
  const angulo = useRef(0)
  const armado = useMemo(() => {
    const puerta = partes.filter((p) => p.puerta)
    if (!puerta.length) return null
    const caja = new Box3()
    for (const p of puerta) {
      p.geometria.computeBoundingBox()
      caja.union(p.geometria.boundingBox.clone().applyMatrix4(p.matriz))
    }
    const bisagra = new Vector3(caja.max.x, 0, caja.max.z)
    const inversa = new Matrix4().makeTranslation(-bisagra.x, 0, -bisagra.z)
    const mallas = puerta.map((p) => {
      const malla = new Mesh(p.geometria, p.material)
      malla.matrixAutoUpdate = false
      malla.matrix.copy(inversa).multiply(p.matriz)
      malla.castShadow = true
      return malla
    })
    return { caja, bisagra, mallas }
  }, [partes])

  useFrame((_, delta) => {
    if (!pivote.current) return
    const meta = enUso(posiciones, 'refri') ? 1.75 : 0
    angulo.current += (meta - angulo.current) * Math.min(1, delta * 4)
    pivote.current.rotation.y = angulo.current
    if (interior.current) interior.current.visible = angulo.current > 0.05
  })

  if (!armado) return null
  const { caja, bisagra, mallas } = armado
  const ancho = caja.max.x - caja.min.x
  const alto = caja.max.y - caja.min.y
  const cx = (caja.min.x + caja.max.x) / 2
  const z = caja.min.z + 0.004
  const [px, pz] = aMundo(...REFRI_LUGAR)
  return (
    <group position={[px, 0, pz]} scale={ESCALA_MUEBLE}>
      <group ref={pivote} position={[bisagra.x, 0, bisagra.z]}>
        {mallas.map((malla) => <primitive key={malla.uuid} object={malla} />)}
      </group>
      <group ref={interior} visible={false}>
        <mesh position={[cx, caja.min.y + alto / 2, z]}>
          <boxGeometry args={[ancho * 0.92, alto * 0.94, 0.004]} />
          <meshStandardMaterial color="#EAF4FF" emissive="#CFE6FF" emissiveIntensity={0.7} />
        </mesh>
        {[0.3, 0.55].map((t) => (
          <mesh key={t} position={[cx, caja.min.y + alto * t, z + 0.01]}>
            <boxGeometry args={[ancho * 0.88, 0.006, 0.02]} />
            <meshStandardMaterial color="#B8C6DA" />
          </mesh>
        ))}
        {[[-0.06, 0.38, '#E5484D'], [0.03, 0.38, '#F5B85A'], [0.07, 0.63, '#5FD8AC'], [-0.04, 0.63, '#FFFFFF']].map(([dx, t, color]) => (
          <mesh key={`${dx}${t}`} position={[cx + dx, caja.min.y + alto * t, z + 0.014]}>
            <boxGeometry args={[0.035, 0.05, 0.02]} />
            <meshStandardMaterial color={color} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

// Vapor sobre la cafetera mientras alguien se sirve.
const BOLA = new SphereGeometry(1, 10, 8)
function Vapor({ posiciones }) {
  const grupo = useRef()
  const bolas = useRef([])
  const material = useMemo(() => new MeshStandardMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.5, depthWrite: false }), [])
  useEffect(() => () => material.dispose(), [material])
  useFrame(({ clock }) => {
    if (!grupo.current) return
    const visible = enUso(posiciones, 'cafetera')
    grupo.current.visible = visible
    if (!visible) return
    bolas.current.forEach((bola, i) => {
      if (!bola) return
      const t = (clock.elapsedTime * 0.6 + i / 3) % 1
      bola.position.set(Math.sin(t * 6 + i) * 0.04, t * 0.45, 0)
      bola.scale.setScalar(0.04 + t * 0.07)
    })
  })
  const [px, pz] = aMundo(...CAFETERA_LUGAR)
  return (
    <group ref={grupo} position={[px, 1.62, pz]} visible={false}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(nodo) => { bolas.current[i] = nodo }} geometry={BOLA} material={material} />
      ))}
    </group>
  )
}

// Libros en los estantes de la biblioteca: una sola malla con instancias (de colores, alturas y grosores
// distintos), así cientos de libros cuestan una llamada de dibujo.
const COLORES_LIBRO = ['#244CA5', '#5A2D7C', '#2A8A68', '#B97612', '#8A3A3A', '#4A5A7A', '#D9C9A3', '#6B4226', '#1C3E7A',
  '#C9A9F5', '#E0D6C2', '#3E6B5A']
// Medidas en metros a partir de los modelos: mitad del ancho útil y altura de cada repisa
const REPISAS = {
  bookcaseClosedWide: { mitad: 0.95, alturas: [0.182, 0.806, 1.43] },
  bookcaseOpen: { mitad: 0.47, alturas: [0.338, 0.962, 1.586] },
}
const FONDO_LIBRERO = 0.325
const CAJA_LIBRO = new BoxGeometry(1, 1, 1)

// Lista fija de libros (siempre la misma): posición, medidas, inclinación y color de cada uno.
function acomodarLibros() {
  let semilla = 20261127
  const azar = () => {
    semilla = (semilla * 16807) % 2147483647
    return semilla / 2147483647
  }
  const libros = []
  for (const librero of LIBREROS) {
    const { mitad, alturas } = REPISAS[librero.modelo]
    const [px, pz] = aMundo(librero.x, librero.y)
    for (const base of alturas) {
      let x = -mitad
      while (x < mitad - 0.05) {
        if (azar() < 0.07) {
          x += 0.1 + azar() * 0.15 // hueco
          continue
        }
        const ancho = 0.045 + azar() * 0.055
        const alto = 0.3 + azar() * 0.2
        const fondo = 0.34 + azar() * 0.1
        if (x + ancho > mitad) break
        // De vez en cuando, uno recargado en el anterior
        const recargado = azar() < 0.06 ? 0.25 : 0
        libros.push({ x: px + x + ancho / 2 + recargado * 0.1, y: base + alto / 2 - recargado * 0.02,
          z: pz + FONDO_LIBRERO - fondo / 2 - 0.03, ancho, alto, fondo, giro: recargado,
          color: COLORES_LIBRO[Math.floor(azar() * COLORES_LIBRO.length)] })
        x += ancho + 0.004 + recargado * 0.12
      }
    }
  }
  return libros
}

function Libros() {
  const malla = useMemo(() => {
    const libros = acomodarLibros()
    const instancias = new InstancedMesh(CAJA_LIBRO, new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.8 }), libros.length)
    const matriz = new Matrix4()
    const giro = new Quaternion()
    const eje = new Vector3(0, 0, 1)
    const color = new Color()
    libros.forEach((l, i) => {
      giro.setFromAxisAngle(eje, -l.giro)
      matriz.compose(new Vector3(l.x, l.y, l.z), giro, new Vector3(l.ancho, l.alto, l.fondo))
      instancias.setMatrixAt(i, matriz)
      instancias.setColorAt(i, color.set(l.color))
    })
    instancias.castShadow = true
    instancias.receiveShadow = true
    instancias.computeBoundingSphere()
    return instancias
  }, [])
  useEffect(() => () => {
    malla.material.dispose()
    malla.dispose()
  }, [malla])
  return <primitive object={malla} />
}

function MesaJuntas() {
  const [cx, cz] = aMundo(80, 14.2)
  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[8.6, 0.1, 2.3]} />
        <meshStandardMaterial color="#F2F2F4" />
      </mesh>
      {[-3.6, 3.6].map((x) => (
        <mesh key={x} position={[x, 0.45, 0]} castShadow>
          <boxGeometry args={[0.15, 0.9, 1.6]} />
          <meshStandardMaterial color="#5C6275" />
        </mesh>
      ))}
    </group>
  )
}

function Fuente({ x, y }) {
  const [px, pz] = aMundo(x, y)
  return (
    <group position={[px, 0.25, pz]}>
      <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.25, 1.35, 0.36, 28]} />
        <meshStandardMaterial color="#C9CCD6" />
      </mesh>
      <mesh position={[0, 0.34, 0]}>
        <cylinderGeometry args={[1.08, 1.08, 0.04, 28]} />
        <meshStandardMaterial color="#7FB7E3" transparent opacity={0.85} />
      </mesh>
      <mesh position={[0, 0.7, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.2, 0.75, 12]} />
        <meshStandardMaterial color="#C9CCD6" />
      </mesh>
      <mesh position={[0, 1.08, 0]} castShadow>
        <cylinderGeometry args={[0.5, 0.3, 0.14, 20]} />
        <meshStandardMaterial color="#C9CCD6" />
      </mesh>
      <mesh position={[0, 1.16, 0]}>
        <cylinderGeometry args={[0.42, 0.42, 0.03, 20]} />
        <meshStandardMaterial color="#9CCBEE" />
      </mesh>
    </group>
  )
}

// Letrero de la marca detrás de recepción, dibujado en un canvas.
function Letrero({ x, y }) {
  const textura = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 160
    const c = canvas.getContext('2d')
    c.fillStyle = '#161A4B'
    c.fillRect(0, 0, 512, 160)
    c.fillStyle = '#FFFFFF'
    c.font = 'bold 92px "Plus Jakarta Sans", system-ui, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('T’MO', 256, 84)
    const t = new CanvasTexture(canvas)
    t.colorSpace = SRGBColorSpace
    return t
  }, [])
  const [px, pz] = aMundo(x, y)
  return (
    <group position={[px, 0, pz]}>
      <mesh position={[0, 1.55, 0]} castShadow>
        <boxGeometry args={[3.2, 1, 0.12]} />
        <meshStandardMaterial attach="material-0" color="#161A4B" />
        <meshStandardMaterial attach="material-1" color="#161A4B" />
        <meshStandardMaterial attach="material-2" color="#161A4B" />
        <meshStandardMaterial attach="material-3" color="#161A4B" />
        <meshStandardMaterial attach="material-4" map={textura} />
        <meshStandardMaterial attach="material-5" color="#161A4B" />
      </mesh>
      {[-1.2, 1.2].map((dx) => (
        <mesh key={dx} position={[dx, 0.52, 0]} castShadow>
          <boxGeometry args={[0.1, 1.05, 0.1]} />
          <meshStandardMaterial color="#5C6275" />
        </mesh>
      ))}
    </group>
  )
}

function Futbolito({ x, y }) {
  const [px, pz] = aMundo(x, y)
  return (
    <group position={[px, 0, pz]}>
      <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.3, 1.1]} />
        <meshStandardMaterial color="#6B4A2E" />
      </mesh>
      <mesh position={[0, 1.01, 0]}>
        <boxGeometry args={[1.7, 0.02, 0.9]} />
        <meshStandardMaterial color="#3E9A57" />
      </mesh>
      {[-0.75, 0.75].flatMap((dx) => [-0.4, 0.4].map((dz) => (
        <mesh key={`${dx}${dz}`} position={[dx, 0.35, dz]} castShadow>
          <boxGeometry args={[0.1, 0.7, 0.1]} />
          <meshStandardMaterial color="#4A3220" />
        </mesh>
      )))}
      {[-0.6, -0.2, 0.2, 0.6].map((dx) => (
        <mesh key={dx} position={[dx, 1.1, 0]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.025, 0.025, 1.5, 6]} />
          <meshStandardMaterial color="#B9BCC9" />
        </mesh>
      ))}
    </group>
  )
}
