// Íconos de PDF y Word de toda la app: la misma hoja de lucide con una banda de color y su sigla, para que se
// distingan de un vistazo (rojo «PDF», azul «W») aunque estén uno junto al otro. Los colores salen de los tokens.

function IconoHoja({ size, sigla, clase }) {
  return (
    <svg className={`icono-doc ${clase}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <rect className="icono-doc-banda" x="0" y="10.5" width={sigla.length > 1 ? 20 : 13} height="10.5" rx="2.5" stroke="none" />
      <text className="icono-doc-sigla" x={sigla.length > 1 ? 10 : 6.5} y="18.7" textAnchor="middle" stroke="none"
        fontSize={sigla.length > 1 ? 8 : 10} fontWeight="800">{sigla}</text>
    </svg>
  )
}

export const IconoPdf = ({ size = 16 }) => <IconoHoja size={size} sigla="PDF" clase="es-pdf" />
export const IconoWord = ({ size = 16 }) => <IconoHoja size={size} sigla="W" clase="es-word" />
