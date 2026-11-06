import { Book, CalendarDays, Folder, Pencil, Target, Wallet } from 'lucide-react'
import Modal from '../../componentes/Modal'
import { fechaLarga } from '../../utilidades/formato'
import { htmlProyecto } from './texto'
import AdjuntosDetalle from './AdjuntosDetalle'

const ESTADOS = { pendiente: 'Pendiente', en_proceso: 'En proceso', en_pausa: 'En pausa', completado: 'Completado', cancelado: 'Cancelado' }
const PRIORIDADES = { baja: 'Baja', media: 'Media', alta: 'Alta', urgente: 'Urgente' }
const dinero = (valor) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(valor)

export default function DetalleProyecto({ proyecto, onCerrar, onEditar }) {
  return <Modal titulo="Detalle del proyecto" ancho={1020} className="proyecto-modal" onCerrar={onCerrar}>
    <div className="proyecto-modal-cuerpo">
      <div className="proyecto-detalle-hero"><div className="proyecto-icono"><Folder size={27} /></div><div><div className="proyecto-etiquetas">
        <div className={`proyecto-etiqueta estado-${proyecto.estado}`}><span />{ESTADOS[proyecto.estado]}</div>
        <div className={`proyecto-etiqueta prioridad-${proyecto.prioridad}`}>Prioridad {PRIORIDADES[proyecto.prioridad]}</div>
        {proyecto.archivado && <div className="proyecto-etiqueta estado-pendiente">Archivado</div>}
      </div><h2>{proyecto.nombre}</h2></div></div>
      <div className="proyecto-detalle-grid">
        <div className="proyecto-detalle-textos">
          <section className="proyecto-detalle-seccion proyecto-datos" style={{background: '#e4e9f6'}}>
            <h3><Book size={18} /> Información general </h3>
            <div className="proyecto-informarcion-general">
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
                  <dd>{dinero(proyecto.presupuesto)}</dd>
                </div>
              </div>
            </div>
          </section>
          <AdjuntosDetalle key={proyecto.id} proyectoId={proyecto.id} />
          <section className="proyecto-detalle-seccion"><h3><Target size={18} /> Objetivos</h3><div className="proyecto-texto-html" dangerouslySetInnerHTML={{ __html: htmlProyecto(proyecto.objetivos) }} /></section>
          <section className="proyecto-detalle-seccion"><h3>Descripción</h3>{proyecto.descripcion ? <div className="proyecto-texto-html" dangerouslySetInnerHTML={{ __html: htmlProyecto(proyecto.descripcion) }} /> : <p className="sub">Este proyecto todavía no tiene descripción.</p>}</section>
        </div>
      </div>
    </div>
    <div className="proyecto-modal-pie"><button type="button" className="btn ghost" onClick={onCerrar}>Cerrar</button>{onEditar && <button type="button" className="btn" onClick={onEditar}><Pencil size={16} /> Editar proyecto</button>}</div>
  </Modal>
}
