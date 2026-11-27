import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Color, DoubleSide, Shape, ShapeGeometry, Vector3 } from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'

import { useTema } from '../../tema/contexto'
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

const PISOS_NOCHE = {
  madera: '#6B5238',
  alfombra: '#39445F',
  baldosa: '#5A5F73',
  pasto: '#2F5A33',
}

// Iluminación de la escena: de día se conservan los valores originales; de noche baja la luz general y se encienden
// las lámparas y las pantallas con luces puntuales cálidas y frías.
const ILUMINACION = {
  claro: {
    fondo: '#F4F5FA', ambiente: 1.05, cielo: '#FFFFFF', suelo: '#B8BCCB', hemisferio: 0.6,
    direccional: 2.1, colorDireccional: '#FFFFFF', lamparas: 0, pantallas: 0,
  },
  oscuro: {
    fondo: '#0E1224', ambiente: 0.7, cielo: '#8E9DCB', suelo: '#323C5C', hemisferio: 0.7,
    direccional: 0.9, colorDireccional: '#B4C4EC', lamparas: 14, pantallas: 3,
  },
}

const LUCES_TECHO = [
  [15, 10], [40, 8], [65, 8], [85, 10], [50, 30], [48, 55], [50, 82], [85, 90], [20, 90], [80, 50],
  [70, 70], [20, 45], [20, 70], [35, 30],
]

const COLOR_ESTADO = {
  Trabajando: 'var(--p)', 'En su escritorio': 'var(--tenue)', Caminando: 'var(--tenue)', Platicando: 'var(--a)',
  'De fiesta': 'var(--a)', 'En reunión': 'var(--a)', 'En reunión virtual': 'var(--a)',
  'Atendiendo una petición': 'var(--p)', 'Esperando aprobación': 'var(--warn)',
}

const COLORES_FIESTA = ['#8FA8FF', '#C9A9F5', '#5FD8AC', '#F5B85A', '#FF938A']
const PUNTOS_FIESTA = [[46, 45.5], [55.5, 52.5], [41, 60.5], [53, 60.5], [60.5, 43], [48, 56], [58, 54]]
const PUNTOS_LUCES = [[47, 46], [54, 55], [52, 59]]

const PATIO = ZONAS.find((z) => z.id === 'patio')
const enPatio = ({ x, y }) => x >= PATIO.x && x <= PATIO.x + PATIO.w && y >= PATIO.y && y <= PATIO.y + PATIO.h
const alturaPiso = (zona) => (zona.piso === 'pasto' ? ALTO_PATIO : 0.06)

// Punto fijo de la etiqueta de cada zona: su esquina izquierda, sobre el piso.
const PUNTOS_ZONA = Object.fromEntries(ZONAS.map((zona) => {
  const [ex, ez] = aMundo(zona.x, zona.y + zona.h)
  return [zona.id, new Vector3(ex + 0.3, alturaPiso(zona) + 0.02, ez - 0.3)]
}))

