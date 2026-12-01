// Librerías
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell, ChevronDown, LogOut, MonitorPlay, Palette, UserRound } from 'lucide-react'

// Sesión y tema
import { useSesion } from '../auth/contexto'
import { useTema } from '../tema/contexto'

// Componentes
import Avatar from '../componentes/Avatar'
import Flotante from '../componentes/Flotante'
import { Interruptor } from '../componentes/BarraFiltros'
import PrepararPresentacion from '../presentacion/PrepararPresentacion'

// Botón del perfil en la barra superior: abre un panel como el de notificaciones con la cuenta, accesos a perfil y
// notificaciones, el tema (claro u oscuro) y cerrar sesión.
export default function MenuPerfil() {
  const { usuario, salir } = useSesion()
  const { preferencia, tema, cambiarTema } = useTema()
  const [abierto, setAbierto] = useState(false)
  const [preparando, setPreparando] = useState(false)
  const enPerfil = useLocation().pathname.startsWith('/perfil')
  // Si la preferencia es «sistema» (se elige en Mi perfil), se marca el tema que se ve ahora
  const temaActual = preferencia === 'sistema' ? tema : preferencia

  return (
    <>
    <Flotante claseBoton="perfil-cab" clasePanel="panel-perfil" titulo="Mi cuenta" etiqueta="Abrir menú de mi cuenta"
      panelEtiqueta="Mi cuenta" abierto={abierto} onCambio={setAbierto} activo={enPerfil}
      icono={(
        <>
          <Avatar nombre={usuario.nombre_completo} foto={usuario.foto} />
          <span className="nombre-cab">{usuario.nombre_completo}</span>
          <ChevronDown size={15} aria-hidden="true" className="perfil-cab-flecha" />
        </>
      )}>
      {(cerrar) => (
        <>
          <div className="perfil-menu-cab">
            <Avatar nombre={usuario.nombre_completo} foto={usuario.foto} />
            <div>
              <b>{usuario.nombre_completo}</b>
              <span className="sub">{usuario.correo}</span>
            </div>
          </div>
          <nav className="perfil-menu-lista" aria-label="Mi cuenta">
            <Link to="/perfil" className="perfil-menu-item" onClick={cerrar}>
              <UserRound size={17} aria-hidden="true" /> Mi perfil
            </Link>
            <Link to="/notificaciones" className="perfil-menu-item" onClick={cerrar}>
              <Bell size={17} aria-hidden="true" /> Notificaciones
            </Link>
            <button type="button" className="perfil-menu-item" onClick={() => { cerrar(); setPreparando(true) }}>
              <MonitorPlay size={17} aria-hidden="true" /> Preparar presentación
            </button>
            <div className="perfil-menu-item perfil-menu-tema">
              <Palette size={17} aria-hidden="true" /> <span>Tema</span>
              <Interruptor etiqueta="Tema de la interfaz" valor={temaActual} onCambio={cambiarTema}
                opciones={[{ valor: 'claro', etiqueta: 'Claro' }, { valor: 'oscuro', etiqueta: 'Oscuro' }]} />
            </div>
          </nav>
          <div className="perfil-menu-lista perfil-menu-pie">
            <button type="button" className="perfil-menu-item peligro" onClick={() => { cerrar(); salir() }}>
              <LogOut size={17} aria-hidden="true" /> Cerrar sesión
            </button>
          </div>
        </>
      )}
    </Flotante>
    {preparando && <PrepararPresentacion onCerrar={() => setPreparando(false)} />}
    </>
  )
}
