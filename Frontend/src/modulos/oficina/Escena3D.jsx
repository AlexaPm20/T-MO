import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, TOUCH, TorusGeometry, Vector3 } from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'

import { useTema } from '../../tema/contexto'
import {
  ALTO_PATIO, ALTO_SILLA, BANCAS_PATIO, BILLAR, CAFETERA_LUGAR, FONDO_SOFA, FUTBOLITO, HOCKEY, LARGO_SOFA, LIBREROS,
  MAQUINAS, MESAS_CAFE, MIRA, MUROS, OBSTACULO_PATIO, PINGPONG, PISTA, RECEPCIONISTA, REFRI_LUGAR, SILLONES_CAFE,
  SILLONES_LECTURA, SOFA_JUEGOS, SOFA_LECTURA, SOFAS_RECEPCION, TELEFONO_RECEPCION, ZONAS,
} from './datos'
import Fiesta from './Fiesta'
import Muebles from './Muebles'
import { Mascota, Persona } from './Personaje'
import { aMundo, deMundo, ESCALA, LADO_FISICO } from './plano'
import { girarHacia, usePaseoNpc } from './npc'
import { crearRejilla, rectEscritorio } from './ruta'

// Escena isométrica de la oficina; las coordenadas del plano se convierten con plano.js.
// Las etiquetas (nombres de zona, píldoras y globos) son HTML en una capa encima del lienzo: en cada cuadro se
// proyecta su punto 3D a la pantalla y se mueve el elemento, sin redibujar React.
const ALTO_MURO = 2.2
const GROSOR_MURO = 0.15
const POSICION_CAMARA = [LADO_FISICO * 4 / 3, LADO_FISICO * 4 / 3, LADO_FISICO * 4 / 3]

// Paleta cálida de día (como una oficina isométrica clásica): madera clara, alfombra y baldosa crema, pasto vivo.
const PISOS = {
  madera: '#DDB98E',
  alfombra: '#E9DCC8',
  baldosa: '#F4E8DA',
  pasto: '#86C06A',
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
    fondo: '#F4F5FA', ambiente: 1.0, cielo: '#FFF8EE', suelo: '#CDB8A2', hemisferio: 0.65,
    direccional: 2.1, colorDireccional: '#FFF3E2', lamparas: 0, pantallas: 0,
  },
  oscuro: {
    // De noche se sube la luz general y las lámparas de techo. Los focos quedan más altos para iluminar áreas
    // amplias sin dar directamente en los rostros.
    fondo: '#0E1224', ambiente: 0.92, cielo: '#9DAAD8', suelo: '#3B4567', hemisferio: 0.92,
    direccional: 1.05, colorDireccional: '#C1D0F2', lamparas: 8.5, pantallas: 1.35,
  },
}

const LUCES_TECHO = [
  [18, 12], [48, 10], [78, 10], [102, 12], [60, 36], [58, 66], [60, 98], [102, 108], [24, 108], [96, 60],
  [84, 84], [24, 54], [24, 84], [42, 36],
]

const COLOR_MODO = { trabajo: 'var(--p)', peticion: 'var(--p)', automatico: 'var(--ok)',
  biblioteca: 'var(--ok)', reunion: 'var(--warn)', dia_libre: 'var(--warn)' }

const PATIO = ZONAS.find((z) => z.id === 'patio')
const enPatio = ({ x, y }) => x >= PATIO.x && x <= PATIO.x + PATIO.w && y >= PATIO.y && y <= PATIO.y + PATIO.h
const alturaPiso = (zona) => (zona.piso === 'pasto' ? ALTO_PATIO : 0.06)

// Punto fijo de la etiqueta de cada zona: su esquina izquierda, sobre el piso.
const PUNTOS_ZONA = Object.fromEntries(ZONAS.map((zona) => {
  const [ex, ez] = aMundo(zona.x, zona.y + zona.h)
  return [zona.id, new Vector3(ex + 0.3, alturaPiso(zona) + 0.02, ez - 0.3)]
}))

