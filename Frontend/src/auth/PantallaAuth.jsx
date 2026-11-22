import { useRef } from 'react'

import { useParalaje } from '../utilidades/scroll'

// Logos
import logotipoClaro from '../assets/logos/tmo-logotipo-claro.svg'
import logotipoOscuro from '../assets/logos/tmo-logotipo-oscuro.svg'

// Marco de las pantallas de acceso: marca a la izquierda y el contenido a la derecha
export default function PantallaAuth({ titulo, sub, compacto, onSubmit, formulario, children }) {
  const Contenido = onSubmit ? 'form' : 'div'
  const marco = useRef(null)
  useParalaje(marco)
  return (
    <div className="login" ref={marco}>
      <div className="login-caja">
        <section className="login-marca">
          <img src={logotipoOscuro} alt="T'MO · Teammates Multi Organizational" />
          <h2>¡Bienvenido de nuevo!</h2>
          <p>Organiza proyectos, actividades, reuniones y documentos de tu equipo en un solo lugar.</p>
        </section>

        <Contenido className={`login-form${compacto ? ' compacto' : ''}`} {...(onSubmit ? { onSubmit, noValidate: true, ...formulario } : {})}>
          <img className="login-logo-movil" src={logotipoClaro} alt="T'MO · Teammates Multi Organizational" />
          <h1>{titulo}</h1>
          {sub && <p className="sub">{sub}</p>}
          {children}
        </Contenido>
      </div>
    </div>
  )
}
