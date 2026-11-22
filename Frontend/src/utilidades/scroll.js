// Efectos ligados al scroll (pendientes.md, fase 2G). Sin re-render de React: escriben variables CSS y atributos data-.
import { useEffect } from 'react'

const reducir = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Progreso de lectura: escribe --progreso (0 a 1) en `barra` según el scroll de `contenedor` (refs de React).
// `clave` vuelve a enganchar cuando aparece el contenido (por ejemplo, al terminar de cargar el documento).
export function useProgresoLectura(contenedor, barra, clave) {
  useEffect(() => {
    const caja = contenedor.current
    const indicador = barra.current
    if (!caja || !indicador) return undefined
    let pedido = 0
    const medir = () => {
      pedido = 0
      const recorrido = caja.scrollHeight - caja.clientHeight
      indicador.style.setProperty('--progreso', recorrido > 0 ? String(Math.min(1, caja.scrollTop / recorrido)) : '0')
      indicador.toggleAttribute('hidden', recorrido <= 8) // documentos cortos: sin barra
    }
    const alMover = () => { if (!pedido) pedido = requestAnimationFrame(medir) }
    medir()
    caja.addEventListener('scroll', alMover, { passive: true })
    const observador = new ResizeObserver(alMover)
    observador.observe(caja)
    for (const hijo of caja.children) observador.observe(hijo) // el contenido puede crecer después de montar
    return () => { caja.removeEventListener('scroll', alMover); observador.disconnect(); cancelAnimationFrame(pedido) }
  }, [contenedor, barra, clave])
}

// Aparecer al hacer scroll: los elementos que coinciden con `selector` entran con un desvanecido la primera vez que se
// ven. Se marcan con data-aparece-scroll y data-visible (no clases) para que React no los borre al volver a dibujar.
// `clave` vuelve a buscar elementos cuando cambia el contenido.
export function useAparecerAlScroll(selector, clave) {
  useEffect(() => {
    const pendientes = [...document.querySelectorAll(selector)].filter((e) => !('visible' in e.dataset))
    pendientes.forEach((e) => { e.dataset.apareceScroll = '' })
    if (!pendientes.length) return undefined
    if (reducir() || !('IntersectionObserver' in window)) {
      pendientes.forEach((e) => { e.dataset.visible = '' })
      return undefined
    }
    const observador = new IntersectionObserver((entradas) => {
      for (const entrada of entradas) {
        if (entrada.isIntersecting) { entrada.target.dataset.visible = ''; observador.unobserve(entrada.target) }
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 })
    pendientes.forEach((e) => observador.observe(e))
    return () => observador.disconnect()
  }, [selector, clave])
}

// Paralaje leve con el mouse (solo pantallas de acceso): escribe --px y --py (-1 a 1) en el elemento
export function useParalaje(elemento) {
  useEffect(() => {
    const caja = elemento.current
    if (!caja || reducir() || !window.matchMedia?.('(hover: hover)').matches) return undefined
    let pedido = 0
    let x = 0
    let y = 0
    const aplicar = () => { pedido = 0; caja.style.setProperty('--px', x.toFixed(3)); caja.style.setProperty('--py', y.toFixed(3)) }
    const mover = (e) => {
      x = (e.clientX / window.innerWidth) * 2 - 1
      y = (e.clientY / window.innerHeight) * 2 - 1
      if (!pedido) pedido = requestAnimationFrame(aplicar)
    }
    window.addEventListener('mousemove', mover, { passive: true })
    return () => { window.removeEventListener('mousemove', mover); cancelAnimationFrame(pedido) }
  }, [elemento])
}
