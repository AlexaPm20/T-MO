// Conversión del plano lógico (0 a 100 en cada eje) a metros de la escena 3D: x hacia la derecha y «y» hacia el
// frente (eje z de Three.js), con el centro del plano en el origen.
export const ESCALA = 0.3
export const LADO = 100 * ESCALA

export const aMundo = (x, y) => [(x - 50) * ESCALA, (y - 50) * ESCALA]
