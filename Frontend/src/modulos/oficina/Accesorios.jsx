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

// Gorro navideño: caída roja, orilla blanca y pompón.
export function GorroNavidad() {
  return (
    <group>
      <Bloque tam={[0.42, 0.08, 0.38]} pos={[0, 0.46, 0]} color="#F4F1EA" suave />
      <Bloque tam={[0.34, 0.22, 0.32]} pos={[0, 0.58, -0.03]} color="#7E2424" suave />
      <Bloque tam={[0.16, 0.2, 0.16]} pos={[0.12, 0.7, -0.12]} color="#7E2424" suave />
      <Bloque tam={[0.1, 0.1, 0.1]} pos={[0.18, 0.82, -0.18]} color="#F4F1EA" suave />
    </group>
  )
}

// Gorro de cumpleaños: cono con franjas y pompón.
export function GorroCumple() {
  return (
    <group>
      <Bloque tam={[0.36, 0.06, 0.34]} pos={[0, 0.46, 0]} color="#C9A44C" suave />
      <Bloque tam={[0.26, 0.12, 0.25]} pos={[0, 0.54, -0.02]} color="#E8E2D8" suave />
      <Bloque tam={[0.2, 0.14, 0.2]} pos={[0, 0.66, -0.05]} color="#6E2A2A" suave />
      <Bloque tam={[0.12, 0.15, 0.12]} pos={[0, 0.78, -0.08]} color="#E8E2D8" suave />
      <Bloque tam={[0.07, 0.07, 0.07]} pos={[0, 0.9, -0.1]} color="#C9A44C" suave />
    </group>
  )
}

// Gorro chistoso: gorro de hélice.
export function GorroChistoso() {
  return (
    <group>
      <Bloque tam={[0.4, 0.1, 0.36]} pos={[0, 0.46, 0]} color="#2F4F3E" suave />
      <Bloque tam={[0.2, 0.14, 0.3]} pos={[0, 0.57, 0]} color="#A68A64" suave />
      <Bloque tam={[0.04, 0.12, 0.04]} pos={[0, 0.68, 0]} color="#3B3B3B" />
      <Bloque tam={[0.34, 0.025, 0.05]} pos={[0, 0.75, 0]} color="#6E2A2A" recto />
      <Bloque tam={[0.05, 0.025, 0.34]} pos={[0, 0.75, 0]} color="#6E2A2A" recto />
      <Bloque tam={[0.07, 0.04, 0.07]} pos={[0, 0.79, 0]} color="#C9A44C" />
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
