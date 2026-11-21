// ¿El navegador puede conectar dispositivos USB por puerto serie? (Web Serial: Chrome y Edge, no Firefox)
export const webSerialDisponible = () => typeof navigator !== 'undefined' && 'serial' in navigator
