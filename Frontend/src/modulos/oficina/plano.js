// Contrato dimensional único de la oficina.
// 1 unidad lógica = 0.30 m; la oficina mide 120 × 120 unidades = 36 × 36 m.
// La escena 3D convierte las coordenadas del plano con `aMundo`: x hacia la derecha y «y» hacia el frente
// (eje z de Three.js). Todo el código que dibuje, limite la cámara o calcule rutas debe usar estas constantes.
export const LADO_LOGICO = 120
export const ESCALA = 0.30
export const CENTRO = 60
export const LADO_FISICO = LADO_LOGICO * ESCALA

export const aMundo = (x, y) => [(x - CENTRO) * ESCALA, (y - CENTRO) * ESCALA]
export const deMundo = (x, z) => [x / ESCALA + CENTRO, z / ESCALA + CENTRO]