// «onMueble» recibe el mueble al que se hizo clic (refri, cafetera, librero, sillón, máquina, futbolito, ping-pong, mesa,
// escritorio o mascota) para mandar ahí a mi monito; «interactivo» dice si la cuenta tiene un monito en esta oficina.
export default function Escena3D({ actores, posiciones, resumen, onElegir, onMueble, interactivo = false, recentrar = 0,
  diaLibre = false }) {
  const { tema } = useTema()
  const noche = tema === 'oscuro'
  const caja = useRef()
  // Registro de anclas (id del actor → objeto 3D sobre su cabeza) y etiquetas (id de actor o zona → elemento HTML).
  const registro = useMemo(() => crearRegistro(), [])
  const [encima, setEncima] = useState(null)
  const [visible, setVisible] = useState(true)
  // Los escritorios solo cambian si cambia el equipo.
  const puestos = useMemo(() => actores.filter((a) => a.tipo === 'persona').map(({ x, y, usuario, camaSlot }) => ({ x, y, usuario, camaSlot })), [actores])
  // La recepcionista no cruza el patio: usa la rejilla que lo rodea.
  const rejillaRecepcion = useMemo(() => crearRejilla(puestos, OBSTACULO_PATIO), [puestos])

  // Sin la oficina a la vista (se desplazó la página), el lienzo deja de dibujar.
  useEffect(() => {
    const observador = new IntersectionObserver(([entrada]) => setVisible(entrada.isIntersecting))
    observador.observe(caja.current)
    return () => observador.disconnect()
  }, [])

  const estado = (actor) => resumen[actor.id]?.estado ?? 'Descansando'
  const clicMueble = interactivo ? onMueble : null

  return (
    <div ref={caja} className="oficina-escena">
      <Canvas orthographic shadows dpr={[1, 2]} frameloop={visible ? 'always' : 'never'}
        camera={{ position: POSICION_CAMARA, zoom: 20, near: -100, far: 300 }}
        onCreated={({ camera }) => camera.lookAt(0, 0, 0)}>
        <Fondo objetivo={ILUMINACION[tema]?.fondo ?? ILUMINACION.claro.fondo} />
        <Camara recentrar={recentrar} />
        <Luces tema={tema} puestos={puestos} />
        <CalidadAdaptable />

        <Suelo noche={noche} />
        {ZONAS.map((zona) => <Zona key={zona.id} zona={zona} noche={noche} />)}
        {MUROS.map((muro, i) => <Muro key={i} muro={muro} noche={noche} />)}
        <Suspense fallback={null}>
          <Muebles puestos={puestos} posiciones={posiciones} />
        </Suspense>
        <Fiesta activo={diaLibre} noche={noche} puestos={puestos} />
        {clicMueble && <Interactivos puestos={puestos} onMueble={clicMueble} diaLibre={diaLibre} />}
        <Recepcionista ancla={registro.ancla(ID_RECEPCION)} rejilla={rejillaRecepcion} />

        {actores.map((actor) => (
          <Actor key={actor.id} actor={actor} posiciones={posiciones} onElegir={onElegir} onEncima={setEncima}
            lleva={resumen[actor.id]?.lleva ?? null}
            onMascota={clicMueble && actor.tipo === 'mascota' ? () => clicMueble({ tipo: 'mascota', mascota: actor.id }) : null}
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
        <div ref={registro.etiqueta(ID_RECEPCION)} className="oficina-ancla">
          <div className="oficina-etiqueta">
            <span className="oficina-pildora oficina-pildora-npc" title="Recepción: no es integrante del proyecto">
              <i style={{ background: 'var(--ok)' }} />Recepción
            </span>
          </div>
        </div>
        {actores.map((actor) => {
          const e = estado(actor)
          const globo = resumen[actor.id]?.globo
          const modo = resumen[actor.id]?.modo ?? 'automatico'
          const dormido = resumen[actor.id]?.dormido
          return (
            <div key={actor.id} ref={registro.etiqueta(actor.id)} className="oficina-ancla">
              <div className="oficina-etiqueta">
                {globo && <p className={`oficina-globo oficina-globo-${modo}`}>{globo}</p>}
                {!globo && dormido && <span className="oficina-zzz" aria-hidden="true">Z<i>z</i><b>z</b></span>}
                <button type="button" className={`oficina-pildora${encima === actor.id ? ' activa' : ''}`}
                  onClick={() => onElegir(actor)}
                  aria-label={`${actor.nombre}: ${e}${actor.alerta ? ', con pendientes vencidos o incidentes' : ''}`}
                  title={`${actor.nombre} · ${e}`}>
                  <i style={{ background: COLOR_MODO[modo] ?? 'var(--ok)' }} />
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

// Mueve cada etiqueta HTML al punto de la pantalla que corresponde a su punto 3D. Las de los agentes no se enciman:
// si dos se tocan, la de atrás se corre o sube lo necesario (con suavidad, para que no brinquen). El tamaño de cada etiqueta se
// mide cada pocos cuadros y antes de mover cualquiera, así no se fuerza el cálculo del diseño en cada cuadro.
const SEPARACION = 3
function Proyector({ registro }) {
  const punto = useMemo(() => new Vector3(), [])
  const memoria = useRef({ medidas: new Map(), ajustes: new Map(), elegidos: new Map(), cuadros: 0 })
  useFrame(({ camera, size }) => {
    const { medidas, ajustes, elegidos } = memoria.current
    const medir = memoria.current.cuadros++ % 15 === 0
    const agentes = []
    for (const [id, elemento] of registro.etiquetas) {
      const ancla = registro.anclas.get(id)
      if (ancla) ancla.getWorldPosition(punto)
      else if (PUNTOS_ZONA[id]) punto.copy(PUNTOS_ZONA[id])
      else continue
      punto.project(camera)
      const x = ((punto.x + 1) / 2) * size.width
      const y = ((1 - punto.y) / 2) * size.height
      if (!ancla) {
        elemento.style.setProperty('transform', `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`)
        continue
      }
      if (medir || !medidas.has(id)) {
        const etiqueta = elemento.firstElementChild
        medidas.set(id, [etiqueta?.offsetWidth ?? 0, etiqueta?.offsetHeight ?? 0])
      }
      const [ancho, alto] = medidas.get(id)
      agentes.push({ id, elemento, x, y, ancho, alto })
    }
    // De la más cercana a la cámara (más abajo en pantalla) a la más lejana. Si choca con una ya puesta, prueba
    // correrse un poco a un lado o subir justo encima de otra, y se queda con lo que menos la aleje de su monito.
    agentes.sort((a, b) => b.y - a.y)
    const puestas = []
    const choca = (x, base, a) => puestas.some((p) => Math.abs(p.x - x) < (p.ancho + a.ancho) / 2 + SEPARACION
      && base > p.arriba - SEPARACION && base - a.alto < p.base + SEPARACION)
    for (const a of agentes) {
      // Si su lugar está libre se queda ahí; si no, conserva el acomodo anterior mientras siga libre (así no
      // titubea entre dos lugares cuando los monitos se mueven un poco al bailar).
      const anterior = elegidos.get(a.id)
      let mejor = choca(a.x, a.y, a) ? null : { x: a.x, base: a.y }
      if (!mejor && anterior && !choca(a.x + anterior[0], a.y + anterior[1], a)) {
        mejor = { x: a.x + anterior[0], base: a.y + anterior[1] }
      }
      if (!mejor) {
        let costo = Infinity
        const probar = (x, base) => {
          if (Math.abs(x - a.x) > a.ancho * 0.6 || base > a.y || choca(x, base, a)) return
          const c = Math.abs(x - a.x) + (a.y - base) * 1.4
          if (c < costo) {
            costo = c
            mejor = { x, base }
          }
        }
        for (const p of puestas) {
          if (Math.abs(p.x - a.x) > p.ancho + a.ancho || p.base < a.y - 400) continue
          const lado = (p.ancho + a.ancho) / 2 + SEPARACION
          probar(p.x - lado, a.y)
          probar(p.x + lado, a.y)
          probar(a.x, p.arriba - SEPARACION)
          probar(p.x - lado, p.arriba - SEPARACION)
          probar(p.x + lado, p.arriba - SEPARACION)
        }
      }
      if (!mejor) {
        // Sin hueco cerca: sube hasta quedar libre
        let base = a.y
        for (let vuelta = 0, movida = true; movida && vuelta < agentes.length; vuelta++) {
          movida = false
          for (const p of puestas) {
            if (Math.abs(p.x - a.x) < (p.ancho + a.ancho) / 2 + SEPARACION
              && base > p.arriba - SEPARACION && base - a.alto < p.base + SEPARACION) {
              base = p.arriba - SEPARACION
              movida = true
            }
          }
        }
        mejor = { x: a.x, base }
      }
      puestas.push({ x: mejor.x, ancho: a.ancho, base: mejor.base, arriba: mejor.base - a.alto })
      // Se acerca al lugar elegido con suavidad: rápido si tiene que quitarse, despacio al regresar
      const meta = [mejor.x - a.x, mejor.base - a.y]
      elegidos.set(a.id, meta)
      const previo = ajustes.get(a.id) ?? meta
      const ajuste = meta.map((m, k) => {
        const d = m - previo[k]
        if (Math.abs(d) < 0.5) return m
        return previo[k] + d * (Math.abs(m) > Math.abs(previo[k]) ? 0.35 : 0.12)
      })
      ajustes.set(a.id, ajuste)
      a.elemento.style.setProperty('transform',
        `translate3d(${(a.x + ajuste[0]).toFixed(1)}px, ${(a.y + ajuste[1]).toFixed(1)}px, 0)`)
    }
  })
  return null
}

function zoomAjustado(size) {
  const ancho = LADO_FISICO * Math.SQRT2 + 1.5
  const alto = LADO_FISICO * Math.SQRT2 * 0.58 + ALTO_MURO + 2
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
  const ajustePrevio = useRef(null)

  useLayoutEffect(() => {
    const c = new MapControls(camera, gl.domElement)
    c.enableRotate = false
    c.enableDamping = false
    c.enableZoom = true
    c.enablePan = true
    // Un dedo mueve el plano y dos hacen zoom sin girar. MapControls trae DOLLY_ROTATE por omisión; con la
    // rotación apagada, algunos navegadores móviles interpretaban el gesto como un giro y lo regresaban.
    c.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN }
    c.zoomToCursor = true
    const limitar = () => {
      const limite = LADO_FISICO / 2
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
    if (!(ajuste > 0)) return
    // Al cambiar de tamaño (por ejemplo, cuando el navegador móvil esconde su barra) se conserva el zoom que
    // eligió la persona. Antes se volvía a ajustar al edificio y el pellizco parecía “regresarse”.
    const previo = ajustePrevio.current
    const proporcion = previo?.ajuste > 0 ? c.object.zoom / previo.ajuste : 1
    c.minZoom = ajuste * 0.8
    c.maxZoom = ajuste * 5
    c.object.zoom = Math.max(c.minZoom, Math.min(c.maxZoom, ajuste * proporcion))
    c.object.updateProjectionMatrix()
    ajustePrevio.current = { ajuste }
    c.update()
  }, [camera, gl, size])

  useEffect(() => {
    const c = controles.current
    if (!recentrar || !c) return
    const ajuste = zoomAjustado(tamano.current)
    c.target.set(0, 0, 0)
    c.object.position.set(...POSICION_CAMARA)
    c.object.zoom = ajuste
    c.minZoom = ajuste * 0.8
    c.maxZoom = ajuste * 5
    ajustePrevio.current = { ajuste }
    c.object.updateProjectionMatrix()
    c.update()
  }, [recentrar])

  return null
}

// Muebles a los que puedo mandar a mi monito con un clic: cajas invisibles (no se dibujan) sobre cada uno. Los
// escritorios van en una sola malla con instancias.
const CAJA_CLIC = new BoxGeometry(1, 1, 1)
const INVISIBLE = new MeshBasicMaterial({ visible: false })
const caja = (tipo, x, y, ancho, fondo, alto, extra = {}) => ({ tipo, x, y, ancho, fondo, alto, base: 0, ...extra })
const cajaSillon = (s, largo = 6, fondo = 3.2, alto = 0.95, base = 0) => {
  const vertical = Math.round(s.giro ?? 0) % 2 !== 0
  return caja('sillon', s.x, s.y, vertical ? fondo : largo, vertical ? largo : fondo, alto, { base })
}
// (x, y) es el centro en el plano; ancho y fondo, en unidades del plano; alto y base, en metros.
// «datos» se agrega a la orden (qué máquina, qué juego o qué mesa).
const MUEBLES_CLIC = [
  caja('refri', ...REFRI_LUGAR, 4.4, 3.4, 2.45),
  caja('cafetera', ...CAFETERA_LUGAR, 2.2, 2.4, 0.55, { base: 1.08 }),
  ...LIBREROS.map((l) => caja('librero', l.x, l.y + 0.4, l.modelo === 'bookcaseOpen' ? 3.6 : 3.2, 2.2, 2.1)),
  cajaSillon(SOFA_LECTURA, LARGO_SOFA, FONDO_SOFA),
  ...SILLONES_CAFE.map((s) => cajaSillon(s, 4.2, 4.2)),
  ...SILLONES_LECTURA.map((s) => cajaSillon(s, LARGO_SOFA, FONDO_SOFA)),
  ...SOFAS_RECEPCION.map((s) => cajaSillon(s, s.modelo === 'sofa' ? LARGO_SOFA : 4.2,
    s.modelo === 'sofa' ? FONDO_SOFA : 4.2, 0.9)),
  cajaSillon(SOFA_JUEGOS, LARGO_SOFA, FONDO_SOFA, 0.8),
  ...MAQUINAS.map((m) => caja('maquina', m.x, m.y, 3, 2.7, 1.9, { datos: { maquina: m.id } })),
  ...MESAS_CAFE.map(([x, y], mesa) => caja('mesa', x, y, 5, 5, 0.85, { datos: { mesa } })),
  caja('juego', FUTBOLITO.x, FUTBOLITO.y, FUTBOLITO.ancho + 0.4, FUTBOLITO.largo + 0.4, 1.15, { datos: { juego: 'futbolito' } }),
  caja('juego', PINGPONG.x, PINGPONG.y, PINGPONG.largo + 0.4, PINGPONG.ancho + 0.4, 0.95, { datos: { juego: 'pingpong' } }),
  caja('juego', HOCKEY.x, HOCKEY.y, HOCKEY.largo + 0.4, HOCKEY.ancho + 0.4, 0.95, { datos: { juego: 'hockey' } }),
  caja('juego', BILLAR.x, BILLAR.y, BILLAR.largo + 0.4, BILLAR.ancho + 0.4, 0.95, { datos: { juego: 'billar' } }),
  ...BANCAS_PATIO.map((b) => cajaSillon(b, LARGO_SOFA, FONDO_SOFA, 0.8, ALTO_PATIO)),
]

const CAJA_PISTA = caja('pista', PISTA.x + PISTA.w / 2, PISTA.y + PISTA.h / 2, PISTA.w, PISTA.h, 0.08,
  { base: ALTO_PATIO })

function Interactivos({ puestos, onMueble, diaLibre = false }) {
  const escritorios = useMemo(() => {
    const malla = new InstancedMesh(CAJA_CLIC, INVISIBLE, Math.max(1, puestos.length))
    malla.count = puestos.length
    const matriz = new Matrix4()
    puestos.forEach((p, i) => {
      const [x1, y1, x2, y2] = rectEscritorio(p)
      const [cx, cz] = aMundo((x1 + x2) / 2, (y1 + y2) / 2)
      matriz.makeScale((x2 - x1) * ESCALA, 1.3, (y2 - y1) * ESCALA)
      matriz.setPosition(cx, 0.65, cz)
      malla.setMatrixAt(i, matriz)
    })
    malla.computeBoundingSphere()
    return malla
  }, [puestos])
  useEffect(() => () => escritorios.dispose(), [escritorios])

  const clic = (mueble) => (e) => {
    e.stopPropagation()
    if (e.delta > 4) return // fue un arrastre del plano, no un clic
    const base = typeof mueble === 'function' ? mueble(e) : mueble
    // La caja invisible conoce el mueble, pero no la esquina exacta donde se hizo clic. El punto del impacto sí:
    // se manda al motor para que el sofá elija la plaza más cercana (izquierda o derecha), no siempre la primera.
    if (!base || !e.point) {
      onMueble(base)
      return
    }
    const [x, y] = deMundo(e.point.x, e.point.z)
    onMueble({ ...base, x, y })
  }
  const sobre = (valor) => (e) => {
    e.stopPropagation()
    document.body.style.cursor = valor ? 'pointer' : ''
  }
  useEffect(() => () => { document.body.style.cursor = '' }, [])

  return (
    <group>
      {MUEBLES_CLIC.map((m, i) => {
        const [px, pz] = aMundo(m.x, m.y)
        return (
          <mesh key={i} geometry={CAJA_CLIC} material={INVISIBLE} position={[px, m.base + m.alto / 2, pz]}
            scale={[m.ancho * ESCALA, m.alto, m.fondo * ESCALA]} onClick={clic({ tipo: m.tipo, x: m.x, y: m.y, ...m.datos })}
            onPointerOver={sobre(true)} onPointerOut={sobre(false)} />
        )
      })}
      <primitive object={escritorios} onClick={clic((e) => ({ tipo: 'escritorio', indice: e.instanceId }))}
        onPointerOver={sobre(true)} onPointerOut={sobre(false)} />
      {diaLibre && (() => {
        const [px, pz] = aMundo(CAJA_PISTA.x, CAJA_PISTA.y)
        return (
          <mesh geometry={CAJA_CLIC} material={INVISIBLE}
            position={[px, CAJA_PISTA.base + CAJA_PISTA.alto / 2, pz]}
            scale={[CAJA_PISTA.ancho * ESCALA, CAJA_PISTA.alto, CAJA_PISTA.fondo * ESCALA]}
            onClick={clic({ tipo: 'pista', x: CAJA_PISTA.x, y: CAJA_PISTA.y })}
            onPointerOver={sobre(true)} onPointerOut={sobre(false)} />
        )
      })()}
    </group>
  )
}

// Calidad adaptable: después de unos segundos mide los cuadros por segundo; si el equipo no llega a 40, apaga las
// sombras y baja la resolución para que la oficina se mueva fluida. Solo baja una vez (no sube y baja sin parar).
const FPS_MINIMO = 40
function CalidadAdaptable() {
  const medida = useRef({ cuadros: 0, tiempo: 0, ventanas: 0, baja: false })
  useFrame((estado, delta) => {
    const m = medida.current
    if (m.baja) return
    m.cuadros += 1
    m.tiempo += delta
    if (m.tiempo < 4) return
    const fps = m.cuadros / m.tiempo
    m.cuadros = 0
    m.tiempo = 0
    m.ventanas += 1
    if (m.ventanas === 1 || fps >= FPS_MINIMO) return // la primera medida incluye la carga de la escena
    m.baja = true
    estado.gl.shadowMap.enabled = false
    estado.setDpr(1)
    // Los materiales se recompilan sin sombras
    estado.scene.traverse((objeto) => {
      if (!objeto.material) return
      for (const material of [].concat(objeto.material)) material.needsUpdate = true
    })
  })
  return null
}

function Suelo({ noche }) {  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
      <planeGeometry args={[LADO_FISICO + 1, LADO_FISICO + 1]} />
      <meshStandardMaterial color={noche ? '#20263A' : '#E9DCCB'} />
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
    const [px, pz] = aMundo(x, y - 6.2)
    return [px, 1.45, pz]
  }), [puestos])
  const puntosTecho = useMemo(() => LUCES_TECHO.map(([x, y]) => {
    const [px, pz] = aMundo(x, y)
    // Más arriba que las cabezas: la luz baja abierta y no deja focos duros sobre los rostros.
    return [px, 4.8, pz]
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
      <directionalLight ref={direccional} position={[22, 36, 16]} color={config.colorDireccional}
        intensity={inicial.direccional} castShadow
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-30} shadow-camera-right={30}
        shadow-camera-top={30} shadow-camera-bottom={-30} shadow-bias={-0.0005} />
      {puntosTecho.map(([x, y, z], i) => (
        <pointLight key={`techo-${i}`} ref={(nodo) => { lamparas.current[i] = nodo }}
          position={[x, y, z]} color="#FFD6A0" intensity={inicial.lamparas} distance={28} decay={2} />
      ))}
      {puntosPantalla.map(([x, y, z], i) => (
        <pointLight key={`pantalla-${i}`} ref={(nodo) => { pantallas.current[i] = nodo }}
          position={[x, y, z]} color="#9CCBEE" intensity={inicial.pantallas} distance={4.5} decay={2} />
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
  const marco = noche ? '#242B42' : '#7A5A50'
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
          <meshStandardMaterial color={noche ? '#3A4058' : '#C29A8A'} />
        </mesh>
      )}
    </group>
  )
}

// Agente en la escena: lee su posición del motor en cada cuadro y la sigue con suavidad. Al caminar mira hacia donde
// va; quieto, hacia donde indica su lugar (la computadora, la barra, la fuente…). En el primer cuadro aparece directo
// donde el motor lo puso (por ejemplo, ya en la fiesta), sin cruzar la oficina.
// Cada quien baila a su propio ritmo y con su propio paso.
function estiloDe(actor) {
  const n = Number(actor.usuario) || actor.id.length
  return { ritmo: 5.2 + ((n * 37) % 11) * 0.32, paso: n % 10 }
}

function Actor({ actor, posiciones, onElegir, onEncima, onMascota, ancla, lleva }) {
  const grupo = useRef()
  const listo = useRef(false)
  const girando = useRef(false)
  const mascota = actor.tipo === 'mascota'
  const leer = () => posiciones.current[actor.id]
  const estilo = useMemo(() => estiloDe(actor), [actor])

  useFrame((_, delta) => {
    const g = grupo.current
    const actual = leer()
    if (!g || !actual) return
    const [px, pz] = aMundo(actual.x, actual.y)
    // Las personas suben su cuerpo a la altura del asiento dentro de Persona (ver objetivo); aquí solo se
    // compensa el piso del patio y, en las mascotas, el mueble donde duermen. Sumar «asiento» a las personas
    // las haría flotar dos veces; tampoco se sube a una mascota que va caminando.
    const enMueble = mascota && actual.pose !== 'camina' && actual.asiento != null
    const acostado = actual.pose === 'acostado'
    const base = (enPatio(actual) ? ALTO_PATIO : 0) + (enMueble ? actual.asiento : 0) + (acostado ? 0.6 : 0)
    if (!listo.current) {
      listo.current = true
      g.position.set(px, base, pz)
      g.rotation.z = 0
      if (actual.mira != null) g.rotation.y = actual.mira
      return
    }
    // Si la pestaña estuvo oculta, three.js puede entregar un delta enorme: se limita para que el cuerpo no cruce
    // la oficina de un cuadro al otro. El motor ya entrega posiciones con tope; esto es la última red visual.
    const dt = Math.min(delta, 0.12)
    g.rotation.z += (0 - g.rotation.z) * Math.min(1, dt * 10)
    const dx = px - g.position.x
    const dz = pz - g.position.z
    // Todos los actores se interpolan, incluidos los locales. Así una salida o llegada a una silla/cama no se
    // ve como un salto instantáneo; el motor sigue siendo la autoridad de la posición. Durante los 0.32 s de una
    // transición de sentarse/levantarse o acostarse/despertar, el cuerpo se mueve con más calma.
    const transicionando = Boolean(actual.transicion) && performance.now() < actual.transicion.hasta
    // El servidor entrega posiciones cada ~250 ms: una constante de tiempo mayor reparte ese salto y evita el
    // efecto de “avanzar a tirones” entre snapshots. En local se mantiene una respuesta algo más rápida.
    const constante = actual.remoto ? 0.22 : 0.12
    const factor = 1 - Math.exp(-dt / (transicionando ? 0.28 : constante))
    const pasoMax = (actual.remoto ? 8.1 : 5.4) * dt * ESCALA
    const distancia = Math.hypot(dx, dz)
    const escala = pasoMax > 0 && distancia * factor > pasoMax ? pasoMax / (distancia * factor) : 1
    const meta = actual.mira != null ? actual.mira : distancia > 0.02 ? Math.atan2(dx, dz) : null
    const giro = meta == null ? 0 : Math.atan2(Math.sin(meta - g.rotation.y), Math.cos(meta - g.rotation.y))
    // En un cambio de dirección cerrado (>90°), primero gira sobre su eje y no avanza mientras sigue mirando
    // de lado. Después reanuda el paso. El tope de posición sigue evitando saltos al recuperar el retraso.
    if (actual.pose === 'camina' && Math.abs(giro) > Math.PI / 2) girando.current = true
    if (girando.current && Math.abs(giro) < 0.12) girando.current = false
    if (actual.pose !== 'camina') girando.current = false
    if (!girando.current) {
      g.position.x += dx * factor * escala
      g.position.z += dz * factor * escala
    }
    g.position.y += (base - g.position.y) * Math.min(1, factor * 1.4)
    if (meta != null) {
      const giroMax = (girando.current ? 12 : transicionando ? 4 : 7) * dt
      g.rotation.y += giro * Math.min(1, giroMax)
    }
  })

  // Clic en una mascota: mi monito va a acariciarla (si tengo monito en esta oficina); si no, se abre su ficha.
  const elegir = (e) => {
    e.stopPropagation()
    if (e.delta > 4) return // fue un arrastre del plano, no un clic
    if (onMascota) onMascota()
    else onElegir(actor)
  }
  const sobre = (valor) => (e) => {
    e.stopPropagation()
    onEncima(valor ? actor.id : null)
    document.body.style.cursor = valor ? 'pointer' : ''
  }
  const desfase = (actor.usuario ?? actor.id.length) * 1.7
  const [x0, z0] = aMundo(actor.x, actor.y)
  const marca = <object3D ref={ancla} position={[0, mascota ? 0.8 : 2.5, 0]} />

  return (
    <group ref={grupo} position={[x0, 0, z0]} onClick={elegir} onPointerOver={sobre(true)} onPointerOut={sobre(false)}>
      {mascota
        ? <Mascota color={actor.color} especie={actor.especie} leer={leer} desfase={desfase}>{marca}</Mascota>
        : <Persona apariencia={actor.apariencia} leer={leer} desfase={desfase} estilo={estilo} lleva={lleva}>{marca}</Persona>}
    </group>
  )
}

// Recepcionista: no es integrante, siempre está en su escritorio. Casi todo el tiempo escribe en su computadora;
// cada 25 a 60 s suena el teléfono (anillos sobre el aparato), lo contesta y habla unos segundos.
const ID_RECEPCION = 'npc-recepcion'
const APARIENCIA_RECEPCION = { camisa: '#2A8A68', pantalon: '#2B3040', piel: '#E0AC80', cabello: '#4A3020', peinado: 'chongo', lentes: true }
const TIMBRE_S = [25, 60]
const SUENA_S = 2.2
const HABLA_S = [5, 9]
const ANILLO = new TorusGeometry(1, 0.06, 6, 24)
const MATERIALES_ANILLO = [0, 1].map(() => new MeshBasicMaterial({ color: '#5FD8AC', transparent: true, opacity: 0.8, depthWrite: false }))
const MATERIAL_TELEFONO = new MeshStandardMaterial({ color: '#23262F' })
const MATERIAL_TECLAS = new MeshStandardMaterial({ color: '#B8BCCB' })
const CAJA_TELEFONO = new BoxGeometry(1, 1, 1)
const entreS = ([a, b]) => a + Math.random() * (b - a)

// Pausas de la recepcionista: de su escritorio va a las máquinas de la biblioteca o a estirarse a la entrada y siempre
// regresa. Mientras no está, el teléfono suena y nadie contesta.
const LUGARES_RECEPCION = [
  { x: RECEPCIONISTA.x, y: RECEPCIONISTA.y, pose: 'teclea', mira: RECEPCIONISTA.mira, asiento: ALTO_SILLA, estancia: [60000, 120000] },
  // Solo se mueve dentro de recepción: no cruza el patio ni la fuente.
  { x: 39, y: 90, pose: 'pie', mira: MIRA.frente, estancia: [8000, 15000] },
  { x: 43, y: 98, pose: 'pie', mira: MIRA.der, estancia: [8000, 15000] },
  { x: 57, y: 98, pose: 'pie', mira: MIRA.izq, estancia: [8000, 15000] },
  { x: 61, y: 90, pose: 'pie', mira: MIRA.frente, estancia: [8000, 15000] },
]
function Recepcionista({ ancla, rejilla }) {
  const estado = useRef({ pose: 'teclea', asiento: ALTO_SILLA, mira: RECEPCIONISTA.mira })
  const agenda = useRef(null)
  const anillos = useRef([])
  const bocina = useRef()
  const cuerpo = useRef()
  const paseo = usePaseoNpc('recepcion', LUGARES_RECEPCION, rejilla, { regresa: true })
  const leer = useMemo(() => () => estado.current, [])
  useFrame(({ clock }, delta) => {
    const t = clock.elapsedTime
    const ahora = paseo(t)
    const enEscritorio = ahora.indice === 0 && !ahora.caminando
    agenda.current ??= { suena: t + entreS([8, 20]) }
    const a = agenda.current
    if (a.cuelga == null && t >= a.suena + SUENA_S) {
      // Si está en su escritorio contesta; si no, el teléfono deja de sonar y vuelve a sonar más tarde
      if (enEscritorio) a.cuelga = t + entreS(HABLA_S)
      else agenda.current = { suena: t + entreS(TIMBRE_S) }
    }
    if (a.cuelga != null && t >= a.cuelga) agenda.current = { suena: t + entreS(TIMBRE_S) }
    const sonando = t >= a.suena && t < a.suena + SUENA_S
    const hablando = a.cuelga != null && t < a.cuelga
    estado.current = enEscritorio
      ? { pose: hablando ? 'telefono' : 'teclea', asiento: ALTO_SILLA, mira: RECEPCIONISTA.mira }
      : { pose: ahora.pose, asiento: ahora.asiento }
    if (cuerpo.current) {
      const [x, z] = aMundo(ahora.x, ahora.y)
      cuerpo.current.position.x = x
      cuerpo.current.position.z = z
      cuerpo.current.rotation.y = girarHacia(cuerpo.current.rotation.y, ahora.mira ?? 0, Math.min(1, delta * 6))
    }
    if (bocina.current) bocina.current.visible = !hablando
    anillos.current.forEach((anillo, i) => {
      if (!anillo) return
      anillo.visible = sonando
      if (!sonando) return
      const fase = ((t - a.suena) * 1.6 + i / 2) % 1
      anillo.scale.setScalar(0.06 + fase * 0.16)
      anillo.material.opacity = 0.8 * (1 - fase)
    })
  })
  const [px, pz] = aMundo(RECEPCIONISTA.x, RECEPCIONISTA.y)
  const [tx, tz] = aMundo(...TELEFONO_RECEPCION)
  return (
    <group>
      <group ref={cuerpo} position={[px, 0, pz]} rotation-y={RECEPCIONISTA.mira}>
        <Persona apariencia={APARIENCIA_RECEPCION} aspecto="recepcionista" leer={leer} desfase={3.3}>
          <object3D ref={ancla} position={[0, 1.85, 0]} />
        </Persona>
      </group>
      {/* Teléfono sobre el escritorio: base con teclas, auricular (se lo lleva al contestar) y anillos al sonar */}
      <group position={[tx, 1.0, tz]}>
        <mesh geometry={CAJA_TELEFONO} material={MATERIAL_TELEFONO} position={[0, 0.03, 0]} scale={[0.2, 0.06, 0.16]} castShadow />
        <mesh geometry={CAJA_TELEFONO} material={MATERIAL_TECLAS} position={[0.04, 0.062, 0.02]} scale={[0.08, 0.006, 0.08]} />
        <mesh ref={bocina} geometry={CAJA_TELEFONO} material={MATERIAL_TELEFONO} position={[-0.05, 0.08, 0]}
          scale={[0.05, 0.04, 0.2]} castShadow />
        {[0, 1].map((i) => (
          <mesh key={i} ref={(nodo) => { anillos.current[i] = nodo }} geometry={ANILLO}
            material={MATERIALES_ANILLO[i]} position={[0, 0.25, 0]} rotation-x={-Math.PI / 2}
            visible={false} />
        ))}
      </group>
    </group>
  )
}
