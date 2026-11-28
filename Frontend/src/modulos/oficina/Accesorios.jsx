// Accesorios del monito. Se dibujan dentro del torso o de la cabeza, con las mismas medidas de bloque que Personaje.jsx.
import { Bloque } from './Props'

const OSCURO = '#2E3140'
const METAL = '#B8BEC7'

// Audífonos de diadema con copas sobre las orejas.
export function Audifonos() {
  return (
    <group>
      <Bloque tam={[0.46, 0.035, 0.05]} pos={[0, 0.5, -0.02]} color={OSCURO} />
      <Bloque tam={[0.03, 0.28, 0.05]} pos={[-0.225, 0.35, -0.02]} color={OSCURO} />
      <Bloque tam={[0.03, 0.28, 0.05]} pos={[0.225, 0.35, -0.02]} color={OSCURO} />
      <Bloque tam={[0.08, 0.11, 0.1]} pos={[-0.235, 0.21, 0.01]} color={OSCURO} />
      <Bloque tam={[0.08, 0.11, 0.1]} pos={[0.235, 0.21, 0.01]} color={OSCURO} />
      <Bloque tam={[0.035, 0.045, 0.02]} pos={[-0.235, 0.21, 0.07]} color={METAL} recto />
      <Bloque tam={[0.035, 0.045, 0.02]} pos={[0.235, 0.21, 0.07]} color={METAL} recto />
    </group>
  )
}

// Gorra con visera al frente.
export function Gorra({ color = '#244CA5' }) {
  return (
    <group>
      <Bloque tam={[0.42, 0.1, 0.38]} pos={[0, 0.48, -0.01]} color={color} suave />
      <Bloque tam={[0.3, 0.035, 0.16]} pos={[0, 0.43, 0.22]} color={color} recto />
      <Bloque tam={[0.035, 0.03, 0.035]} pos={[0, 0.55, 0.02]} color={METAL} />
    </group>
  )
}

// Bufanda gruesa alrededor del cuello, con una punta al frente.
export function Bufanda({ color = '#B97612' }) {
  return (
    <group>
      <Bloque tam={[0.32, 0.075, 0.29]} pos={[0, 0.56, 0]} color={color} suave />
      <Bloque tam={[0.09, 0.22, 0.035]} pos={[0.08, 0.43, 0.15]} color={color} suave />
      <Bloque tam={[0.09, 0.08, 0.04]} pos={[0.08, 0.31, 0.15]} color={color} suave />
    </group>
  )
}

// Poncho largo sobre el torso, con caída de vestido, capa trasera y orilla clara.
export function Poncho({ color = '#5A2D7C' }) {
  return (
    <group>
      <Bloque tam={[0.64, 0.16, 0.42]} pos={[0, 0.51, 0]} color={color} suave />
      <Bloque tam={[0.54, 0.4, 0.035]} pos={[0, 0.3, 0.15]} color={color} suave />
      <Bloque tam={[0.58, 0.055, 0.045]} pos={[0, 0.09, 0.155]} color="#E8E2D8" recto />
      <Bloque tam={[0.14, 0.45, 0.34]} pos={[-0.25, 0.28, 0]} color={color} rot={[0, 0, -0.14]} suave />
      <Bloque tam={[0.14, 0.45, 0.34]} pos={[0.25, 0.28, 0]} color={color} rot={[0, 0, 0.14]} suave />
      <Bloque tam={[0.5, 0.4, 0.035]} pos={[0, 0.28, -0.15]} color={color} suave />
      <Bloque tam={[0.22, 0.035, 0.02]} pos={[0, 0.55, 0.19]} color="#E8E2D8" recto />
    </group>
  )
}

// Mochila pequeña a la espalda, con tirantes sobre los hombros.
export function Mochila() {
  return (
    <group>
      <Bloque tam={[0.3, 0.36, 0.16]} pos={[0, 0.32, -0.22]} color="#3A3F52" suave />
      <Bloque tam={[0.16, 0.08, 0.03]} pos={[0, 0.18, -0.31]} color="#23262F" />
      <Bloque tam={[0.035, 0.46, 0.03]} pos={[-0.15, 0.35, 0.12]} color="#23262F" rot={[0, 0, -0.15]} />
      <Bloque tam={[0.035, 0.46, 0.03]} pos={[0.15, 0.35, 0.12]} color="#23262F" rot={[0, 0, 0.15]} />
    </group>
  )
}
