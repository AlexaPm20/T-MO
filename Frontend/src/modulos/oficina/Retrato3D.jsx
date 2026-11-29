import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo } from 'react'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import { Mascota, Persona } from './Personaje'

// Postura del retrato según lo que hace el agente en la oficina
const POSES = { 'Tomando café': 'cafe', Leyendo: 'lee', Platicando: 'platica', 'En reunión': 'platica',
  'De fiesta': 'baila', Bailando: 'baila', 'Tomando soda': 'soda', Comiendo: 'come', 'Sirviendo café': 'cafe',
  'Buscando un libro': 'lee', Dormido: 'duerme' }

// La cámara mira de frente al monito desde un poco arriba; el fondo es suficiente para verlo completo.
const FRENTE = { alto: 1.1, fondo: 4.8 }
const posicionFrente = (centro) => [0, centro + FRENTE.alto, FRENTE.fondo]

// El mismo monito 3D de la oficina, de frente y animado en su lugar, para la ficha del agente
export default function Retrato3D({ actor, estado, grande = false }) {
  const mascota = actor.tipo === 'mascota'
  const leer = () => ({ pose: POSES[estado] ?? 'pie' })
  // Centro y acercamiento: la persona mide unos 2 de alto y la mascota menos de 1
  const centro = mascota ? 0.45 : 1.25
  const zoom = grande ? (mascota ? 210 : 190) : (mascota ? 120 : 56)
  // Identidad del retrato: al cambiar de integrante se reinicia la cámara y no se hereda un giro de espaldas.
  const clave = actor.id ?? actor.usuario ?? actor.nombre ?? 'retrato'
  return (
    <Canvas orthographic dpr={[1, 2]} gl={{ alpha: true }} aria-hidden="true"
      camera={{ position: posicionFrente(centro), zoom, near: -50, far: 50 }}
      onCreated={({ camera }) => camera.lookAt(0, centro, 0)}>
      <ambientLight intensity={1.1} />
      <hemisphereLight color="#FFFFFF" groundColor="#B8BCCB" intensity={0.5} />
      <directionalLight position={[3, 6, 5]} intensity={1.8} />
      <CamaraFrente centro={centro} clave={clave} />
      {grande && <AjustarEncuadre />}
      {grande && <ControlesRetrato key={clave} target={centro} />}
      <group key={clave}>
        {mascota
          ? <Mascota color={actor.color} especie={actor.especie} leer={leer} />
          : <Persona apariencia={actor.apariencia} leer={leer} />}
      </group>
    </Canvas>
  )
}

// Devuelve la cámara a la vista frontal cada vez que cambia la persona; si antes se giró el retrato, no se conserva.
function CamaraFrente({ centro, clave }) {
  const { camera } = useThree()
  useLayoutEffect(() => {
    camera.position.set(...posicionFrente(centro))
    camera.lookAt(0, centro, 0)
    camera.updateProjectionMatrix()
  }, [camera, centro, clave])
  return null
}

// Ajusta el zoom al alto real del recuadro para que nunca se corte la cabeza ni el gorro.
function AjustarEncuadre() {
  const { camera, size } = useThree()
  useEffect(() => {
    if (!camera.isOrthographicCamera) return
    camera.zoom = Math.max(150, size.height / 3.7)
    camera.updateProjectionMatrix()
  }, [camera, size.height])
  return null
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
