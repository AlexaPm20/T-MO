import { useFrame, useLoader } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry, Box3, CanvasTexture, Color, CylinderGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, SphereGeometry, SRGBColorSpace, Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

import {
  BANCAS_PATIO, BANCOS_BARRA, BARRA_Y, BILLAR, CAFETERA_LUGAR, CAMA_MEDIDAS, CUADROS_CAFE, camasParaSlots, FUENTE,
  FUTBOLITO, GABINETES_CAFE, HOCKEY, JUEGOS, LIBREROS, MACETAS, MAQUINAS, MAQUINAS_JUEGOS, MESA_LECTURA, MESAS_CAFE,
  MODULOS_BARRA, PINGPONG, REFRI_LUGAR, SILLAS_CAFE, SILLAS_JUNTAS, SILLONES_CAFE, SILLONES_LECTURA, SOFA_JUEGOS,
  SOFA_LECTURA, SOFAS_RECEPCION,
} from './datos'
import urlModelos from './modelos/oficina.glb?url'
import urlKaykit from './modelos/kaykit.glb?url'
import { aMundo, ESCALA as ESCALA_PLANO } from './plano'

// Muebles y vegetación de la oficina. Los modelos son de Kenney (Furniture Kit y Nature Kit, CC0) y de KayKit (Furniture
// Bits, CC0: sillones, sillas, mesas, lámpara, tapete, cactus y cuadros), cada paquete unido en un GLB (una escena por
// modelo, con vértices cuantizados). Cada tipo de mueble se dibuja como instancias: una sola
// llamada de dibujo por pieza, sin importar cuántas copias haya. La fuente, el futbolito, la mesa de ping-pong, las
// máquinas de la biblioteca y la mesa de juntas se arman con figuras simples (geometrías compartidas).
const ESCALA_MUEBLE = 2.6
const ESCALA_PLANTA = 3
const ALTO_PATIO = 0.25
const COLOR_COJIN = '#7083C2'

// Colocación de un modelo con su base centrada en (x, y) del plano: «giro» en cuartos de vuelta, «alto» lo sube.
const m = (nombre, x, y, extra = {}) => ({ nombre, x, y, giro: 0, escala: ESCALA_MUEBLE, alto: 0, ...extra })
const planta = (nombre, x, y, extra = {}) => m(nombre, x, y, { escala: ESCALA_PLANTA, alto: ALTO_PATIO, ...extra })
// Modelo de KayKit: sus medidas son distintas a las de Kenney, así que cada uno lleva su propia escala.
const k = (nombre, x, y, escala, extra = {}) => m(nombre, x, y, { escala, ...extra })
// Escalas de KayKit para que cada pieza mida lo mismo que la de Kenney a la que reemplaza
const KK = { sillon: 0.71, sofa: 0.85, silla: 0.85, mesaBaja: 0.72, lampara: 0.9, tapete: 1.36, cactus: 1.35, cactusChico: 1.4, cuadro: 0.9 }
// Maceta de la oficina: cactus de KayKit, alternando los dos modelos
let macetas = 0
const maceta = (x, y) => k(macetas++ % 2 ? 'cactus_medium_B' : 'cactus_medium_A', x, y, KK.cactus)

// Escritorio de cada integrante: (x, y) es la silla, donde se sienta su agente mirando a la computadora.
// El escritorio del plano mide 2.4 × 1.8 m y queda detrás de la silla, con el equipo junto al borde trasero.
const puesto = ({ x, y }) => [
  m('desk', x, y - 4.3, { giro: 2 }),
  m('computerScreen', x, y - 6.0, { giro: 0, alto: 0.99 }),
  m('computerKeyboard', x, y - 3.0, { giro: 0, alto: 0.99 }),
  m('chairDesk', x, y, { giro: 2 }),
]

