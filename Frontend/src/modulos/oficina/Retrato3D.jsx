import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { Mascota, Persona } from './Personaje'

// Postura del retrato según lo que hace el agente en la oficina
const POSES = { 'Tomando café': 'cafe', Leyendo: 'lee', Platicando: 'platica', 'En reunión': 'platica',
  'De fiesta': 'baila', Bailando: 'baila', 'Tomando soda': 'soda', Comiendo: 'come', 'Sirviendo café': 'cafe',
  'Buscando un libro': 'lee', Dormido: 'duerme' }

// El mismo monito 3D de la oficina, de tres cuartos y animado en su lugar, para la ficha del agente
export default function Retrato3D({ actor, estado, grande = false }) {
  const mascota = actor.tipo === 'mascota'
  const leer = () => ({ pose: POSES[estado] ?? 'pie' })
  // Centro y acercamiento: la persona mide unos 2 de alto y la mascota menos de 1
  const centro = mascota ? 0.38 : 1.05
  const zoom = grande ? (mascota ? 230 : 225) : (mascota ? 120 : 56)
  return (
    <Canvas orthographic dpr={[1, 2]} gl={{ alpha: true }} aria-hidden="true"
      camera={{ position: [2.4, centro + 1.4, 4], zoom, near: -50, far: 50 }}
      onCreated={({ camera }) => camera.lookAt(0, centro, 0)}>
      <ambientLight intensity={1.1} />
      <hemisphereLight color="#FFFFFF" groundColor="#B8BCCB" intensity={0.5} />
      <directionalLight position={[3, 6, 5]} intensity={1.8} />
      {grande && <ControlesRetrato target={centro} />}
      <group rotation-y={-0.15}>
        {mascota
          ? <Mascota color={actor.color} especie={actor.especie} leer={leer} />
          : <Persona apariencia={actor.apariencia} leer={leer} />}
      </group>
    </Canvas>
  )
}

// Permite arrastrar el retrato para ver la espalda sin salir del modal; la rueda no hace zoom.
function ControlesRetrato({ target }) {
  const { camera, gl } = useThree()
  const controles = useMemo(() => new OrbitControls(camera, gl.domElement), [camera, gl])
  useEffect(() => {
    controles.target.set(0, target, 0)
    controles.enableZoom = false
    controles.enablePan = false
    controles.enableDamping = true
    controles.dampingFactor = 0.08
    controles.rotateSpeed = 0.7
    controles.minPolarAngle = Math.PI / 2 - 0.65
    controles.maxPolarAngle = Math.PI / 2 + 0.25
    controles.update()
    return () => controles.dispose()
  }, [controles, target])
  return null
}