export default function Escena3D({ actores, posiciones, resumen, onElegir, recentrar = 0, diaLibre = false }) {
  const { tema } = useTema()
  const noche = tema === 'oscuro'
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
        <Fondo objetivo={ILUMINACION[tema]?.fondo ?? ILUMINACION.claro.fondo} />
        <Camara recentrar={recentrar} />
        <Luces tema={tema} puestos={puestos} />

        <Suelo noche={noche} />
        {ZONAS.map((zona) => <Zona key={zona.id} zona={zona} noche={noche} />)}
        {MUROS.map((muro, i) => <Muro key={i} muro={muro} noche={noche} />)}
        <Suspense fallback={null}>
          <Muebles puestos={puestos} />
        </Suspense>
        {diaLibre && <Fiesta noche={noche} />}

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

// Decoración del día libre: globos, banderines y, de noche, luces de colores sobre la fiesta.
function Fiesta({ noche }) {
  const globos = useRef([])
  const puntos = useMemo(() => PUNTOS_FIESTA.map(([x, y]) => aMundo(x, y)), [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    globos.current.forEach((globo, i) => {
      if (globo) globo.position.y = 2.3 + Math.sin(t * 0.9 + i * 0.8) * 0.15
    })
  })
  return (
    <group>
      {puntos.map(([x, z], i) => (
        <group key={`globo-${i}`} ref={(nodo) => { globos.current[i] = nodo }} position={[x, 2.3, z]}>
          <mesh castShadow>
            <sphereGeometry args={[0.35, 16, 12]} />
            <meshStandardMaterial color={COLORES_FIESTA[i % COLORES_FIESTA.length]} />
          </mesh>
          <mesh position={[0, -0.9, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 1.2, 6]} />
            <meshStandardMaterial color="#B8BCCB" />
          </mesh>
        </group>
      ))}
      <Banderines />
      {noche && <LucesFiesta />}
    </group>
  )
}

function Banderines() {
  const triangulo = useMemo(() => {
    const forma = new Shape()
    forma.moveTo(0, 0)
    forma.lineTo(-0.2, 0.36)
    forma.lineTo(0.2, 0.36)
    forma.closePath()
    return new ShapeGeometry(forma)
  }, [])
  const puntos = useMemo(() => {
    // Sobre el borde delantero del patio, para que la línea de banderines se vea desde la cámara
    const [x1, z1] = aMundo(38, 60)
    const [x2, z2] = aMundo(60, 60)
    return Array.from({ length: 8 }, (_, i) => {
      const t = (i + 0.5) / 8
      return { x: x1 + (x2 - x1) * t, z: z1 + (z2 - z1) * t, color: COLORES_FIESTA[i % COLORES_FIESTA.length] }
    })
  }, [])
  return (
    <group>
      {puntos.map((p, i) => (
        <mesh key={`banderin-${i}`} geometry={triangulo} position={[p.x, 2.2, p.z]}>
          <meshStandardMaterial color={p.color} side={DoubleSide} />
        </mesh>
      ))}
    </group>
  )
}

function LucesFiesta() {
  const luces = useRef([])
  const puntos = useMemo(() => PUNTOS_LUCES.map(([x, y]) => aMundo(x, y)), [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    luces.current.forEach((luz, i) => {
      if (luz) luz.color.setHSL((t * 0.06 + i / 3) % 1, 0.8, 0.55)
    })
  })
  return (
    <group>
      {puntos.map(([x, z], i) => (
        <pointLight key={`luz-fiesta-${i}`} ref={(nodo) => { luces.current[i] = nodo }}
          position={[x, 1.8, z]} color={COLORES_FIESTA[i]} intensity={4} distance={8} decay={2} />
      ))}
    </group>
  )
}

function Suelo({ noche }) {  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
      <planeGeometry args={[LADO + 1, LADO + 1]} />
      <meshStandardMaterial color={noche ? '#20263A' : '#D5D8E2'} />
    </mesh>
  )
}

// Fondo de la escena con transición suave al cambiar de tema (sin recargar el lienzo).
function Fondo({ objetivo }) {
  const fondo = useRef(null)
  const destino = useMemo(() => new Color(objetivo), [objetivo])
  const [inicial] = useState(objetivo)
  const sinMovimiento = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), [])

  useFrame((_, delta) => {
    const color = fondo.current
    if (!color) return
    if (sinMovimiento.matches) color.copy(destino)
    else color.lerp(destino, 1 - Math.exp(-delta * 5))
  })
  return <color ref={fondo} attach="background" args={[inicial]} />
}