const FIJOS = [
  // Cafetería: refrigerador y gabinetes contra la pared superior, barra con taburetes, una mesa con cuatro sillas
  // y tres sillones pegados a la pared derecha.
  m('kitchenFridgeLarge', ...REFRI_LUGAR),
  ...GABINETES_CAFE.map((x) => m('kitchenCabinet', x, 1.5)),
  m('kitchenCoffeeMachine', ...CAFETERA_LUGAR, { alto: 1.09 }),
  ...MODULOS_BARRA.map((x) => m('kitchenBar', x, BARRA_Y)),
  ...BANCOS_BARRA.map(({ x, y }) => m('stoolBar', x, y, { giro: 2, escala: ESCALA_MUEBLE * 0.8 })),
  ...MESAS_CAFE.map(([x, y]) => m('tableRound', x, y)),
  ...SILLAS_CAFE.map((s) => k('chair_A_wood', s.x, s.y, KK.silla, { giro: s.giro })),
  ...SILLONES_CAFE.map((s) => k('armchair_pillows', s.x, s.y, KK.sillon, { giro: s.giro })),
  // Decoración de la esquina izquierda de la cafetería.
  ...CUADROS_CAFE.map(([x, y, giro], i) => k(i % 2 ? 'pictureframe_large_A' : 'pictureframe_large_B',
    x, y, KK.cuadro, { alto: 1.45, giro })),
  // Biblioteca: tres asientos en U alrededor de la mesa baja, libreros, lámpara y máquinas.
  ...LIBREROS.map((l) => m(l.modelo, l.x, l.y)),
  k('couch_pillows', SOFA_LECTURA.x, SOFA_LECTURA.y, KK.sofa, { giro: SOFA_LECTURA.giro }),
  ...SILLONES_LECTURA.map((s) => k('couch_pillows', s.x, s.y, KK.sofa, { giro: s.giro })),
  k('table_low', ...MESA_LECTURA, KK.mesaBaja),
  k('lamp_standing', 59.5, 6.5, KK.lampara),
  // Sala de juntas
  ...SILLAS_JUNTAS.map((s) => k('chair_B', s.x, s.y, KK.silla, { giro: s.giro })),
  m('cabinetTelevision', 94, 2.65), m('televisionModern', 94, 2.65, { alto: 0.81 }),
  // Cuadros en la pared del fondo, a los lados de la TV
  k('pictureframe_large_B', 75.5, 2.15, KK.cuadro, { alto: 1.0 }),
  k('pictureframe_large_A', 112.5, 2.15, KK.cuadro, { alto: 1.0 }),
  // Patio normal: 4 árboles, 2 arbustos, 2 flores y 4 sofás alrededor de la fuente.
  m('tree_oak', 39, 35.2, { escala: 2.6, alto: ALTO_PATIO }), m('tree_default', 61, 35.2, { escala: 2.2, alto: ALTO_PATIO }),
  m('tree_oak', 38.8, 70.2, { escala: 2.2, alto: ALTO_PATIO }), m('tree_default', 61, 70.2, { escala: 2.0, alto: ALTO_PATIO }),
  ...[[44, 34.2], [56, 34.2]].map(([x, y]) => planta('plant_bushLarge', x, y)),
  ...[[39.5, 49.8, 'flower_purpleA'], [60.5, 49.8, 'flower_redA']].map(([x, y, n]) => planta(n, x, y)),
  ...BANCAS_PATIO.map((b) => k('couch_pillows', b.x, b.y, KK.sofa, { giro: b.giro, alto: ALTO_PATIO })),
  // Recepción: escritorio centrado, silla frente a la computadora, teléfono a mano y sofás/sillones alrededor.
  m('desk', 50, 93, { giro: 2 }), m('computerScreen', 47.7, 92.6, { giro: 2, alto: 0.99 }),
  m('computerKeyboard', 48.5, 91.9, { giro: 2, alto: 0.99 }), m('chairDesk', 48.6, 89.2, { giro: 0 }),
  ...SOFAS_RECEPCION.map((s) => (s.modelo === 'sofa'
    ? k('couch_pillows', s.x, s.y, KK.sofa, { giro: s.giro })
    : k('armchair_pillows', s.x, s.y, KK.sillon, { giro: s.giro }))),
  // Sala de juegos: sofá y decoración (las cuatro mesas se arman aparte).
  k('couch_pillows', SOFA_JUEGOS.x, SOFA_JUEGOS.y, KK.sofa, { giro: SOFA_JUEGOS.giro }),
  // Plantas PL1–PL15 del plano (PL14 eliminada).
  ...MACETAS.map(([x, y]) => maceta(x, y)),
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
  const [kenney, kaykit] = useLoader(GLTFLoader, [urlModelos, urlKaykit])
  const partes = useMemo(() => ({ ...partesDe(kenney), ...partesDe(kaykit) }), [kenney, kaykit])
  const fijas = useMemo(() => ({ ...partes, kitchenFridgeLarge: partes.kitchenFridgeLarge?.filter((p) => !p.puerta) }), [partes])
  const colocaciones = useMemo(() => [...puestos.flatMap(puesto), ...FIJOS], [puestos])
  return (
    <group>
      <Instancias partes={fijas} colocaciones={colocaciones} />
      <PuertaRefri partes={partes.kitchenFridgeLarge ?? []} posiciones={posiciones} />
      <Vapor posiciones={posiciones} />
      <Libros />
      <AlfombraBiblioteca />
      <MesaJuntas />
      <Camas camas={camasParaSlots(puestos.map((p) => p.camaSlot))} />
      <Fuente x={FUENTE[0]} y={FUENTE[1]} />
      <Letrero x={50} y={83.6} />
      <Futbolito x={FUTBOLITO.x} y={FUTBOLITO.y} posiciones={posiciones} />
      <PingPong posiciones={posiciones} />
      <Hockey />
      <Billar />
      {MAQUINAS.map((maquina) => <Maquina key={maquina.id} maquina={maquina} posiciones={posiciones} />)}
      {MAQUINAS_JUEGOS.map((maquina) => <Maquina key={maquina.id} maquina={maquina} posiciones={posiciones} />)}
    </group>
  )
})

