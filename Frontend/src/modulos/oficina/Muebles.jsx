import { useLoader } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { Box3, CanvasTexture, InstancedMesh, Matrix4, SRGBColorSpace, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

import { SILLAS_JUNTAS } from './datos'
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
  // Cafetería
  m('kitchenFridgeLarge', 5, 3.5),
  ...[11, 15.5, 20, 24.5].map((x) => m('kitchenCabinet', x, 3.5)),
  m('kitchenCoffeeMachine', 15.5, 3.6, { alto: 1.09 }),
  ...[9, 13.5, 18, 22.5].map((x) => m('kitchenBar', x, 12)),
  ...[9, 13.5, 18, 22.5].map((x) => m('stoolBar', x, 15)),
  m('tableRound', 9, 21), m('tableRound', 22, 21),
  // Biblioteca
  ...[35, 41, 47, 53].map((x) => m('bookcaseClosedWide', x, 1.5)),
  m('bookcaseOpen', 58, 1.5), m('rugRectangle', 45, 15), m('loungeSofa', 42, 20, { giro: 2 }), m('tableCoffee', 42, 15),
  m('loungeChair', 52, 13, { giro: 3 }), m('loungeChair', 52, 18, { giro: 3 }), m('lampRoundFloor', 57, 22),
  m('plantSmall1', 34, 23),
  // Sala de juntas
  ...SILLAS_JUNTAS.map((s) => m('chair', s.x, s.y, { giro: s.giro })),
  m('cabinetTelevision', 80, 1.6), m('televisionModern', 80, 1.6, { alto: 0.81 }),
  m('pottedPlant', 64, 3.5), m('pottedPlant', 96, 3.5),
  // Patio
  m('tree_oak', 43, 41, { escala: 2.6, alto: ALTO_PATIO }), m('tree_default', 57, 58, { escala: 2.2, alto: ALTO_PATIO }),
  ...[[38, 36], [60, 36], [38, 61], [60, 61]].map(([x, y]) => planta('plant_bushLarge', x, y)),
  ...[[41, 52, 'flower_redA'], [44, 56, 'flower_yellowA'], [55, 40, 'flower_purpleA'], [58, 46, 'flower_redA'],
    [47, 60, 'flower_yellowA'], [39, 46, 'flower_purpleA']].map(([x, y, n]) => planta(n, x, y)),
  planta('rock_smallA', 60, 52), planta('plant_bush', 37, 55),
  m('benchCushion', 41, 60.5, { giro: 2, alto: ALTO_PATIO }), m('benchCushion', 53, 60.5, { giro: 2, alto: ALTO_PATIO }),
  m('benchCushion', 60.5, 43, { giro: 3, alto: ALTO_PATIO }),
  // Recepción
  m('desk', 46, 86), m('desk', 54, 86), m('computerScreen', 50, 85.5, { giro: 2, alto: 0.99 }), m('chairDesk', 50, 83),
  m('pottedPlant', 42, 97), m('pottedPlant', 58, 97), m('loungeChair', 37, 93, { giro: 1 }), m('loungeChair', 37, 88, { giro: 1 }),
  // Sala de juegos
  m('loungeSofaLong', 76, 93, { giro: 1 }), m('tableCoffee', 80, 93),
  m('cabinetTelevision', 92, 95, { giro: 2 }), m('televisionModern', 92, 95, { giro: 2, alto: 0.81 }),
  m('pottedPlant', 96, 80),
  // Plantas en las esquinas
  m('pottedPlant', 4, 95), m('pottedPlant', 28, 32), m('pottedPlant', 96, 32), m('pottedPlant', 66, 76),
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
      lista.push({ geometria: nodo.geometry, material: nodo.material, matriz: base.clone().multiply(nodo.matrixWorld) })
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

export default memo(function Muebles({ puestos }) {
  const gltf = useLoader(GLTFLoader, urlModelos)
  const partes = useMemo(() => partesDe(gltf), [gltf])
  const colocaciones = useMemo(() => [...puestos.flatMap(puesto), ...FIJOS], [puestos])
  return (
    <group>
      <Instancias partes={partes} colocaciones={colocaciones} />
      <MesaJuntas />
      <Fuente x={51} y={49} />
      <Letrero x={50} y={81} />
      <Futbolito x={85} y={86} />
    </group>
  )
})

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
