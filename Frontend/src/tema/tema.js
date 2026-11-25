// Tema claro/oscuro. La preferencia se guarda solo en este navegador; «sistema» sigue al sistema operativo.
export const CLAVE_TEMA = 'tmo-tema'
export const TEMAS = ['claro', 'oscuro', 'sistema']

// Si no hay nada guardado se abre en claro, como antes de existir el modo oscuro
export function leerPreferencia() {
  try {
    const guardada = localStorage.getItem(CLAVE_TEMA)
    return TEMAS.includes(guardada) ? guardada : 'claro'
  } catch {
    return 'claro'
  }
}

export function temaDelSistema() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

// Preferencia elegida → tema que se aplica ahora
export function resolverTema(preferencia) {
  return preferencia === 'sistema' ? temaDelSistema() : preferencia
}

// Pone data-tema en <html> (las variables oscuras cuelgan de ahí). Con `animar` se apagan un cuadro las transiciones
// para que no se animen cientos de elementos al cambiar de tema; las animaciones existentes no se tocan.
export function aplicarTema(preferencia, animar = true) {
  const tema = resolverTema(preferencia)
  const raiz = document.documentElement
  if (preferencia !== 'claro') raiz.dataset.preferencia = preferencia
  else delete raiz.dataset.preferencia
  raiz.dataset.tema = tema
  if (!animar) return tema
  raiz.classList.add('sin-transiciones')
  requestAnimationFrame(() => requestAnimationFrame(() => raiz.classList.remove('sin-transiciones')))
  return tema
}

export function guardarPreferencia(preferencia) {
  try {
    localStorage.setItem(CLAVE_TEMA, preferencia)
  } catch { /* navegación privada sin almacenamiento: el tema dura esta visita */ }
}