// Alfombra beige de la biblioteca: una superficie plana pegada al piso, no un objeto elevado.
function AlfombraBiblioteca() {
  const [px, pz] = aMundo(50, 13.5)
  return (
    <mesh rotation-x={-Math.PI / 2} position={[px, 0.065, pz]} receiveShadow>
      <planeGeometry args={[5.6, 4.2]} />
      <meshStandardMaterial color="#D8C5A8" roughness={0.95} />
    </mesh>
  )
}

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
// La bisagra va en la esquina del cuerpo (su orilla derecha, en la cara del frente donde se apoya la puerta): así la
// puerta cierra exacta y, abierta, queda pegada al costado del refri, paralela a él.
const ABIERTA = Math.PI / 2 - 0.06
const cajaDe = (lista) => {
  const caja = new Box3()
  for (const p of lista) {
    p.geometria.computeBoundingBox()
    caja.union(p.geometria.boundingBox.clone().applyMatrix4(p.matriz))
  }
  return caja
}
function PuertaRefri({ partes, posiciones }) {
  const pivote = useRef()
  const interior = useRef()
  const angulo = useRef(0)
  const armado = useMemo(() => {
    const puerta = partes.filter((p) => p.puerta)
    if (!puerta.length) return null
    const caja = cajaDe(puerta)
    const cuerpo = cajaDe(partes.filter((p) => !p.puerta))
    const bisagra = new Vector3(Math.max(caja.max.x, cuerpo.max.x), 0, caja.min.z)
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
    const meta = enUso(posiciones, 'refri') ? ABIERTA : 0
    angulo.current += (meta - angulo.current) * Math.min(1, delta * 4)
    if (meta === 0 && angulo.current < 0.002) angulo.current = 0 // cierra exacta, sin quedar entreabierta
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

// Camas del dormitorio: cada una es un módulo independiente con patas, base, colchón, almohada, cobija,
// cabecera y su propio buró con lámpara. Se dibujan con una instancia por pieza (una llamada de dibujo para
// todas las camas), así el equipo puede crecer sin multiplicar el costo de la escena.
const CAJA_CAMA = new BoxGeometry(1, 1, 1)
const COLORES_COBIJA = ['#A9B7E6', '#B7A6D9', '#9FCBBE', '#E4B9A6']
const MATERIALES_CAMA = {
  madera: new MeshStandardMaterial({ color: '#B08A63', roughness: 0.8 }),
  cabecera: new MeshStandardMaterial({ color: '#8B6B4A', roughness: 0.8 }),
  colchon: new MeshStandardMaterial({ color: '#FFFDF8', roughness: 0.9 }),
  almohada: new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.9 }),
  cobija: new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.9 }),
  buro: new MeshStandardMaterial({ color: '#9A7654', roughness: 0.8 }),
  buroTapa: new MeshStandardMaterial({ color: '#7E6046', roughness: 0.75 }),
  lampara: new MeshStandardMaterial({ color: '#5C6275', roughness: 0.6 }),
  pantalla: new MeshStandardMaterial({ color: '#F5E6C8', roughness: 0.7 }),
  detalle: new MeshStandardMaterial({ color: '#5C6275', roughness: 0.7 }),
}

function Camas({ camas = [] }) {
  const mallas = useMemo(() => {
    if (!camas.length) return []
    const { largo, ancho, desplazamientoX } = CAMA_MEDIDAS
    const mitadLargo = largo / 2
    const mitadAncho = ancho / 2
    const lista = []
    const matriz = new Matrix4()
    const giroY = new Quaternion()
    const ejeY = new Vector3(0, 1, 0)
    const posicion = new Vector3()
    const escala = new Vector3()
    const color = new Color()

    const crear = (material, piezas, colorear = false) => {
      const malla = new InstancedMesh(CAJA_CAMA, material, camas.length * piezas.length)
      malla.castShadow = true
      malla.receiveShadow = true
      let n = 0
      camas.forEach((cama, indice) => {
        const [px, pz] = aMundo(cama.x, cama.y)
        const giro = cama.giro ?? 0
        const cos = Math.cos(giro)
        const sin = Math.sin(giro)
        // El módulo se corre hacia la cabecera: el monito queda acostado entre la base y la almohada.
        const cx = px + cos * desplazamientoX
        const cz = pz - sin * desplazamientoX
        giroY.setFromAxisAngle(ejeY, giro)
        for (const [ox, oy, oz, sx, sy, sz] of piezas) {
          matriz.compose(
            posicion.set(cx + ox * cos + oz * sin, oy, cz - ox * sin + oz * cos),
            giroY,
            escala.set(sx, sy, sz),
          )
          malla.setMatrixAt(n, matriz)
          if (colorear) malla.setColorAt(n, color.set(COLORES_COBIJA[indice % COLORES_COBIJA.length]))
          n += 1
        }
      })
      malla.computeBoundingSphere()
      lista.push(malla)
    }

    const patas = [
      [-mitadLargo + 0.12, 0.08, -mitadAncho + 0.1, 0.1, 0.16, 0.1],
      [mitadLargo - 0.12, 0.08, -mitadAncho + 0.1, 0.1, 0.16, 0.1],
      [-mitadLargo + 0.12, 0.08, mitadAncho - 0.1, 0.1, 0.16, 0.1],
      [mitadLargo - 0.12, 0.08, mitadAncho - 0.1, 0.1, 0.16, 0.1],
    ]
    crear(MATERIALES_CAMA.madera, patas)
    crear(MATERIALES_CAMA.madera, [[0, 0.25, 0, largo, 0.2, ancho]])
    crear(MATERIALES_CAMA.cabecera, [[mitadLargo + 0.1, 0.55, 0, 0.1, 0.8, ancho]])
    crear(MATERIALES_CAMA.colchon, [[0, 0.42, 0, largo - 0.1, 0.16, ancho - 0.06]])
    crear(MATERIALES_CAMA.almohada, [[0.62, 0.57, 0, 0.44, 0.14, ancho / 2]])
    crear(MATERIALES_CAMA.cobija, [[-0.3, 0.535, 0, 1.35, 0.05, ancho - 0.14]], true)
    crear(MATERIALES_CAMA.buro, [[0.92, 0.18, mitadAncho + 0.18, 0.42, 0.36, 0.32]])
    crear(MATERIALES_CAMA.buroTapa, [[0.92, 0.38, mitadAncho + 0.18, 0.46, 0.04, 0.36]])
    crear(MATERIALES_CAMA.detalle, [[0.92, 0.2, mitadAncho + 0.345, 0.26, 0.02, 0.012]])
    crear(MATERIALES_CAMA.lampara, [[0.92, 0.45, mitadAncho + 0.18, 0.05, 0.1, 0.05]])
    crear(MATERIALES_CAMA.pantalla, [[0.92, 0.56, mitadAncho + 0.18, 0.18, 0.12, 0.18]])
    return lista
  }, [camas])
  // Las geometrías y materiales son compartidos; solo se libera lo propio de cada instancia.
  useEffect(() => () => mallas.forEach((malla) => malla.dispose()), [mallas])
  return mallas.map((malla) => <primitive key={malla.uuid} object={malla} />)
}

