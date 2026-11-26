import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei/web/Html'
import { useLayoutEffect, useRef, useState } from 'react'

import { MUROS, ZONAS } from './datos'

// Escena isométrica de la oficina. El plano lógico va de 0 a 100 en cada eje y se convierte a metros:
// x hacia la derecha y «y» hacia el frente (eje z de Three.js), con el centro del plano en el origen.
const ESCALA = 0.3
const LADO = 100 * ESCALA
const ALTO_MURO = 2.2
const GROSOR_MURO = 0.15

const aMundo = (x, y) => [(x - 50) * ESCALA, (y - 50) * ESCALA]

const PISOS = {
  madera: '#D2A877',
  alfombra: '#BCC9E8',
  baldosa: '#F3EEE6',
  pasto: '#7DB862',
}

const COLOR_ESTADO = {
  Trabajando: 'var(--p)', 'En línea': 'var(--p)', Caminando: 'var(--tenue)',
}

export default function Escena3D({ actores, posiciones, estado, onElegir }) {
  return (
    <Canvas orthographic shadows dpr={[1, 2]} camera={{ position: [40, 40, 40], zoom: 20, near: -100, far: 300 }}
      onCreated={({ camera }) => camera.lookAt(0, 0, 0)}>
      <color attach="background" args={['#F4F5FA']} />
      <Encuadre />
      <ambientLight intensity={1.05} />
      <hemisphereLight args={['#FFFFFF', '#B8BCCB', 0.6]} />
      <directionalLight position={[18, 30, 12]} intensity={2.1} castShadow
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-24} shadow-camera-right={24}
        shadow-camera-top={24} shadow-camera-bottom={-24} shadow-bias={-0.0005} />

      <Suelo />
      {ZONAS.map((zona) => <Zona key={zona.id} zona={zona} />)}
      {MUROS.map((muro, i) => <Muro key={i} muro={muro} />)}

      {actores.map((actor) => (
        <Actor key={actor.id} actor={actor} posicion={posiciones[actor.id] ?? actor}
          estado={estado(actor)} onElegir={onElegir} />
      ))}
    </Canvas>
  )
}

// Ajusta el zoom de la cámara para que el edificio completo quepa en el lienzo.
function Encuadre() {
  const obtener = useThree((estado) => estado.get)
  const size = useThree((estado) => estado.size)
  useLayoutEffect(() => {
    const { camera } = obtener()
    const ancho = LADO * Math.SQRT2 + 1.5
    const alto = LADO * Math.SQRT2 * 0.58 + ALTO_MURO + 2
    camera.zoom = Math.min(size.width / ancho, size.height / alto)
    camera.updateProjectionMatrix()
  }, [obtener, size])
  return null
}

function Suelo() {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
      <planeGeometry args={[LADO + 1, LADO + 1]} />
      <meshStandardMaterial color="#D5D8E2" />
    </mesh>
  )
}

function Zona({ zona }) {
  const [cx, cz] = aMundo(zona.x + zona.w / 2, zona.y + zona.h / 2)
  const [ex, ez] = aMundo(zona.x, zona.y + zona.h)
  const alto = zona.piso === 'pasto' ? 0.25 : 0.06
  return (
    <group>
      <mesh position={[cx, alto / 2, cz]} receiveShadow>
        <boxGeometry args={[zona.w * ESCALA, alto, zona.h * ESCALA]} />
        <meshStandardMaterial color={PISOS[zona.piso] ?? PISOS.baldosa} />
      </mesh>
      {zona.piso === 'pasto' && (
        <mesh position={[cx, 0.06, cz]}>
          <boxGeometry args={[zona.w * ESCALA + 0.3, 0.12, zona.h * ESCALA + 0.3]} />
          <meshStandardMaterial color="#B9BCC9" />
        </mesh>
      )}
      <Html position={[ex + 0.3, alto + 0.02, ez - 0.3]} zIndexRange={[2, 0]} className="oficina-zona-etiqueta"
        style={{ '--zona-color': zona.color }}>
        {zona.nombre}
      </Html>
    </group>
  )
}

