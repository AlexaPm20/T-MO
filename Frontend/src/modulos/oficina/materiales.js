import { BoxGeometry, MeshStandardMaterial } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// Geometría y materiales compartidos por todos los monitos: una sola caja de 1 x 1 x 1 (escalada) y un material por
// color, así con muchos personajes no se crean cientos de geometrías y materiales iguales.
export const CAJA = new BoxGeometry(1, 1, 1)
// La misma caja con las orillas redondeadas: da el estilo chibi suave a los monitos y las mascotas
export const CAJA_REDONDA = new RoundedBoxGeometry(1, 1, 1, 3, 0.2)
// Casi una esfera: para la cabeza chibi
export const CAJA_SUAVE = new RoundedBoxGeometry(1, 1, 1, 5, 0.42)
const MATERIALES = new Map()
export function material(color) {
  if (!MATERIALES.has(color)) MATERIALES.set(color, new MeshStandardMaterial({ color, roughness: 0.75 }))
  return MATERIALES.get(color)
}
