// Colores que viven fuera de la hoja de estilos (iframes, PDF y paletas guardadas en el servidor),
// donde las variables de :root no llegan.

// Texto principal; el mismo valor de --tx en estilos/global.css.
export const COLOR_TEXTO = '#191338'

// Paleta para las áreas de trabajo del proyecto
export const COLORES_AREA = ['#1D3F8F', '#3A3F47', '#2A8A68', '#B97612', '#21306D', '#B3413A']

// Tema claro de los PDF (utilidades/pdf.js): salen igual aunque la web esté en modo oscuro.
// Son los valores claros de estilos/global.css.
export const COLORES_PDF = {
  texto: COLOR_TEXTO, // --tx
  cuerpo: '#2E2A4A', // --cuerpo
  tenue: '#5f5b78', // --mu
  linea: '#d9dbe8', // --ln
  lineaSuave: '#eceef5', // --ln-suave
  fondo: '#F4F5FA', // --gris-claro
  principal: '#244CA5', // --p
  principalSuave: '#e4e9f6', // --p-soft
  acento: '#5A2D7C', // --a
  ok: '#1F7A5C', // --ok
  warn: '#9A6210', // --warn
  bad: '#B3362B', // --bad
  badSuave: '#f6e1df', // --bad-soft
}