function MesaJuntas() {
  const [cx, cz] = aMundo(94, 14)
  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[7.2, 0.1, 1.5]} />
        <meshStandardMaterial color="#F2F2F4" />
      </mesh>
      {[-3.3, 3.3].map((x) => (
        <mesh key={x} position={[x, 0.45, 0]} castShadow>
          <boxGeometry args={[0.15, 0.9, 1.1]} />
          <meshStandardMaterial color="#5C6275" />
        </mesh>
      ))}
    </group>
  )
}

function Fuente({ x, y }) {
  const [px, pz] = aMundo(x, y)
  return (
    // 30 % más pequeña que la fuente original; la colisión de datos.js se ajusta con el mismo factor.
    <group position={[px, 0.25, pz]} scale={0.7}>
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
      {/* Las dos caras del letrero llevan la textura, así el texto se lee desde cualquier ángulo de la cámara */}
      {[0.065, -0.065].map((z) => (
        <mesh key={z} position={[0, 1.55, z]}>
          <planeGeometry args={[3.05, 0.92]} />
          <meshBasicMaterial map={textura} side={DoubleSide} toneMapped={false} />
        </mesh>
      ))}
      {[-1.2, 1.2].map((dx) => (
        <mesh key={dx} position={[dx, 0.52, 0]} castShadow>
          <boxGeometry args={[0.1, 1.05, 0.1]} />
          <meshStandardMaterial color="#5C6275" />
        </mesh>
      ))}
    </group>
  )
}


// Figuras simples (futbolito, ping-pong y máquinas): geometrías y materiales compartidos entre todas las piezas.
const CAJA = CAJA_LIBRO
const CILINDRO = new CylinderGeometry(1, 1, 1, 14)
const materiales = new Map()
function mat(color, extra = {}) {
  const clave = `${color}:${JSON.stringify(extra)}`
  if (!materiales.has(clave)) materiales.set(clave, new MeshStandardMaterial({ color, ...extra }))
  return materiales.get(clave)
}
const Pieza = ({ color, extra, geometria = CAJA, sombra = true, ...props }) => (
  <mesh geometry={geometria} material={mat(color, extra)} castShadow={sombra} receiveShadow {...props} />
)

// Cuántos están jugando ahora en ese juego (con la postura del juego, no esperando a su rival).
function jugando(posiciones, juego) {
  const pose = JUEGOS[juego].pose
  const todas = posiciones?.current
  let n = 0
  for (const id in todas) {
    const p = todas[id]
    if (p?.juego === juego && p.pose === pose) n++
  }
  return n
}

