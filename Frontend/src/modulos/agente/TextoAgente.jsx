// Texto de una respuesta de Tmo-T AI: las enumeraciones «1) … 2) …» y los mensajes largos de varias oraciones se
// muestran como lista, y cada énfasis toma un color según lo que nombra (ruta, botón, nombre o campo) para que la
// persona ubique de un vistazo qué abrir y qué pulsar.

const LARGO_PARA_LISTA = 200 // con menos caracteres el mensaje se queda como un párrafo
const RE_ENUMERACION = /(?:^|\s)(\d{1,2})\)\s+/g

// Separa «Intro: 1) a 2) b ¿Pregunta?» en { intro, puntos, cierre } si los números van seguidos desde 1
function enumeracion(texto) {
  const marcas = [...texto.matchAll(RE_ENUMERACION)]
  if (marcas.length < 2 || marcas.some((m, i) => Number(m[1]) !== i + 1)) return null
  const puntos = marcas.map((m, i) => texto.slice(m.index + m[0].length, marcas[i + 1]?.index ?? texto.length).trim())
  // La pregunta o la indicación final no es parte del último punto
  let cierre = ''
  const ultimo = puntos.at(-1)
  const corte = ultimo.search(/\s¿/)
  if (corte > 0) { cierre = ultimo.slice(corte).trim(); puntos[puntos.length - 1] = ultimo.slice(0, corte).trim() }
  return { intro: texto.slice(0, marcas[0].index).trim(), puntos, cierre }
}

// Oraciones de un texto largo: corta tras «.», «?» o «!» seguidos de espacio y mayúscula (o «¿»)
function oraciones(texto) {
  if (texto.length < LARGO_PARA_LISTA || texto.includes('\n')) return null
  const partes = texto.split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿«*])/).map((p) => p.trim()).filter(Boolean)
  return partes.length >= 3 ? partes : null
}

// Color del énfasis según las palabras que lo preceden o su contenido
function claseEnfasis(contenido, antes) {
  const previo = antes.slice(-24).toLowerCase()
  if (contenido.includes('→') || /\b(abre|ve a|entra a|ir a|en la sección)\s*$/.test(previo)) return 'enfasis-ruta'
  if (/\b(pulsa|presiona|toca|elige|clic en|botón)\s*$/.test(previo)) return 'enfasis-boton'
  if (/\ben\s*$/.test(previo) || /^\s*$/.test(antes)) return 'enfasis-nombre'
  return 'enfasis-campo'
}

// Resalta «nombres» y **énfasis** con su color
function Enfasis({ texto }) {
  const partes = texto.split(/(«[^»]+»|\*\*[^*\n]+\*\*)/)
  let antes = ''
  return partes.map((parte, i) => {
    if (i % 2 === 0) { antes += parte; return parte }
    const nombre = parte.startsWith('«')
    const contenido = nombre ? parte.slice(1, -1) : parte.slice(2, -2)
    const clase = nombre ? 'resalte enfasis-nombre' : claseEnfasis(contenido, antes)
    antes += contenido
    return <strong key={i} className={clase}>{contenido}</strong>
  })
}

export default function TextoAgente({ texto }) {
  if (typeof texto !== 'string') return <p>{texto ?? null}</p>
  const lista = enumeracion(texto)
  if (lista) {
    return (
      <div className="texto-agente">
        {lista.intro && <p><Enfasis texto={lista.intro} /></p>}
        <ol className="texto-agente-lista">{lista.puntos.map((p, i) => <li key={i}><Enfasis texto={p} /></li>)}</ol>
        {lista.cierre && <p className="texto-agente-cierre"><Enfasis texto={lista.cierre} /></p>}
      </div>
    )
  }
  const partes = oraciones(texto)
  if (partes) {
    return (
      <div className="texto-agente">
        <ul className="texto-agente-lista">{partes.map((p, i) => <li key={i}><Enfasis texto={p} /></li>)}</ul>
      </div>
    )
  }
  return <p><Enfasis texto={texto} /></p>
}