// Luces de la escena: las generales bajan de noche y se encienden lámparas de techo y pantallas de escritorio.
function Luces({ tema, puestos }) {
  const config = ILUMINACION[tema] ?? ILUMINACION.claro
  const [inicial] = useState(config)
  const ambiente = useRef(null)
  const hemisferio = useRef(null)
  const direccional = useRef(null)
  const lamparas = useRef([])
  const pantallas = useRef([])
  const sinMovimiento = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), [])
  const puntosPantalla = useMemo(() => puestos.map(({ x, y }) => {
    const [px, pz] = aMundo(x, y - 3.3)
    return [px, 1.05, pz]
  }), [puestos])
  const puntosTecho = useMemo(() => LUCES_TECHO.map(([x, y]) => {
    const [px, pz] = aMundo(x, y)
    return [px, 2.15, pz]
  }), [])

  useFrame((_, delta) => {
    const paso = sinMovimiento.matches ? 1 : 1 - Math.exp(-delta * 5)
    const acercar = (nodo, objetivo) => { if (nodo) nodo.intensity += (objetivo - nodo.intensity) * paso }
    acercar(ambiente.current, config.ambiente)
    acercar(hemisferio.current, config.hemisferio)
    acercar(direccional.current, config.direccional)
    lamparas.current.forEach((luz) => acercar(luz, config.lamparas))
    pantallas.current.forEach((luz) => acercar(luz, config.pantallas))
  })

  return (
    <>
      <ambientLight ref={ambiente} intensity={inicial.ambiente} />
      <hemisphereLight ref={hemisferio} color={config.cielo} groundColor={config.suelo} intensity={inicial.hemisferio} />
      <directionalLight ref={direccional} position={[18, 30, 12]} color={config.colorDireccional}
        intensity={inicial.direccional} castShadow
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-24} shadow-camera-right={24}
        shadow-camera-top={24} shadow-camera-bottom={-24} shadow-bias={-0.0005} />
      {puntosTecho.map(([x, y, z], i) => (
        <pointLight key={`techo-${i}`} ref={(nodo) => { lamparas.current[i] = nodo }}
          position={[x, y, z]} color="#FFD6A0" intensity={inicial.lamparas} distance={18} decay={2} />
      ))}
      {puntosPantalla.map(([x, y, z], i) => (
        <pointLight key={`pantalla-${i}`} ref={(nodo) => { pantallas.current[i] = nodo }}
          position={[x, y, z]} color="#9CCBEE" intensity={inicial.pantallas} distance={4} decay={2} />
      ))}
    </>
  )
}

function Zona({ zona, noche }) {
  const [cx, cz] = aMundo(zona.x + zona.w / 2, zona.y + zona.h / 2)
  const alto = alturaPiso(zona)
  const paleta = noche ? PISOS_NOCHE : PISOS
  return (
    <group>
      <mesh position={[cx, alto / 2, cz]} receiveShadow>
        <boxGeometry args={[zona.w * ESCALA, alto, zona.h * ESCALA]} />
        <meshStandardMaterial color={paleta[zona.piso] ?? paleta.baldosa} />
      </mesh>
      {zona.piso === 'pasto' && (
        <mesh position={[cx, 0.06, cz]}>
          <boxGeometry args={[zona.w * ESCALA + 0.3, 0.12, zona.h * ESCALA + 0.3]} />
          <meshStandardMaterial color={noche ? '#3A4058' : '#B9BCC9'} />
        </mesh>
      )}
    </group>
  )
}

function Muro({ muro, noche }) {
  const [x1, z1] = aMundo(muro.x1, muro.y1)
  const [x2, z2] = aMundo(muro.x2, muro.y2)
  const largo = Math.hypot(x2 - x1, z2 - z1)
  const angulo = -Math.atan2(z2 - z1, x2 - x1)
  const vidrio = muro.tipo === 'vidrio'
  const marco = noche ? '#242B42' : '#5C6275'
  return (
    <group position={[(x1 + x2) / 2, 0, (z1 + z2) / 2]} rotation-y={angulo}>
      {vidrio ? (
        <>
          <mesh position={[0, ALTO_MURO / 2, 0]}>
            <boxGeometry args={[largo, ALTO_MURO, 0.05]} />
            <meshStandardMaterial color={noche ? '#1A2740' : '#BFD6EA'} transparent opacity={noche ? 0.4 : 0.28} depthWrite={false} />
          </mesh>
          <mesh position={[0, ALTO_MURO, 0]}>
            <boxGeometry args={[largo, 0.06, 0.1]} />
            <meshStandardMaterial color={marco} />
          </mesh>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[largo, 0.06, 0.1]} />
            <meshStandardMaterial color={marco} />
          </mesh>
        </>
      ) : (
        <mesh position={[0, ALTO_MURO / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[largo + GROSOR_MURO, ALTO_MURO, GROSOR_MURO]} />
          <meshStandardMaterial color={noche ? '#3A4058' : '#F7F7FA'} />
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