// Futbolito: mueble de madera, cancha verde, porterías y cuatro barras con sus jugadores (dos equipos). Mientras
// alguien juega, las barras giran y se deslizan y la pelotita corre por la cancha.
const BARRAS = [-0.66, -0.22, 0.22, 0.66]
const EQUIPOS = ['#E5484D', '#244CA5']
function Futbolito({ x, y, posiciones }) {
  const barras = useRef([])
  const pelota = useRef()
  useFrame(({ clock }) => {
    const activo = jugando(posiciones, 'futbolito') > 0
    const t = clock.elapsedTime
    barras.current.forEach((barra, i) => {
      if (!barra) return
      barra.rotation.z = activo ? Math.sin(t * 7 + i * 1.3) * 0.75 : barra.rotation.z * 0.9
      barra.position.z = activo ? Math.sin(t * 3.1 + i * 2) * 0.1 : barra.position.z * 0.9
    })
    if (pelota.current) {
      pelota.current.visible = activo
      if (activo) pelota.current.position.set(Math.sin(t * 2.3) * 0.72, 1.045, Math.sin(t * 3.7 + 1) * 0.3)
    }
  })
  const [px, pz] = aMundo(x, y)
  return (
    <group position={[px, 0, pz]} rotation-y={FUTBOLITO.giro ?? 0}>
      <Pieza color="#6B4A2E" position={[0, 0.85, 0]} scale={[1.9, 0.3, 1.1]} />
      <Pieza color="#3E9A57" position={[0, 1.01, 0]} scale={[1.7, 0.02, 0.9]} sombra={false} />
      <Pieza color="#FFFFFF" position={[0, 1.021, 0]} scale={[0.012, 0.004, 0.9]} sombra={false} />
      {[-0.86, 0.86].map((dx) => <Pieza key={dx} color="#23262F" position={[dx, 1.04, 0]} scale={[0.04, 0.06, 0.3]} />)}
      {[-0.75, 0.75].flatMap((dx) => [-0.4, 0.4].map((dz) => (
        <Pieza key={`${dx}${dz}`} color="#4A3220" position={[dx, 0.35, dz]} scale={[0.1, 0.7, 0.1]} />
      )))}
      {BARRAS.map((dx, i) => (
        <group key={dx} ref={(nodo) => { barras.current[i] = nodo }} position={[dx, 1.1, 0]}>
          <Pieza color="#B9BCC9" geometria={CILINDRO} rotation-x={Math.PI / 2} scale={[0.022, 1.5, 0.022]} />
          {[-0.7, 0.7].map((dz) => (
            <Pieza key={dz} color="#23262F" geometria={CILINDRO} position={[0, 0, dz]} rotation-x={Math.PI / 2}
              scale={[0.035, 0.1, 0.035]} />
          ))}
          {[-0.27, 0, 0.27].map((dz) => (
            <Pieza key={dz} color={EQUIPOS[i % 2]} position={[0, -0.02, dz]} scale={[0.045, 0.13, 0.06]} />
          ))}
        </group>
      ))}
      <mesh ref={pelota} geometry={BOLA} material={mat('#FFFFFF')} scale={0.025} visible={false} />
    </group>
  )
}

// Mesa de ping-pong: cubierta azul con líneas blancas, red con postes, patas y travesaños. Con alguien jugando, la
// pelotita va y viene botando en cada mitad; sin nadie, las dos paletas quedan sobre la mesa.
const ALTO_PING = 0.76
function PingPong({ posiciones }) {
  const pelota = useRef()
  const paletas = useRef()
  const largo = PINGPONG.largo * ESCALA_PLANO
  const ancho = PINGPONG.ancho * ESCALA_PLANO
  useFrame(({ clock }) => {
    const n = jugando(posiciones, 'pingpong')
    if (paletas.current) paletas.current.visible = n === 0
    const bola = pelota.current
    if (!bola) return
    bola.visible = n > 0
    if (!n) return
    // Cada cruce dura 1.1 s: bota en la mitad contraria y llega a la paleta del otro lado
    const ciclo = (clock.elapsedTime / 1.1) % 2
    const u = ciclo % 1
    const desde = ciclo < 1 ? -1 : 1
    const borde = largo / 2 + 0.25
    let alto
    if (u < 0.7) {
      const s = u / 0.7
      alto = 0.24 - 0.22 * s + Math.sin(Math.PI * s) * 0.2
    } else {
      const s = (u - 0.7) / 0.3
      alto = 0.02 + 0.2 * s + Math.sin(Math.PI * s) * 0.08
    }
    bola.position.set(desde * borde * (1 - 2 * u), ALTO_PING + alto, Math.sin(clock.elapsedTime * 1.7) * ancho * 0.25)
  })
  const [px, pz] = aMundo(PINGPONG.x, PINGPONG.y)
  const linea = ALTO_PING + 0.003
  return (
    <group position={[px, 0, pz]}>
      <Pieza color="#1F4E8C" position={[0, ALTO_PING - 0.02, 0]} scale={[largo, 0.04, ancho]} />
      {[-1, 1].map((lado) => (
        <group key={lado}>
          <Pieza color="#FFFFFF" position={[0, linea, lado * (ancho / 2 - 0.015)]} scale={[largo, 0.004, 0.02]}
            sombra={false} />
          <Pieza color="#FFFFFF" position={[lado * (largo / 2 - 0.015), linea, 0]} scale={[0.02, 0.004, ancho]}
            sombra={false} />
          {/* Patas y travesaño de cada mitad */}
          {[-1, 1].map((z) => (
            <Pieza key={z} color="#3A3F4E" position={[lado * (largo / 2 - 0.25), (ALTO_PING - 0.04) / 2, z * (ancho / 2 - 0.12)]}
              scale={[0.05, ALTO_PING - 0.04, 0.05]} />
          ))}
          <Pieza color="#3A3F4E" position={[lado * (largo / 2 - 0.25), 0.2, 0]} scale={[0.04, 0.04, ancho - 0.24]} />
          <Pieza color="#5C6275" position={[lado * 0.3, ALTO_PING - 0.07, 0]} scale={[0.05, 0.06, ancho - 0.2]} />
        </group>
      ))}
      <Pieza color="#FFFFFF" position={[0, linea, 0]} scale={[largo, 0.004, 0.01]} sombra={false} />
      {/* Red: malla translúcida, cinta blanca arriba y un poste a cada lado */}
      <Pieza color="#F4F5FA" extra={{ transparent: true, opacity: 0.55, depthWrite: false }} sombra={false}
        position={[0, ALTO_PING + 0.075, 0]} scale={[0.008, 0.15, ancho + 0.12]} />
      <Pieza color="#FFFFFF" position={[0, ALTO_PING + 0.152, 0]} scale={[0.014, 0.012, ancho + 0.12]} sombra={false} />
      {[-1, 1].map((z) => (
        <Pieza key={z} color="#23262F" geometria={CILINDRO} position={[0, ALTO_PING + 0.07, z * (ancho / 2 + 0.06)]}
          scale={[0.012, 0.17, 0.012]} />
      ))}
      <group ref={paletas}>
        {[[-0.55, 0.25, '#D8343F'], [0.6, -0.2, '#23262F']].map(([x, z, color]) => (
          <group key={x} position={[x, ALTO_PING + 0.008, z]} rotation-y={x * 1.4}>
            <Pieza color={color} geometria={CILINDRO} scale={[0.075, 0.012, 0.08]} sombra={false} />
            <Pieza color="#B97612" position={[0.11, 0, 0]} scale={[0.09, 0.016, 0.028]} sombra={false} />
          </group>
        ))}
      </group>
      <mesh ref={pelota} geometry={BOLA} material={mat('#FFFFFF')} scale={0.028} visible={false} castShadow />
    </group>
  )
}

