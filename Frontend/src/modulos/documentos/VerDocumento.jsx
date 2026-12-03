import { useCallback, useEffect, useRef, useState } from 'react'
// Librerías
import { useQuery } from '@tanstack/react-query'
import { LoaderCircle, Pencil, Trash2 } from 'lucide-react'
import { IconoPdf, IconoWord } from '../../componentes/IconosDocumento'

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
import { aviso } from '../../componentes/aviso'

// Utilidades
import { cargarSuperDoc } from '../../utilidades/word'

// Archivos del módulo
import Documento from './Documento'
import { TIPOS } from './tipos'
import Esqueleto from '../../componentes/Esqueleto'
import EstadoContenido from '../../componentes/EstadoContenido'
import { useAparece } from '../../componentes/cargaSuave'
import { useProgresoLectura } from '../../utilidades/scroll'
import VisorPdf from './VisorPdf'
import { usePdfDocumento } from './vistaPdf'

// Muestra un reporte o minuta con comentarios y descargas
export default function VerDocumento({ tipo, id, plantillaDe, meta, nombre, onPdf, onWord, onEditar, onEliminar, onCambio, onCerrar }) {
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
  // Vista rápida: el PDF del servidor; si no se puede preparar, se muestra el documento original con SuperDoc
  const pdf = usePdfDocumento(tipo, r)
  const [sinVistaRapida, setSinVistaRapida] = useState(false)
  const [descargando, setDescargando] = useState('') // 'pdf' | 'word'
  const fallarVista = useCallback(() => setSinVistaRapida(true), [])
  const vistaCaida = sinVistaRapida || !!pdf.error
  useEffect(() => {
    if (pdf.error || sinVistaRapida) aviso('No se pudo preparar la vista rápida; se muestra el documento original')
  }, [pdf.error, sinVistaRapida])

  const puedeEditar = r && (r.creado_por === usuario.id || rol === 'lider')
  const descargar = async (cual, accion) => {
    if (!accion || descargando) return
    setDescargando(cual)
    try { await accion(r) } finally { setDescargando('') }
  }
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
          {puedeEditar && (
            <button className="btn ghost" onClick={() => onEditar(r)}
              onMouseEnter={() => cargarSuperDoc().catch(() => undefined)} onFocus={() => cargarSuperDoc().catch(() => undefined)}>
              <Pencil size={16} /> Editar
            </button>
          )}
          {puedeEditar && <button className="btn ghost peligro-suave" onClick={() => onEliminar(r)}><Trash2 size={16} /> Eliminar</button>}
          <button className="btn ghost" disabled={!!descargando} aria-busy={descargando === 'word'}
            onClick={() => descargar('word', onWord)}>
            {descargando === 'word' ? <LoaderCircle className="giro" size={16} /> : <IconoWord />} Word
          </button>
          <button className="btn sec" disabled={!!descargando} aria-busy={descargando === 'pdf'}
            onClick={() => descargar('pdf', onPdf)}>
            {descargando === 'pdf' ? <LoaderCircle className="giro" size={16} /> : <IconoPdf />} Descargar PDF
          </button>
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
                  {vistaCaida ? <EditorWord documento={r.archivo} soloLectura />
                    : pdf.data ? <VisorPdf key={r.fecha_actualizacion ?? r.id} documento={pdf.data} onFallo={fallarVista} />
                      : <Esqueleto forma="detalle" className="esq-con-margen" />}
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
