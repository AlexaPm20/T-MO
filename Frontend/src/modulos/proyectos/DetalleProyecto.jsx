// Librerías
import { AlignLeft, Book, CalendarDays, Target, Users, Wallet } from 'lucide-react'

// Componentes
import Modal from '../../componentes/Modal'

// Utilidades
import { ESTADOS_PROYECTO, fechaLarga, moneda, PRIORIDADES } from '../../utilidades/formato'

// Archivos del módulo
import AdjuntosDetalle from './AdjuntosDetalle'
import { htmlProyecto } from './texto'
import { useAparecerAlScroll } from '../../utilidades/scroll'

// Detalle de solo lectura del proyecto; onEditar solo llega si lo lidero
export default function DetalleProyecto({ proyecto, onCerrar, onEditar }) {
  useAparecerAlScroll('.proyecto-detalle-seccion', proyecto?.id)
  return <Modal titulo="Detalle del proyecto" ancho={1020} className="proyecto-modal" onCerrar={onCerrar}>
    <div className="proyecto-modal-cuerpo">
      <div className="proyecto-detalle-hero"><div><div className="proyecto-etiquetas">
        <div className={`proyecto-etiqueta estado-${proyecto.estado}`}><span />{ESTADOS_PROYECTO[proyecto.estado]}</div>
        <div className={`proyecto-etiqueta prioridad-${proyecto.prioridad}`}>Prioridad {PRIORIDADES[proyecto.prioridad]?.etiqueta}</div>
        {proyecto.archivado && <div className="proyecto-etiqueta estado-pendiente">Archivado</div>}
      </div><h2>{proyecto.nombre}</h2></div></div>
      <div className="proyecto-detalle-grid">
        <div className="proyecto-detalle-textos">
          <section className="proyecto-detalle-seccion proyecto-datos proyecto-datos-resumen pd-resumen">
            <h3><Book size={18} /> Información general</h3>
            <div className="proyecto-informacion-general">
              <div className="proyecto-dato-item">
                <CalendarDays size={18} />
                <div>
                  <dt>Fecha de creación</dt>
                  <dd>{fechaLarga(proyecto.fecha_inicio)}</dd>
                </div>
              </div>
              <div className="proyecto-dato-item">
                <CalendarDays size={18} />
                <div>
                  <dt>Fin estimado</dt>
                  <dd>{proyecto.fecha_fin ? fechaLarga(proyecto.fecha_fin) : 'Sin fecha definida'}</dd>
                </div>
              </div>
              <div className="proyecto-dato-item">
                <Wallet size={18} />
                <div>
                  <dt>Presupuesto</dt>
                  <dd>{moneda(proyecto.presupuesto)}</dd>
                </div>
              </div>
              <div className="proyecto-dato-item">
                <Users size={18} />
                <div>
                  <dt>{proyecto.lideres?.length === 1 ? 'Líder del proyecto' : 'Líderes del proyecto'}</dt>
                  <dd>{proyecto.lideres?.length ? proyecto.lideres.join(', ') : 'Sin líder asignado'}</dd>
                </div>
              </div>
            </div>
          </section>
          <section className="proyecto-detalle-seccion pd-objetivos"><h3><Target size={18} /> Objetivos</h3><div className="proyecto-texto-html" dangerouslySetInnerHTML={{ __html: htmlProyecto(proyecto.objetivos) }} /></section>
          <section className="proyecto-detalle-seccion pd-descripcion"><h3><AlignLeft size={18} /> Descripción</h3>{proyecto.descripcion ? <div className="proyecto-texto-html" dangerouslySetInnerHTML={{ __html: htmlProyecto(proyecto.descripcion) }} /> : <p className="sub">Este proyecto todavía no tiene descripción.</p>}</section>
          <AdjuntosDetalle key={proyecto.id} proyectoId={proyecto.id} />
        </div>
      </div>
    </div>
    <div className="proyecto-modal-pie"><button type="button" className="btn ghost" onClick={onCerrar}>Cerrar</button>{onEditar && <button type="button" className="btn" onClick={onEditar}>Editar proyecto</button>}</div>
  </Modal>
}
