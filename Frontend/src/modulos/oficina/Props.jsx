import { CylinderGeometry, MeshStandardMaterial } from 'three'

import { CAJA, CAJA_REDONDA, CAJA_SUAVE, material } from './materiales'

// Objetos que los monitos llevan en la mano. Todo se comparte entre personajes (la caja y los materiales de
// «materiales.js» y unos cuantos cilindros). Ninguno lleva marcas ni logotipos.
// Medidas sin escalar (el personaje se dibuja a 1.25): el origen de cada objeto es el punto donde lo toma la mano,
// con el eje y hacia arriba.
const METAL = new MeshStandardMaterial({ color: '#CDD2DA', metalness: 0.6, roughness: 0.35 })
// Los objetos se venían perdiendo en la mano; se agrandan un poco sin cambiar el punto donde se agarran.
export const ESCALA_PROP = 2.1

// Pieza de los monitos y sus objetos: caja con orillas redondeadas; «recto» la deja con esquinas (detalles muy finos) y
// «suave» la hace casi esfera (la cabeza).
export function Bloque({ tam, pos, color, rot, recto = false, suave = false }) {
  return <mesh geometry={recto ? CAJA : suave ? CAJA_SUAVE : CAJA_REDONDA} material={material(color)} position={pos} rotation={rot} scale={tam} castShadow />
}

// Taza: cuerpo un poco más ancho arriba, café oscuro asomando bajo el borde y asa de tres bloques.
const CUERPO_TAZA = new CylinderGeometry(0.043, 0.037, 0.085, 12)
const CAFE = new CylinderGeometry(0.036, 0.036, 0.004, 12)
const PLATITO = new CylinderGeometry(0.075, 0.058, 0.012, 14)
// Lata: cilindro con franja de color, tapa y base de metal con su anillo para abrir.
const CUERPO_LATA = new CylinderGeometry(0.034, 0.034, 0.1, 12)
const FRANJA_LATA = new CylinderGeometry(0.0345, 0.0345, 0.032, 12)
const TAPA_LATA = new CylinderGeometry(0.029, 0.034, 0.009, 12)
// Cara de la paleta de ping-pong (un disco delgado por lado)
const CARA_PALETA = new CylinderGeometry(0.075, 0.075, 0.006, 14)
const DISCO = new CylinderGeometry(1, 1, 1, 14)

export function Taza({ ref, asa = 1, color = '#F5F2EC' }) {
  return (
    <group ref={ref} visible={false} scale={[ESCALA_PROP, ESCALA_PROP, ESCALA_PROP]}>
      <mesh geometry={CUERPO_TAZA} material={material(color)} position={[0, 0.03, 0]} castShadow />
      <mesh geometry={CAFE} material={material('#3B2416')} position={[0, 0.0725, 0]} />
      <Bloque tam={[0.03, 0.012, 0.016]} pos={[asa * 0.053, 0.055, 0]} color={color} />
      <Bloque tam={[0.03, 0.012, 0.016]} pos={[asa * 0.053, 0.01, 0]} color={color} />
      <Bloque tam={[0.012, 0.057, 0.016]} pos={[asa * 0.068, 0.0325, 0]} color={color} />
    </group>
  )
}

// Platito para la taza, plano en la otra mano
export function Platito({ ref }) {
  return <mesh ref={ref} geometry={PLATITO} material={material('#ECE8E1')} visible={false} scale={ESCALA_PROP} castShadow />
}

export function Lata({ ref, color = '#D8343F' }) {
  return (
    <group ref={ref} visible={false} scale={[ESCALA_PROP, ESCALA_PROP, ESCALA_PROP]}>
      <mesh geometry={CUERPO_LATA} material={material(color)} position={[0, 0.02, 0]} castShadow />
      <mesh geometry={FRANJA_LATA} material={material('#F7F4EE')} position={[0, 0.025, 0]} />
      <mesh geometry={TAPA_LATA} material={METAL} position={[0, 0.0745, 0]} />
      <mesh geometry={TAPA_LATA} material={METAL} position={[0, -0.0345, 0]} rotation-x={Math.PI} />
      <Bloque tam={[0.014, 0.004, 0.022]} pos={[0, 0.08, 0.008]} color="#B9BEC7" />
    </group>
  )
}

