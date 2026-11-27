import { BoxGeometry, MeshStandardMaterial } from 'three'

// Geometría y materiales compartidos por todos los monitos: una sola caja de 1 x 1 x 1 (escalada) y un material por
// color, así con muchos personajes no se crean cientos de geometrías y materiales iguales.
export const CAJA = new BoxGeometry(1, 1, 1)
const MATERIALES = new Map()
export function material(color) {
  if (!MATERIALES.has(color)) MATERIALES.set(color, new MeshStandardMaterial({ color }))
  return MATERIALES.get(color)
}
