// Librerías
import { CalendarDays, FileText, FolderKanban } from 'lucide-react'

// Logos
import logotipoClaro from '../assets/logos/tmo-logotipo-claro.svg'
import logotipoOscuro from '../assets/logos/tmo-logotipo-oscuro.svg'

// Marco de las pantallas de acceso en bento: mosaicos de marca a la izquierda y el contenido a la derecha
export default function PantallaAuth({ titulo, sub, compacto, onSubmit, children }) {
  const Contenido = onSubmit ? 'form' : 'div'
  return (
    <div className="login">
      <div className="login-caja">
        <section className="login-marca">
          <img src={logotipoOscuro} alt="T'MO · Teammates Multi Organizational" />
          <h2>¡Bienvenido de nuevo!</h2>
          <p>Organiza proyectos, actividades, reuniones y documentos de tu equipo en un solo lugar.</p>
        </section>
        <ul className="login-mosaicos" aria-hidden="true">
          <li><i className="kpi-ico"><FolderKanban size={20} /></i>Proyectos</li>
          <li><i className="kpi-ico"><CalendarDays size={20} /></i>Reuniones</li>
          <li><i className="kpi-ico"><FileText size={20} /></i>Documentos</li>
        </ul>

        <Contenido className={`login-form${compacto ? ' compacto' : ''}`} {...(onSubmit ? { onSubmit, noValidate: true } : {})}>
          <img className="login-logo-movil" src={logotipoClaro} alt="T'MO · Teammates Multi Organizational" />
          <h1>{titulo}</h1>
          {sub && <p className="sub">{sub}</p>}
          {children}
        </Contenido>
      </div>
    </div>
  )
}