// Bolsa de papitas: almohadilla de colores vivos, con las orillas prensadas, abierta arriba y papitas asomando.
export function Papitas({ ref, color = '#F28C28' }) {
  return (
    <group ref={ref} visible={false} scale={[ESCALA_PROP, ESCALA_PROP, ESCALA_PROP]}>
      <Bloque tam={[0.13, 0.15, 0.05]} pos={[0, 0.05, 0]} color={color} />
      <Bloque tam={[0.11, 0.11, 0.068]} pos={[0, 0.05, 0]} color={color} />
      <Bloque tam={[0.136, 0.018, 0.02]} pos={[0, -0.03, 0]} color="#C9651A" />
      <Bloque tam={[0.136, 0.012, 0.03]} pos={[0, 0.128, 0]} color="#C9651A" />
      <mesh geometry={DISCO} material={material('#E5484D')} position={[0, 0.055, 0.035]} rotation-x={Math.PI / 2}
        scale={[0.032, 0.004, 0.032]} />
      <Bloque tam={[0.13, 0.016, 0.052]} pos={[0, 0.005, 0]} color="#FFD23F" />
      <Bloque tam={[0.035, 0.028, 0.008]} pos={[-0.03, 0.14, 0.004]} color="#F4C542" rot={[0.2, 0, 0.4]} />
      <Bloque tam={[0.035, 0.028, 0.008]} pos={[0.025, 0.145, -0.006]} color="#EDB93A" rot={[-0.3, 0, -0.3]} />
    </group>
  )
}

// Una papita sola, la que va de la bolsa a la boca
export function Papita({ ref }) {
  return (
    <mesh ref={ref} geometry={CAJA} material={material('#F4C542')} scale={[0.04 * ESCALA_PROP, 0.032 * ESCALA_PROP, 0.008 * ESCALA_PROP]} rotation-z={0.4}
      visible={false} />
  )
}

// Paleta de ping-pong: mango de madera y cara roja de un lado y negra del otro. Va en el marco del antebrazo, con
// el mango saliendo de la mano.
export function Paleta({ ref }) {
  return (
    <group ref={ref} visible={false} scale={[ESCALA_PROP, ESCALA_PROP, ESCALA_PROP]}>
      <Bloque tam={[0.026, 0.08, 0.022]} pos={[0, -0.035, 0]} color="#C08A4E" />
      <group position={[0, -0.145, 0]} rotation-z={Math.PI / 2}>
        <mesh geometry={CARA_PALETA} material={material('#D8343F')} position={[0, 0.004, 0]} castShadow />
        <mesh geometry={CARA_PALETA} material={material('#1F2128')} position={[0, -0.004, 0]} castShadow />
      </group>
    </group>
  )
}

// Auricular de teléfono: barra con el audífono arriba y la bocina abajo, salientes hacia la cara (eje +z).
export function Auricular({ ref }) {
  return (
    <group ref={ref} visible={false} scale={[ESCALA_PROP, ESCALA_PROP, ESCALA_PROP]}>
      <Bloque tam={[0.036, 0.21, 0.034]} pos={[0, 0, 0]} color="#30343F" />
      <Bloque tam={[0.05, 0.045, 0.05]} pos={[0, 0.1, 0.022]} color="#3A3F4D" />
      <Bloque tam={[0.05, 0.045, 0.05]} pos={[0, -0.1, 0.022]} color="#3A3F4D" />
    </group>
  )
}

// Teléfono de bolsillo con la pantalla encendida (la lista de pendientes). Se sujeta con la mano derecha y se
// nivela como la taza o la lata; el motor lo enciende al caminar y al revisar pendientes.
export function Celular({ ref }) {
  return (
    <group ref={ref} visible={false} scale={[ESCALA_PROP, ESCALA_PROP, ESCALA_PROP]}>
      <Bloque tam={[0.078, 0.15, 0.014]} pos={[0, 0, 0]} color="#20242C" />
      <Bloque tam={[0.07, 0.138, 0.004]} pos={[0, 0, -0.009]} color="#39414F" recto />
      <Bloque tam={[0.018, 0.018, 0.002]} pos={[0.02, 0.052, -0.012]} color="#11151C" recto />
      <Bloque tam={[0.064, 0.124, 0.003]} pos={[0, 0.002, 0.009]} color="#8FD3F4" recto />
      <Bloque tam={[0.03, 0.008, 0.002]} pos={[0, 0.055, 0.012]} color="#EAF6FC" recto />
      <Bloque tam={[0.048, 0.007, 0.002]} pos={[0, 0.036, 0.012]} color="#3C6E8F" recto />
      <Bloque tam={[0.04, 0.006, 0.002]} pos={[-0.004, 0.018, 0.012]} color="#3C6E8F" recto />
      <Bloque tam={[0.036, 0.006, 0.002]} pos={[-0.006, 0.002, 0.012]} color="#3C6E8F" recto />
      <Bloque tam={[0.022, 0.006, 0.002]} pos={[0, -0.06, 0.012]} color="#DDE5EA" recto />
    </group>
  )
}
