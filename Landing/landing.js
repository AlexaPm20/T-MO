// Portada de T'MO: menú móvil, tema, pestañas de módulos y entradas al hacer scroll.
// Todo es opcional: sin este archivo la página se lee completa (las pestañas quedan como lista).

const CLAVE_TEMA = 'tmo-tema'
const raiz = document.documentElement
const medioOscuro = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
const menosMovimiento = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
// Textos de los botones según el idioma de la página (index.html en español, en/index.html en inglés)
const enIngles = raiz.lang === 'en'
const TEXTOS = enIngles
  ? { tema: { claro: 'Switch to light theme', oscuro: 'Switch to dark theme' }, abrirMenu: 'Open menu', cerrarMenu: 'Close menu' }
  : { tema: { claro: 'Cambiar a tema claro', oscuro: 'Cambiar a tema oscuro' }, abrirMenu: 'Abrir menú', cerrarMenu: 'Cerrar menú' }

// Tema: la preferencia manda; sin preferencia guardada se sigue al sistema.
function temaActual() {
  return raiz.dataset.tema === 'oscuro' ? 'oscuro' : 'claro'
}

function guardarTema(tema) {
  try {
    localStorage.setItem(CLAVE_TEMA, tema)
  } catch {
    // Sin almacenamiento la elección dura lo que la visita; el tema actual ya quedó aplicado.
  }
}

function leerTema() {
  try {
    const guardado = localStorage.getItem(CLAVE_TEMA)
    return guardado === 'claro' || guardado === 'oscuro' ? guardado : null
  } catch {
    return null
  }
}

function pintarTema(tema) {
  raiz.dataset.tema = tema
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', tema === 'oscuro' ? '#0D1020' : '#f0f1f7')
  const boton = document.querySelector('[data-tema-boton]')
  if (boton) {
    const siguiente = tema === 'oscuro' ? 'claro' : 'oscuro'
    boton.setAttribute('aria-label', TEXTOS.tema[siguiente])
    boton.setAttribute('title', TEXTOS.tema[siguiente])
  }
}

let eleccionManual = false
pintarTema(temaActual())

const botonTema = document.querySelector('[data-tema-boton]')
if (botonTema) {
  botonTema.addEventListener('click', () => {
    eleccionManual = true
    const siguiente = temaActual() === 'oscuro' ? 'claro' : 'oscuro'
    guardarTema(siguiente)
    pintarTema(siguiente)
  })
}

function seguirAlSistema() {
  if (eleccionManual || leerTema()) return
  pintarTema(medioOscuro && medioOscuro.matches ? 'oscuro' : 'claro')
}
if (medioOscuro) {
  if (medioOscuro.addEventListener) medioOscuro.addEventListener('change', seguirAlSistema)
  else if (medioOscuro.addListener) medioOscuro.addListener(seguirAlSistema)
}

// Menú móvil: botón con aria-expanded, cierra con Escape, al tocar fuera y al elegir un enlace.
const botonMenu = document.querySelector('.menu-boton')
const menuMovil = document.querySelector('[data-menu-movil]')
if (botonMenu && menuMovil) {
  const enlacesMenu = menuMovil.querySelectorAll('a')
  let abierto = false

  const pintarMenu = (estado) => {
    abierto = estado
    botonMenu.setAttribute('aria-expanded', String(estado))
    const accion = estado ? TEXTOS.cerrarMenu : TEXTOS.abrirMenu
    botonMenu.setAttribute('aria-label', accion)
    botonMenu.setAttribute('title', accion)
    menuMovil.dataset.abierto = String(estado)
    if (estado) menuMovil.removeAttribute('inert')
    else menuMovil.setAttribute('inert', '')
  }

  botonMenu.addEventListener('click', () => pintarMenu(!abierto))
  enlacesMenu.forEach((enlace) => enlace.addEventListener('click', () => pintarMenu(false)))
  document.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Escape' || !abierto) return
    pintarMenu(false)
    botonMenu.focus()
  })
  document.addEventListener('pointerdown', (evento) => {
    if (!abierto || menuMovil.contains(evento.target) || botonMenu.contains(evento.target)) return
    pintarMenu(false)
  })
  const anchoGrande = window.matchMedia ? window.matchMedia('(min-width: 901px)') : null
  if (anchoGrande) {
    const cerrarAlCrecer = (evento) => {
      if (evento.matches) pintarMenu(false)
    }
    if (anchoGrande.addEventListener) anchoGrande.addEventListener('change', cerrarAlCrecer)
    else if (anchoGrande.addListener) anchoGrande.addListener(cerrarAlCrecer)
  }
  raiz.classList.add('js-menu')
}

