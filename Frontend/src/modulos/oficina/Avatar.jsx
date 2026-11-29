// Avatar plano de la lista: el monito 3D visto de frente (cabeza y torso), con su piel, peinado, lentes y prenda.
// Medidas en centésimas de las del personaje 3D (Personaje.jsx), así se ve igual que en el mapa.
import { normalizarApariencia } from './datos'
const OJOS = '#2A2230'
const SOMBRA = 'rgba(0, 0, 0, .14)'

// Bloque con su cara lateral más oscura, para que se lea como volumen
function Bloque({ x, y, w, h, color, lado = 0.22 }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} fill={color} />
      <rect x={x + w * (1 - lado)} y={y} width={w * lado} height={h} fill={SOMBRA} />
    </>
  )
}

// Cabello que va detrás de la cara: melena, volumen del afro, chongo y coleta.
// Se dibuja antes de la cabeza para que nunca tape los ojos, la boca ni los lentes.
function CabelloAtras({ peinado, color }) {
  switch (peinado) {
    case 'largo':
      return <rect x="18" y="10" width="44" height="42" rx="6" fill={color} />
    case 'afro':
      return (
        <>
          <rect x="14" y="1" width="52" height="30" rx="10" fill={color} />
          <rect x="14" y="16" width="9" height="27" rx="4.5" fill={color} />
          <rect x="57" y="16" width="9" height="27" rx="4.5" fill={color} />
        </>
      )
    case 'chongo':
      return <rect x="31" y="-5" width="18" height="16" rx="5" fill={color} />
    case 'cola':
      return <rect x="55" y="9" width="11" height="32" rx="5" fill={color} />
    default:
      return null
  }
}

// Flequillo, casco y mechones laterales: va después de la cara, siempre por encima de la frente (nunca de los ojos).
function CabelloFrente({ peinado, color }) {
  if (peinado === 'pelon') return null
  const rapado = peinado === 'rapado'
  const afro = peinado === 'afro'
  return (
    <>
      <Bloque x={afro ? 16 : 20} y={rapado ? 11 : afro ? 5 : 6} w={afro ? 48 : 40} h={rapado ? 5 : 10} color={color} />
      {peinado === 'corto' && <rect x="21" y="13" width="38" height="6" fill={color} />}
      {peinado === 'flequillo' && <rect x="22" y="13" width="36" height="7" fill={color} />}
      {peinado === 'afro' && <rect x="21" y="12" width="38" height="8" rx="2" fill={color} />}
      {(peinado === 'chongo' || peinado === 'cola') && <rect x="22" y="13" width="36" height="5" fill={color} />}
      {peinado === 'largo' && (
        <>
          <rect x="17.5" y="12" width="5" height="44" fill={color} />
          <rect x="57.5" y="12" width="5" height="44" fill={color} />
          <rect x="22" y="13" width="36" height="6" fill={color} />
        </>
      )}
      {peinado === 'trenzas' && (
        <>
          <rect x="17.5" y="13" width="6" height="43" rx="3" fill={color} />
          <rect x="56.5" y="13" width="6" height="43" rx="3" fill={color} />
          <rect x="22" y="13" width="36" height="6" fill={color} />
        </>
      )}
    </>
  )
}