// Mesa de air hockey: superficie clara, líneas centrales, porterías en los extremos y discos de los jugadores.
function Hockey() {
  const largo = HOCKEY.largo * ESCALA_PLANO
  const ancho = HOCKEY.ancho * ESCALA_PLANO
  const [px, pz] = aMundo(HOCKEY.x, HOCKEY.y)
  return (
    <group position={[px, 0, pz]}>
      <Pieza color="#6B4A2E" position={[0, 0.7, 0]} scale={[largo + 0.2, 0.14, ancho + 0.2]} />
      <Pieza color="#DDE8F4" position={[0, 0.785, 0]} scale={[largo, 0.025, ancho]} />
      <Pieza color="#4A78B8" position={[0, 0.8, 0]} scale={[largo, 0.004, 0.03]} sombra={false} />
      <Pieza color="#E5484D" position={[0, 0.8, 0]} scale={[0.035, 0.004, ancho]} sombra={false} />
      {[-1, 1].map((lado) => (
        <group key={lado}>
          <Pieza color="#23262F" position={[lado * (largo / 2 + 0.04), 0.82, 0]} scale={[0.06, 0.13, ancho * 0.72]} />
          {[-1, 1].map((z) => (
            <Pieza key={z} color="#3A3F4E" position={[lado * (largo / 2 - 0.3), 0.36, z * (ancho / 2 - 0.12)]}
              scale={[0.05, 0.7, 0.05]} />
          ))}
        </group>
      ))}
      {[-1, 1].map((lado) => (
        <Pieza key={`disco${lado}`} color={lado < 0 ? '#E5484D' : '#244CA5'} geometria={CILINDRO}
          position={[lado * largo * 0.2, 0.815, 0]} scale={[0.07, 0.018, 0.07]} sombra={false} />
      ))}
      <mesh geometry={BOLA} material={mat('#FFFFFF')} position={[0, 0.83, 0]} scale={0.03} />
    </group>
  )
}

// Mesa de billar: paño verde, barandillas de madera, seis troneras y bolas de colores.
const BOLAS_BILLAR = [
  [-0.7, 0.12, '#F2D24B'], [-0.55, -0.2, '#D8343F'], [0.28, 0.32, '#2A8A68'], [0.5, -0.28, '#244CA5'],
  [0.72, 0.05, '#23262F'], [-0.18, -0.45, '#FFFFFF'],
]
function Billar() {
  const largo = BILLAR.largo * ESCALA_PLANO
  const ancho = BILLAR.ancho * ESCALA_PLANO
  const [px, pz] = aMundo(BILLAR.x, BILLAR.y)
  return (
    <group position={[px, 0, pz]}>
      <Pieza color="#5A3A24" position={[0, 0.72, 0]} scale={[largo + 0.18, 0.18, ancho + 0.18]} />
      <Pieza color="#2F8A57" position={[0, 0.82, 0]} scale={[largo, 0.025, ancho]} />
      {[-1, 1].map((lado) => (
        <group key={lado}>
          <Pieza color="#6B4A2E" position={[lado * (largo / 2 - 0.035), 0.86, 0]} scale={[0.07, 0.07, ancho + 0.14]} />
          <Pieza color="#6B4A2E" position={[0, 0.86, lado * (ancho / 2 - 0.035)]} scale={[largo + 0.14, 0.07, 0.07]} />
          {[-1, 1].map((z) => <Pieza key={z} color="#23262F" position={[lado * (largo / 2 - 0.2), 0.865, z * (ancho / 2 - 0.2)]} geometria={BOLA} scale={0.06} sombra={false} />)}
          {[-1, 1].map((x) => <Pieza key={x} color="#23262F" position={[x * (largo / 2 - 0.2), 0.865, lado * (ancho / 2 - 0.2)]} geometria={BOLA} scale={0.06} sombra={false} />)}
        </group>
      ))}
      {[-1, 1].map((x) => <Pieza key={`p${x}`} color="#23262F" position={[x * (largo / 2 - 0.18), 0.865, 0]} geometria={BOLA} scale={0.06} sombra={false} />)}
      {BOLAS_BILLAR.map(([x, z, color]) => (
        <Pieza key={`${x}${z}`} color={color} position={[x, 0.85, z]} geometria={BOLA} scale={0.045} sombra={false} />
      ))}
    </group>
  )
}

