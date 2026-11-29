// Conversión del plano lógico a metros de la escena 3D: x hacia la derecha y «y» hacia el frente (eje z de Three.js).
// La oficina conserva sus coordenadas internas de 100, pero se expande a 36 × 36 m (120 × 120 unidades del plano).
export const ESCALA = 0.36
export const LADO = 36
export const CENTRO = 50

export const aMundo = (x, y) => [(x - CENTRO) * ESCALA, (y - CENTRO) * ESCALA]