// Pestañas de módulos: flechas, Inicio y Fin; sin JS todos los paneles quedan visibles como lista.
const modulos = document.querySelector('[data-modulos]')
if (modulos) {
  const pestanas = Array.from(modulos.querySelectorAll('[role="tab"]'))
  const paneles = Array.from(modulos.querySelectorAll('[role="tabpanel"]'))
  const activo = () => modulos.querySelector('.modulo-panel.activo')

  // En teléfono la tira mide una fila y se desliza: la pestaña elegida se lleva al borde visible.
  const llevarALaVista = (pestana) => {
    const tira = pestana.parentElement
    if (!tira || tira.scrollWidth <= tira.clientWidth + 1) return
    const caja = tira.getBoundingClientRect()
    const cajaPestana = pestana.getBoundingClientRect()
    const margen = 12
    const movimiento = menosMovimiento && menosMovimiento.matches ? 'auto' : 'smooth'
    if (cajaPestana.left < caja.left + margen) {
      tira.scrollBy({ left: cajaPestana.left - caja.left - margen, behavior: movimiento })
    } else if (cajaPestana.right > caja.right - margen) {
      tira.scrollBy({ left: cajaPestana.right - caja.right + margen, behavior: movimiento })
    }
  }

  const activar = (pestana, enfocar = false) => {
    const destino = document.getElementById(pestana.getAttribute('aria-controls'))
    if (!destino) return
    pestanas.forEach((otra) => {
      const elegida = otra === pestana
      otra.setAttribute('aria-selected', String(elegida))
      otra.tabIndex = elegida ? 0 : -1
    })
    paneles.forEach((panel) => panel.classList.toggle('activo', panel === destino))
    if (enfocar) pestana.focus()
    llevarALaVista(pestana)
  }

  pestanas.forEach((pestana, indice) => {
    pestana.addEventListener('click', () => activar(pestana))
    pestana.addEventListener('keydown', (evento) => {
      const destinos = { ArrowRight: indice + 1, ArrowLeft: indice - 1, Home: 0, End: pestanas.length - 1 }
      if (!(evento.key in destinos)) return
      evento.preventDefault()
      const siguiente = (destinos[evento.key] + pestanas.length) % pestanas.length
      activar(pestanas[siguiente], true)
    })
  })

  // El primer panel ya trae la clase activo: solo se avisa que las pestañas quedaron listas.
  if (activo()) raiz.classList.add('con-pestanas')
}

// Entradas suaves al hacer scroll. Lo que ya está a la vista se deja visible antes de ocultar lo demás.
if (!(menosMovimiento && menosMovimiento.matches) && 'IntersectionObserver' in window) {
  const elementos = Array.from(document.querySelectorAll('.revela'))
  const visibles = elementos.filter((elemento) => elemento.getBoundingClientRect().top < window.innerHeight * .92)
  visibles.forEach((elemento) => elemento.classList.add('visible'))
  raiz.classList.add('js-anim')

  const observador = new IntersectionObserver((entradas) => {
    entradas.forEach((entrada) => {
      if (!entrada.isIntersecting) return
      entrada.target.classList.add('visible')
      observador.unobserve(entrada.target)
    })
  }, { threshold: .08, rootMargin: '0px 0px -6% 0px' })

  elementos.forEach((elemento) => {
    if (!elemento.classList.contains('visible')) observador.observe(elemento)
  })
}