function Persona({ a, dormido = false }) {
  const prenda = a.prenda ?? 'camisa'
  const estilo = a.estilo_lentes ?? (a.lentes ? 'cuadrados' : 'ninguno')
  const accesorios = a.accesorios ?? []
  const cabeza = accesorios.find((a) => ['audifonos', 'gorra', 'navidad', 'cumpleanos', 'chistoso'].includes(a))
  return (
    <>
      {/* brazos y torso */}
      <Bloque x={3.5} y={58} w={13} h={32} color={a.camisa} />
      <Bloque x={63.5} y={58} w={13} h={32} color={a.camisa} />
      <Bloque x={17} y={53} w={46} h={37} color={a.camisa} />
      <CabelloAtras peinado={a.peinado} color={a.cabello} />
      {/* cabeza y cara */}
      <Bloque x={21} y={15} w={38} h={38} color={a.piel} />
      {dormido ? (
        <>
          <rect x="28" y="31" width="8" height="1.5" fill={OJOS} />
          <rect x="44" y="31" width="8" height="1.5" fill={OJOS} />
        </>
      ) : (
        <>
          <rect x="29.25" y="27.75" width="5.5" height="6.5" fill={OJOS} />
          <rect x="45.25" y="27.75" width="5.5" height="6.5" fill={OJOS} />
        </>
      )}
      <rect x="35" y="40" width="10" height="2" fill="#B5655A" />
      {!dormido && estilo !== 'ninguno' && (
        <g fill={estilo === 'sol' || estilo === 'deportivos' || estilo === 'cuadrados' ? '#20242C' : 'none'} stroke="#3A3F52" strokeWidth="1.6">
          {estilo === 'deportivos' ? <rect x="23" y="28" width="34" height="7" rx="2" /> : (
            <>
              <rect x="25.5" y="26" width="13" height="10" rx={estilo === 'redondos' ? 5 : 0} />
              <rect x="41.5" y="26" width="13" height="10" rx={estilo === 'redondos' ? 5 : 0} />
            </>
          )}
        </g>
      )}
      {prenda === 'sudadera' && <rect x="26" y="58" width="28" height="5" fill="rgba(255,255,255,.25)" />}
      {accesorios.includes('bufanda') && <rect x="29" y="50" width="22" height="6" rx="3" fill="#B97612" />}
      {accesorios.includes('mochila') && (
        <g fill="#3A3F52">
          <rect x="17" y="58" width="5" height="30" />
          <rect x="58" y="58" width="5" height="30" />
        </g>
      )}
      <CabelloFrente peinado={a.peinado} color={a.cabello} />
      {cabeza === 'audifonos' && (
        <g fill="#2E3140">
          <rect x="18" y="12" width="44" height="5" rx="2" />
          <rect x="16" y="16" width="5" height="22" />
          <rect x="59" y="16" width="5" height="22" />
          <rect x="13" y="30" width="10" height="12" rx="2" />
          <rect x="57" y="30" width="10" height="12" rx="2" />
        </g>
      )}
      {cabeza === 'gorra' && (
        <g fill={a.camisa}>
          <rect x="18" y="10" width="44" height="11" rx="5" />
          <rect x="28" y="19" width="38" height="4" />
        </g>
      )}
      {cabeza === 'navidad' && (
        <g>
          <rect x="16" y="14" width="48" height="6" rx="3" fill="#F4F1EA" />
          <path d="M20 14 L39 -2 L58 14 Z" fill="#7E2424" />
          <circle cx="52" cy="6" r="5" fill="#F4F1EA" />
        </g>
      )}
      {cabeza === 'cumpleanos' && (
        <g>
          <path d="M22 15 L39 -4 L56 15 Z" fill="#C9A44C" />
          <path d="M28 8 L50 8 L45 15 L33 15 Z" fill="#E8E2D8" />
          <circle cx="39" cy="-5" r="5" fill="#6E2A2A" />
        </g>
      )}
      {cabeza === 'chistoso' && (
        <g>
          <rect x="17" y="10" width="46" height="10" rx="4" fill="#2F4F3E" />
          <rect x="37" y="0" width="4" height="11" fill="#3B3B3B" />
          <rect x="22" y="-3" width="34" height="4" rx="2" fill="#6E2A2A" transform="rotate(20 39 1)" />
          <circle cx="39" cy="-1" r="3" fill="#C9A44C" />
        </g>
      )}
    </>
  )
}

function Mascota({ color, perro }) {
  return (
    <>
      <Bloque x={25} y={24} w={30} h={46} color={color} />
      <Bloque x={20} y={perro ? 14 : 12} w={7} h={perro ? 12 : 10} color={color} />
      <Bloque x={53} y={perro ? 14 : 12} w={7} h={perro ? 12 : 10} color={color} />
      <Bloque x={27} y={22} w={26} h={24} color={color} />
      <rect x="32" y="29.5" width="4" height="5" fill={OJOS} />
      <rect x="44" y="29.5" width="4" height="5" fill={OJOS} />
      <rect x="37.5" y="37" width="5" height="4" fill={OJOS} />
    </>
  )
}

export default function Avatar({ actor, tamano = 28, dormido = false }) {
  const mascota = actor?.tipo === 'mascota'
  const alto = Math.round(tamano * (mascota ? 76 : 96) / 80)
  return (
    <svg className="pixel-sprite" width={tamano} height={alto} viewBox={mascota ? '0 0 80 76' : '0 -6 80 96'}
      shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {mascota ? <Mascota color={actor.color} perro={actor.especie === 'perro'} />
        : <Persona a={normalizarApariencia(actor.apariencia ?? { camisa: actor?.color ?? '#244CA5', piel: '#E8B98C', cabello: '#34303D', peinado: 'corto' })} dormido={dormido} />}
    </svg>
  )
}
