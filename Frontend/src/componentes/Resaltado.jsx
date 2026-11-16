// Muestra los nombres entre comillas angulares y el énfasis entre asteriscos dobles.
export default function Resaltado({ texto }) {
  if (typeof texto !== 'string') return texto ?? null
  const partes = texto.split(/(«[^»]+»|\*\*[^*\n]+\*\*)/)
  return partes.map((parte, i) => {
    if (i % 2 === 0) return parte
    if (parte.startsWith('«')) return <strong key={i} className="resalte">{parte.slice(1, -1)}</strong>
    return <strong key={i}>{parte.slice(2, -2)}</strong>
  })
}
