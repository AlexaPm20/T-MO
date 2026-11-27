// Sprites pixel art internos: no hay imágenes externas ni dependencias.
const PERSONA = [
  '..hhhhhh..',
  '.hhhhhhhh.',
  '.hssssssh.',
  '.sesssses.',
  '.ssssssss.',
  '..ssssss..',
  '..cccccc..',
  '.cccccccc.',
  '.cccccccc.',
  '..cccccc..',
  '..c.cc.c..',
  '..s....s..',
  '..s....s..',
  '..kk..kk..',
]

const GATO = [
  '..h....h..',
  '..hh..hh..',
  '..hhhhhh..',
  '..heeeeh..',
  '..hhhhhh..',
  '..hhhhhh..',
  '..h.hh.h..',
  '..hh..hh..',
]

const PERRO = [
  '..h....h..',
  '..hh..hh..',
  '..hhhhhh..',
  '..heeeeh..',
  '..hhhhhh..',
  '..hhhhhh..',
  '..hhhhhh..',
  '..h.hh.h..',
  '..hh..hh..',
  '..h....h..',
]

export default function PixelSprite({ actor, tamano = 28 }) {
  const mascota = actor?.tipo === 'mascota'
  const filas = mascota ? (actor.especie === 'perro' ? PERRO : GATO) : PERSONA
  const ancho = filas[0].length
  const alto = filas.length
  const color = actor?.color || '#244CA5'
  const colores = {
    h: mascota ? color : '#34303D',
    s: '#E8B98C',
    e: '#2A2230',
    c: color,
    k: '#252A36',
  }
  return (
    <svg className="pixel-sprite" width={tamano} height={Math.round(tamano * alto / ancho)}
      viewBox={`0 0 ${ancho} ${alto}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {filas.flatMap((fila, y) => fila.split('').map((pixel, x) => (
        pixel === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={colores[pixel]} />
      )))}
    </svg>
  )
}
