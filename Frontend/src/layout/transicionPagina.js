// Cambio de página (Layout.jsx y la consola): el <main> va dentro de un <ViewTransition> de React con la sección como key.
// React Router navega dentro de startTransition, así que React usa la View Transitions API del navegador: la página
// anterior sale con un desvanecido corto (--anim-rapida) mientras la nueva entra subiendo un poco (--anim-media), cruzadas,
// sin esperar a que termine la salida. El título de la barra superior se cruza igual (estructura.css, «Cambio de página»).
// Sin la API, React cambia la página sin animación y queda la entrada de siempre (.pagina-entra de animaciones.css).
export const CLASES_PAGINA = { enter: 'vt-pagina-entra', exit: 'vt-pagina-sale', default: 'none' }

const conViewTransitions = typeof document !== 'undefined' && typeof document.startViewTransition === 'function'
export const claseEntradaPagina = conViewTransitions ? undefined : 'pagina-entra'
