import { useRef } from 'react'
// Librerías
import { useQuery } from '@tanstack/react-query'
import { Download, Pencil, Trash2 } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Sesión
import { useSesion } from '../../auth/contexto'
import { useRol } from '../../layout/proyectoActivo'

// Componentes
import Avatar from '../../componentes/Avatar'
import Comentarios from '../../componentes/Comentarios'
import EditorWord from '../../componentes/EditorWord'
import Modal from '../../componentes/Modal'

// Archivos del módulo
import Documento from './Documento'
import { TIPOS } from './tipos'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import { useAparece } from '../../componentes/cargaSuave'
import { useProgresoLectura } from '../../utilidades/scroll'

// Muestra un reporte o minuta con comentarios y descargas
export default function VerDocumento({ tipo, id, plantillaDe, meta, nombre, onPdf, onEditar, onEliminar, onCambio, onCerrar }) {
  const papel = useRef(null)
  const barraLectura = useRef(null)
  const t = TIPOS[tipo]
  const { usuario } = useSesion()
  const rol = useRol()
  const { data: r, isLoading, error } = useQuery({
    queryKey: ['documento', tipo, id],
    queryFn: async () => {
      const documento = await api(t.api.detalle(id))
      onCambio() // la lista vuelve a contar las vistas
      return documento
    },
  })
  useProgresoLectura(papel, barraLectura, r?.id)
  const entrada = useAparece(isLoading)

  const puedeEditar = r && (r.creado_por === usuario.id || rol === 'lider')
  const lateral = r && (
    <>
      <p className="sub doc-mt-12">Visto por</p>
      <div className="row envuelve doc-gap-6 doc-mt-4">
        {r.vistos_por.map((u) => <Avatar key={u} nombre={nombre(u)} />)}
      </div>
      <h2 className="doc-mt-20">Comentarios</h2>
      <Comentarios tipo={tipo} id={r.id} nombre={nombre} alCambiar={onCambio} />
    </>
  )

  return (
    <Modal titulo={r?.nombre ?? t.titulo} ancho={r?.archivo ? 1240 : 1100} documento onCerrar={onCerrar}
      extra={r && (
        <>
          {puedeEditar && <button className="btn ghost" onClick={() => onEditar(r)}><Pencil size={16} /> Editar</button>}
          {puedeEditar && <button className="btn ghost peligro-suave" onClick={() => onEliminar(r)}><Trash2 size={16} /> Eliminar</button>}
          {r.archivo && <a href={r.archivo} download={`${r.nombre}.docx`} className="btn ghost doc-sin-subrayado"><Download size={16} /> Word</a>}
          <button className="btn sec" onClick={() => onPdf(r)}><Download size={16} /> Descargar PDF</button>
        </>
      )}>
      {isLoading ? <Esqueleto forma="detalle" className="esq-con-margen" />
        : error ? <EstadoContenido error compacto titulo="No se pudo abrir el documento"
          descripcion="Revisa tu conexión y vuelve a intentarlo." />
          : (
            // El documento ocupa el alto a la izquierda (solo él se desplaza) y los comentarios van en su propia columna
            <div className={`ver-word ${entrada}`}>
              {r.archivo ? (
                <div className="columna">
                  <p className="sub doc-meta">{meta(r)}</p>
                  <EditorWord documento={r.archivo} soloLectura />
                </div>
              ) : (
                <div className="desplaza ver-papel" ref={papel}>
                  <div className="progreso-lectura" ref={barraLectura} aria-hidden="true"><i /></div>
                  <div className="paper">
                    <Documento plantilla={plantillaDe(r.plantilla_documento)} nombre={r.nombre} meta={meta(r)} contenido={r.contenido} />
                  </div>
                </div>
              )}
              <div className="ver-lateral">{lateral}</div>
            </div>
          )}
    </Modal>
  )
}
