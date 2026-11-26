import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Vector3 } from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'

import { ALTO_PATIO, MUROS, ZONAS } from './datos'
import Muebles from './Muebles'
import { Mascota, Persona } from './Personaje'
import { aMundo, ESCALA, LADO } from './plano'

// Escena isométrica de la oficina; las coordenadas del plano se convierten con plano.js.
// Las etiquetas (nombres de zona, píldoras y globos) son HTML en una capa encima del lienzo: en cada cuadro se
// proyecta su punto 3D a la pantalla y se mueve el elemento, sin redibujar React.
const ALTO_MURO = 2.2
const GROSOR_MURO = 0.15
const POSICION_CAMARA = [40, 40, 40]

const PISOS = {
  madera: '#D2A877',
  alfombra: '#BCC9E8',
  baldosa: '#F3EEE6',
  pasto: '#7DB862',
}

const COLOR_ESTADO = {
  Trabajando: 'var(--p)', 'En su escritorio': 'var(--tenue)', Caminando: 'var(--tenue)', Platicando: 'var(--a)',
  'En reunión': 'var(--a)', 'En reunión virtual': 'var(--a)', 'Atendiendo una petición': 'var(--p)',
  'Esperando aprobación': 'var(--warn)',
}

const PATIO = ZONAS.find((z) => z.id === 'patio')
const enPatio = ({ x, y }) => x >= PATIO.x && x <= PATIO.x + PATIO.w && y >= PATIO.y && y <= PATIO.y + PATIO.h
const alturaPiso = (zona) => (zona.piso === 'pasto' ? ALTO_PATIO : 0.06)

// Punto fijo de la etiqueta de cada zona: su esquina izquierda, sobre el piso.
const PUNTOS_ZONA = Object.fromEntries(ZONAS.map((zona) => {
  const [ex, ez] = aMundo(zona.x, zona.y + zona.h)
  return [zona.id, new Vector3(ex + 0.3, alturaPiso(zona) + 0.02, ez - 0.3)]
}))