// Máquinas de la biblioteca, sin marcas: cuerpo de color con una franja arriba, vitrina iluminada con productos de
// colores en cuatro repisas, panel con pantalla, teclado y monedero, y ranura de salida abajo. Al comprar, el
// producto avanza en su repisa, cae y aparece en la ranura hasta que lo recogen.
const ANCHO_MAQ = 0.9
const ALTO_MAQ = 1.9
const FONDO_MAQ = 0.8
const FRENTE = FONDO_MAQ / 2
const VITRINA = { x1: -0.4, x2: 0.18, y1: 0.52, y2: 1.68, z: 0.06 }
const REPISAS_MAQ = [0.56, 0.84, 1.12, 1.4]
const COLUMNAS_MAQ = [-0.33, -0.19, -0.05, 0.09]
const COLORES_PRODUCTO = {
  soda: ['#D8343F', '#2A8A68', '#F5B85A', '#8FA8FF', '#C9A9F5', '#FF938A'],
  papitas: ['#F5B85A', '#E5484D', '#5FD8AC', '#8FA8FF', '#B97612', '#C9A9F5'],
}
const FORMA_PRODUCTO = {
  soda: { geometria: CILINDRO, escala: [0.045, 0.14, 0.045] },
  papitas: { geometria: CAJA, escala: [0.11, 0.17, 0.05] },
}
const ELEGIDO = { fila: 2, columna: 1 }
const colorProducto = (id, fila, columna) => COLORES_PRODUCTO[id][(fila * 2 + columna) % COLORES_PRODUCTO[id].length]