function Muro({ muro }) {
  const [x1, z1] = aMundo(muro.x1, muro.y1)
  const [x2, z2] = aMundo(muro.x2, muro.y2)
  const largo = Math.hypot(x2 - x1, z2 - z1)
  const angulo = -Math.atan2(z2 - z1, x2 - x1)
  const vidrio = muro.tipo === 'vidrio'
  return (
    <group position={[(x1 + x2) / 2, 0, (z1 + z2) / 2]} rotation-y={angulo}>
      {vidrio ? (
        <>
          <mesh position={[0, ALTO_MURO / 2, 0]}>
            <boxGeometry args={[largo, ALTO_MURO, 0.05]} />
            <meshStandardMaterial color="#BFD6EA" transparent opacity={0.28} depthWrite={false} />
          </mesh>
          <mesh position={[0, ALTO_MURO, 0]}>
            <boxGeometry args={[largo, 0.06, 0.1]} />
            <meshStandardMaterial color="#5C6275" />
          </mesh>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[largo, 0.06, 0.1]} />
            <meshStandardMaterial color="#5C6275" />
          </mesh>
        </>
      ) : (
        <mesh position={[0, ALTO_MURO / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[largo + GROSOR_MURO, ALTO_MURO, GROSOR_MURO]} />
          <meshStandardMaterial color="#F7F7FA" />
        </mesh>
      )}
    </group>
  )
}

// Personaje provisional de bloques; en la siguiente etapa se reemplaza por los modelos definitivos.
// La posición objetivo llega del motor cada 50 ms y aquí se interpola cuadro a cuadro.
function Actor({ actor, posicion, estado, onElegir }) {
  const grupo = useRef()
  const cuerpo = useRef()
  const [encima, setEncima] = useState(false)
  const [px, pz] = aMundo(posicion.x, posicion.y)
  const mascota = actor.tipo === 'mascota'
  const personal = actor.tipo === 'personal'

  useFrame((_, delta) => {
    const g = grupo.current
    if (!g) return
    const dx = px - g.position.x
    const dz = pz - g.position.z
    const factor = 1 - Math.exp(-delta * 10)
    g.position.x += dx * factor
    g.position.z += dz * factor
    if (Math.hypot(dx, dz) > 0.01) {
      const meta = Math.atan2(dx, dz)
      let giro = meta - g.rotation.y
      giro = Math.atan2(Math.sin(giro), Math.cos(giro))
      g.rotation.y += giro * Math.min(1, delta * 8)
    }
    if (cuerpo.current) {
      const caminando = estado === 'Caminando'
      cuerpo.current.position.y = caminando ? Math.abs(Math.sin(performance.now() / 110)) * 0.06 : 0
    }
  })

  const elegir = (e) => { e.stopPropagation(); onElegir(actor) }
  const sobre = (valor) => (e) => { e.stopPropagation(); setEncima(valor); document.body.style.cursor = valor ? 'pointer' : '' }
  const escala = personal ? 1.1 : 1.25

  return (
    <group ref={grupo} position={[px, 0, pz]}>
      <group ref={cuerpo} scale={escala} onClick={elegir} onPointerOver={sobre(true)} onPointerOut={sobre(false)}>
        {mascota ? <CuerpoMascota color={actor.color} /> : <CuerpoPersona color={actor.color} resaltado={encima} />}
      </group>
      <Html position={[0, mascota ? 0.9 : 2.05 * escala, 0]} center zIndexRange={[4, 2]}>
        <button type="button" className={`oficina-pildora${encima ? ' activa' : ''}`} onClick={() => onElegir(actor)}
          aria-label={`${actor.nombre}: ${estado}`} title={`${actor.nombre} · ${estado}`}>
          <i style={{ background: COLOR_ESTADO[estado] ?? 'var(--ok)' }} />
          {actor.etiqueta ?? actor.nombre}
          {actor.lider && <span aria-label="Líder de departamento">★</span>}
        </button>
      </Html>
    </group>
  )
}

function Bloque({ tam, pos, color }) {
  return (
    <mesh position={pos} castShadow>
      <boxGeometry args={tam} />
      <meshStandardMaterial color={color} />
    </mesh>
  )
}

function CuerpoPersona({ color, resaltado }) {
  return (
    <group>
      <Bloque tam={[0.16, 0.6, 0.18]} pos={[-0.11, 0.3, 0]} color="#2B3040" />
      <Bloque tam={[0.16, 0.6, 0.18]} pos={[0.11, 0.3, 0]} color="#2B3040" />
      <Bloque tam={[0.48, 0.62, 0.28]} pos={[0, 0.91, 0]} color={resaltado ? '#3C66C8' : color} />
      <Bloque tam={[0.36, 0.36, 0.34]} pos={[0, 1.42, 0]} color="#E8B98C" />
      <Bloque tam={[0.38, 0.12, 0.36]} pos={[0, 1.64, -0.01]} color="#34303D" />
    </group>
  )
}

function CuerpoMascota({ color }) {
  return (
    <group>
      <Bloque tam={[0.3, 0.24, 0.5]} pos={[0, 0.24, 0]} color={color} />
      <Bloque tam={[0.24, 0.22, 0.22]} pos={[0, 0.42, 0.3]} color={color} />
      <Bloque tam={[0.06, 0.24, 0.06]} pos={[0, 0.4, -0.28]} color={color} />
    </group>
  )
}