export default function Escena3D({ actores, posiciones, resumen, onElegir, recentrar = 0 }) {
  const caja = useRef()
  // Registro de anclas (id del actor → objeto 3D sobre su cabeza) y etiquetas (id de actor o zona → elemento HTML).
  const registro = useMemo(() => crearRegistro(), [])
  const [encima, setEncima] = useState(null)
  const [visible, setVisible] = useState(true)
  // Los escritorios solo cambian si cambia el equipo.
  const puestos = useMemo(() => actores.filter((a) => a.tipo === 'persona').map(({ x, y }) => ({ x, y })), [actores])

  // Sin la oficina a la vista (se desplazó la página), el lienzo deja de dibujar.
  useEffect(() => {
    const observador = new IntersectionObserver(([entrada]) => setVisible(entrada.isIntersecting))
    observador.observe(caja.current)
    return () => observador.disconnect()
  }, [])

  const estado = (actor) => resumen[actor.id]?.estado ?? 'Descansando'

  return (
    <div ref={caja} className="oficina-escena">
      <Canvas orthographic shadows dpr={[1, 2]} frameloop={visible ? 'always' : 'never'}
        camera={{ position: POSICION_CAMARA, zoom: 20, near: -100, far: 300 }}
        onCreated={({ camera }) => camera.lookAt(0, 0, 0)}>
        <color attach="background" args={['#F4F5FA']} />
        <Camara recentrar={recentrar} />
        <ambientLight intensity={1.05} />
        <hemisphereLight args={['#FFFFFF', '#B8BCCB', 0.6]} />
        <directionalLight position={[18, 30, 12]} intensity={2.1} castShadow
          shadow-mapSize={[2048, 2048]} shadow-camera-left={-24} shadow-camera-right={24}
          shadow-camera-top={24} shadow-camera-bottom={-24} shadow-bias={-0.0005} />

        <Suelo />
        {ZONAS.map((zona) => <Zona key={zona.id} zona={zona} />)}
        {MUROS.map((muro, i) => <Muro key={i} muro={muro} />)}
        <Suspense fallback={null}>
          <Muebles puestos={puestos} />
        </Suspense>

        {actores.map((actor) => (
          <Actor key={actor.id} actor={actor} posiciones={posiciones} onElegir={onElegir} onEncima={setEncima}
            ancla={registro.ancla(actor.id)} />
        ))}
        <Proyector registro={registro} />
      </Canvas>

      <div className="oficina-capa">
        {ZONAS.map((zona) => (
          <span key={zona.id} ref={registro.etiqueta(zona.id)} className="oficina-zona-etiqueta"
            style={{ '--zona-color': zona.color }}>
            {zona.nombre}
          </span>
        ))}
        {actores.map((actor) => {
          const e = estado(actor)
          const globo = resumen[actor.id]?.globo
          return (
            <div key={actor.id} ref={registro.etiqueta(actor.id)} className="oficina-ancla">
              <div className="oficina-etiqueta">
                {globo && <p className="oficina-globo">{globo}</p>}
                <button type="button" className={`oficina-pildora${encima === actor.id ? ' activa' : ''}`}
                  onClick={() => onElegir(actor)}
                  aria-label={`${actor.nombre}: ${e}${actor.alerta ? ', con pendientes vencidos o incidentes' : ''}`}
                  title={`${actor.nombre} · ${e}`}>
                  <i style={{ background: COLOR_ESTADO[e] ?? 'var(--ok)' }} />
                  {actor.etiqueta ?? actor.nombre}
                  {actor.lider && <span aria-label="Líder del proyecto">★</span>}
                  {actor.alerta && <b className="oficina-alerta" aria-hidden="true">!</b>}
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function crearRegistro() {
  const anclas = new Map()
  const etiquetas = new Map()
  const guardar = (mapa, id) => (nodo) => {
    if (nodo) mapa.set(id, nodo)
    else mapa.delete(id)
  }
  return { anclas, etiquetas, ancla: (id) => guardar(anclas, id), etiqueta: (id) => guardar(etiquetas, id) }
}

// Mueve cada etiqueta HTML al punto de la pantalla que corresponde a su punto 3D.
function Proyector({ registro }) {
  const punto = useMemo(() => new Vector3(), [])
  useFrame(({ camera, size }) => {
    for (const [id, elemento] of registro.etiquetas) {
      const ancla = registro.anclas.get(id)
      if (ancla) ancla.getWorldPosition(punto)
      else if (PUNTOS_ZONA[id]) punto.copy(PUNTOS_ZONA[id])
      else continue
      punto.project(camera)
      const x = ((punto.x + 1) / 2) * size.width
      const y = ((1 - punto.y) / 2) * size.height
      elemento.style.setProperty('transform', `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`)
    }
  })
  return null
}

function zoomAjustado(size) {
  const ancho = LADO * Math.SQRT2 + 1.5
  const alto = LADO * Math.SQRT2 * 0.58 + ALTO_MURO + 2
  return Math.min(size.width / ancho, size.height / alto)
}

// Cámara fija en diagonal: se arrastra sobre el piso y se acerca con la rueda o pellizcando, sin girar.
// El encuadre inicial muestra el edificio completo; el centro de la vista no puede salir del edificio.
function Camara({ recentrar }) {
  const camera = useThree((estado) => estado.camera)
  const gl = useThree((estado) => estado.gl)
  const size = useThree((estado) => estado.size)
  const tamano = useRef(size)
  const controles = useRef(null)

  useLayoutEffect(() => {
    const c = new MapControls(camera, gl.domElement)
    c.enableRotate = false
    c.enableDamping = false
    c.zoomToCursor = true
    const limitar = () => {
      const limite = LADO / 2
      const x = Math.max(-limite, Math.min(limite, c.target.x))
      const z = Math.max(-limite, Math.min(limite, c.target.z))
      const dx = x - c.target.x
      const dz = z - c.target.z
      if (dx || dz) {
        c.target.x = x
        c.target.z = z
        c.object.position.x += dx
        c.object.position.z += dz
      }
    }
    c.addEventListener('change', limitar)
    controles.current = c
    return () => {
      c.removeEventListener('change', limitar)
      c.dispose()
      controles.current = null
    }
  }, [camera, gl])

  useLayoutEffect(() => {
    tamano.current = size
    const c = controles.current
    if (!c) return
    const ajuste = zoomAjustado(size)
    c.object.zoom = ajuste
    c.object.updateProjectionMatrix()
    c.minZoom = ajuste * 0.8
    c.maxZoom = ajuste * 5
  }, [camera, gl, size])

  useEffect(() => {
    const c = controles.current
    if (!recentrar || !c) return
    c.target.set(0, 0, 0)
    c.object.position.set(...POSICION_CAMARA)
    c.object.zoom = zoomAjustado(tamano.current)
    c.object.updateProjectionMatrix()
    c.update()
  }, [recentrar])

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
  const alto = alturaPiso(zona)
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

// Agente en la escena: lee su posición del motor en cada cuadro y la sigue con suavidad. Al caminar mira hacia donde
// va; quieto, hacia donde indica su lugar (la computadora, la barra, la fuente…).
function Actor({ actor, posiciones, onElegir, onEncima, ancla }) {
  const grupo = useRef()
  const mascota = actor.tipo === 'mascota'
  const leer = () => posiciones.current[actor.id]

  useFrame((_, delta) => {
    const g = grupo.current
    const actual = leer()
    if (!g || !actual) return
    const [px, pz] = aMundo(actual.x, actual.y)
    const dx = px - g.position.x
    const dz = pz - g.position.z
    const factor = 1 - Math.exp(-delta * 12)
    g.position.x += dx * factor
    g.position.z += dz * factor
    g.position.y += ((enPatio(actual) ? ALTO_PATIO : 0) - g.position.y) * factor
    const meta = Math.hypot(dx, dz) > 0.02 ? Math.atan2(dx, dz) : actual.mira
    if (meta != null) {
      const giro = Math.atan2(Math.sin(meta - g.rotation.y), Math.cos(meta - g.rotation.y))
      g.rotation.y += giro * Math.min(1, delta * 7)
    }
  })

  const elegir = (e) => {
    e.stopPropagation()
    if (e.delta > 4) return // fue un arrastre del plano, no un clic
    onElegir(actor)
  }
  const sobre = (valor) => (e) => {
    e.stopPropagation()
    onEncima(valor ? actor.id : null)
    document.body.style.cursor = valor ? 'pointer' : ''
  }
  const desfase = (actor.usuario ?? actor.id.length) * 1.7
  const [x0, z0] = aMundo(actor.x, actor.y)
  const marca = <object3D ref={ancla} position={[0, mascota ? 0.75 : 1.85, 0]} />

  return (
    <group ref={grupo} position={[x0, 0, z0]} onClick={elegir} onPointerOver={sobre(true)} onPointerOut={sobre(false)}>
      {mascota
        ? <Mascota color={actor.color} especie={actor.especie} leer={leer} desfase={desfase}>{marca}</Mascota>
        : <Persona apariencia={actor.apariencia} leer={leer} desfase={desfase}>{marca}</Persona>}
    </group>
  )
}