function Maquina({ maquina, posiciones }) {
  const tipo = maquina.tipo ?? maquina.id
  const soda = tipo === 'soda'
  const cuerpo = soda ? '#244CA5' : '#5A2D7C'
  const franja = soda ? '#8FA8FF' : '#F5B85A'
  const { geometria, escala } = FORMA_PRODUCTO[tipo]
  const altoProducto = escala[1]
  const cae = useRef()
  const salida = useRef()
  const brillo = useRef()
  const productos = useMemo(() => {
    const { geometria: forma, escala: medida } = FORMA_PRODUCTO[tipo]
    const malla = new InstancedMesh(forma, new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.5 }),
      REPISAS_MAQ.length * COLUMNAS_MAQ.length)
    const matriz = new Matrix4()
    const color = new Color()
    REPISAS_MAQ.forEach((y, fila) => COLUMNAS_MAQ.forEach((x, columna) => {
      const i = fila * COLUMNAS_MAQ.length + columna
      matriz.makeScale(...medida)
      matriz.setPosition(x, y + medida[1] / 2 + 0.01, 0.24)
      malla.setMatrixAt(i, matriz)
      malla.setColorAt(i, color.set(colorProducto(tipo, fila, columna)))
    }))
    malla.computeBoundingSphere()
    return malla
  }, [tipo])
  const pantalla = useMemo(() => new MeshStandardMaterial({ color: '#1C3E2F', emissive: '#5FD8AC', emissiveIntensity: 0.5 }), [])
  useEffect(() => () => {
    productos.material.dispose()
    productos.dispose()
    pantalla.dispose()
  }, [productos, pantalla])

  const colorElegido = colorProducto(tipo, ELEGIDO.fila, ELEGIDO.columna)
  const yElegido = REPISAS_MAQ[ELEGIDO.fila] + altoProducto / 2 + 0.01
  useFrame(() => {
    let desde = null
    const todas = posiciones?.current
    for (const id in todas) {
      const p = todas[id]
      if (p?.uso === maquina.id && p.usoDesde != null) desde = p.usoDesde
    }
    const t = desde == null ? -1 : performance.now() - desde
    // La pantalla brilla mientras procesa la compra
    if (brillo.current) brillo.current.material.emissiveIntensity = t >= 0 && t < 1800 ? 1.1 + Math.sin(t / 60) * 0.3 : 0.5
    const producto = cae.current
    if (producto) {
      producto.visible = t >= 0 && t < 1750
      if (producto.visible) {
        // Primero avanza en la repisa (gira la espiral) y después cae al fondo de la vitrina
        const avance = Math.min(1, t / 1100)
        const caida = Math.max(0, (t - 1100) / 650)
        producto.position.set(COLUMNAS_MAQ[ELEGIDO.columna],
          Math.max(VITRINA.y1 + altoProducto / 2, yElegido - caida * caida * (yElegido - VITRINA.y1)), 0.24 + avance * 0.08)
        producto.rotation.z = caida * 1.4
      }
    }
    if (salida.current) salida.current.visible = t >= 1750
  })

  const [px, pz] = aMundo(maquina.x, maquina.y)
  const anchoVitrina = VITRINA.x2 - VITRINA.x1
  const altoVitrina = VITRINA.y2 - VITRINA.y1
  const cx = (VITRINA.x1 + VITRINA.x2) / 2
  const cy = (VITRINA.y1 + VITRINA.y2) / 2
  const hueco = FRENTE - VITRINA.z
  const panel = (ANCHO_MAQ / 2 + VITRINA.x2) / 2
  return (
    <group position={[px, 0, pz]} rotation-y={(maquina.giro * Math.PI) / 2}>
      {/* Cuerpo armado alrededor del hueco de la vitrina */}
      <Pieza color={cuerpo} position={[0, ALTO_MAQ / 2, (-FRENTE + VITRINA.z) / 2]}
        scale={[ANCHO_MAQ, ALTO_MAQ, FRENTE + VITRINA.z]} />
      <Pieza color={cuerpo} position={[(-ANCHO_MAQ / 2 + VITRINA.x1) / 2, ALTO_MAQ / 2, VITRINA.z + hueco / 2]}
        scale={[ANCHO_MAQ / 2 + VITRINA.x1, ALTO_MAQ, hueco]} />
      <Pieza color={cuerpo} position={[panel, ALTO_MAQ / 2, VITRINA.z + hueco / 2]}
        scale={[ANCHO_MAQ / 2 - VITRINA.x2, ALTO_MAQ, hueco]} />
      <Pieza color={cuerpo} position={[cx, VITRINA.y1 / 2, VITRINA.z + hueco / 2]} scale={[anchoVitrina, VITRINA.y1, hueco]} />
      <Pieza color={cuerpo} position={[cx, (VITRINA.y2 + ALTO_MAQ) / 2, VITRINA.z + hueco / 2]}
        scale={[anchoVitrina, ALTO_MAQ - VITRINA.y2, hueco]} />
      <Pieza color={franja} position={[0, ALTO_MAQ - 0.09, FRENTE + 0.003]} scale={[ANCHO_MAQ, 0.1, 0.006]} sombra={false} />
      <Pieza color="#23262F" position={[0, 0.025, 0]} scale={[ANCHO_MAQ + 0.02, 0.05, FONDO_MAQ + 0.02]} sombra={false} />
      {/* Vitrina: fondo iluminado, repisas, productos y el vidrio */}
      <Pieza color="#F4F8FF" extra={{ emissive: '#DCE8FF', emissiveIntensity: 0.55 }} sombra={false}
        position={[cx, cy, VITRINA.z + 0.004]} scale={[anchoVitrina, altoVitrina, 0.008]} />
      {REPISAS_MAQ.map((y) => (
        <Pieza key={y} color="#B8C6DA" position={[cx, y, VITRINA.z + hueco / 2]} scale={[anchoVitrina, 0.012, hueco]}
          sombra={false} />
      ))}
      <primitive object={productos} />
      <mesh ref={cae} geometry={geometria} material={mat(colorElegido)} scale={escala} visible={false} />
      <Pieza color="#DDEFFF" extra={{ transparent: true, opacity: 0.25, depthWrite: false, roughness: 0.1 }} sombra={false}
        position={[cx, cy, FRENTE - 0.004]} scale={[anchoVitrina, altoVitrina, 0.006]} />
      {/* Panel: pantalla, teclado de 3 x 4, monedero y ranura para billetes */}
      <mesh ref={brillo} geometry={CAJA} material={pantalla} position={[panel, 1.5, FRENTE + 0.004]} scale={[0.16, 0.07, 0.008]} />
      {[0, 1, 2, 3].flatMap((f) => [-1, 0, 1].map((c) => (
        <Pieza key={`${f}${c}`} color={f === 3 && c === 1 ? '#5FD8AC' : '#E6E8EF'} sombra={false}
          position={[panel + c * 0.05, 1.37 - f * 0.05, FRENTE + 0.006]} scale={[0.036, 0.036, 0.012]} />
      )))}
      <Pieza color="#1A1D26" position={[panel - 0.03, 1.08, FRENTE + 0.004]} scale={[0.02, 0.07, 0.008]} sombra={false} />
      <Pieza color="#1A1D26" position={[panel + 0.03, 1.0, FRENTE + 0.004]} scale={[0.1, 0.016, 0.008]} sombra={false} />
      {/* Ranura de salida con su tapa y el producto que cayó */}
      <Pieza color="#1A1D26" position={[cx, 0.3, FRENTE + 0.003]} scale={[0.42, 0.16, 0.006]} sombra={false} />
      <Pieza color="#4A5068" extra={{ transparent: true, opacity: 0.7 }} position={[cx, 0.34, FRENTE + 0.008]}
        scale={[0.4, 0.07, 0.006]} sombra={false} />
      <Pieza color={franja} position={[cx, 0.21, FRENTE + 0.02]} scale={[0.44, 0.02, 0.04]} sombra={false} />
      <group ref={salida} visible={false} position={[cx, 0.27, FRENTE + 0.01]} rotation-z={Math.PI / 2}>
        <mesh geometry={geometria} material={mat(colorElegido)} scale={escala} />
      </group>
    </group>
  )
}
