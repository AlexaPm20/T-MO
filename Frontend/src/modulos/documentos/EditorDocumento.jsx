// Librerías
import { useMutation } from '@tanstack/react-query'
import { useRef, useState } from 'react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Componentes
import { aviso } from '../../componentes/aviso'
import EditorConFormato from '../../componentes/EditorConFormato'
import EditorWord from '../../componentes/EditorWord'
import Encabezado from '../../componentes/Encabezado'

// Utilidades
import { aLocal, deLocal, fechaHora, fechaLarga, hoyIso } from '../../utilidades/formato'
import { limpiarHtml, textoDe } from '../../utilidades/html'
import { subirDocx } from '../../utilidades/word'

// Archivos del módulo
import Documento from './Documento'
import { TIPOS } from './tipos'

// Valores iniciales del formulario
const inicialDe = (plantilla) =>
  Object.fromEntries((plantilla?.campos ?? []).filter((c) => c.contenido).map((c) => [c.clave, c.contenido]))

// Crea o edita un reporte o minuta
export default function EditorDocumento({ tipo, documento, plantillas, equipos, proyecto, autor, onSalir, onGuardado }) {
  const t = TIPOS[tipo]
  const [v, setV] = useState(() => ({
    fechaInicio: aLocal(documento?.fecha_inicio),
    plantilla: documento?.plantilla_documento ?? plantillas[0]?.id,
    nombre: documento?.nombre ?? '',
    descripcion: documento?.descripcion ?? '',
    equipo: documento?.equipo ?? equipos[0]?.id,
    contenido: documento?.contenido ?? inicialDe(plantillas[0]),
  }))
  const [pestana, setPestana] = useState('final')
  const [error, setError] = useState('')
  const word = useRef(null)
  const plantilla = plantillas.find((p) => p.id === v.plantilla)
  const equipo = equipos.find((e) => e.id === v.equipo)
  const meta = [proyecto.nombre, equipo?.nombre, fechaLarga(documento?.fecha_registro ?? hoyIso()), autor,
    v.fechaInicio && `Reunión: ${fechaHora(deLocal(v.fechaInicio))}`].filter(Boolean).join(' · ')

  const cambiar = (campo, valor) => {
    setV((previo) => ({ ...previo, [campo]: valor }))
    setPestana('final')
  }

  // Al cambiar de plantilla, los campos vacíos toman el contenido inicial de la nueva
  const elegirPlantilla = (p) => {
    setV((previo) => {
      const contenido = { ...inicialDe(p) }
      for (const [clave, valor] of Object.entries(previo.contenido)) if (textoDe(valor)) contenido[clave] = valor
      return { ...previo, plantilla: p.id, contenido }
    })
    setPestana('final')
  }

  // El .docx que se edita: el del documento si ya es de esa plantilla; si no, una copia del de la plantilla
  const documentoWord = plantilla?.archivo
    && (documento?.archivo && documento.plantilla_documento === plantilla.id ? documento.archivo : plantilla.archivo)

  const guardar = useMutation({
    mutationFn: async () => {
      // Solo se guardan los campos de la plantilla elegida, con el HTML ya limpio
      const contenido = Object.fromEntries(plantilla.campos
        .filter((c) => textoDe(v.contenido[c.clave]))
        .map((c) => [c.clave, limpiarHtml(v.contenido[c.clave])]))
      const archivo = plantilla.archivo ? await subirDocx(await word.current.exportar(), v.nombre) : null
      const datos = { nombre: v.nombre.trim(), descripcion: v.descripcion.trim() || null, equipo: v.equipo,
        plantilla_documento: v.plantilla, contenido, archivo,
        ...(tipo === 'minuta' ? { fecha_inicio: deLocal(v.fechaInicio) } : {}) }
      return documento ? api(t.api.detalle(documento.id), { metodo: 'PATCH', datos }) : api(t.api.crear, { metodo: 'POST', datos })
    },
    onSuccess: () => {
      aviso(documento ? t.actualizado : t.publicado)
      onGuardado()
    },
    onError: (e) => setError(e.message),
  })

  const publicar = () => {
    if (!v.nombre.trim()) return setError('Escribe un título para publicar.')
    if (!v.equipo) return setError('Este proyecto aún no tiene equipos.')
    if (!plantilla.archivo && !plantilla.campos.some((c) => textoDe(v.contenido[c.clave]))) {
      return setError('Escribe al menos uno de los campos.')
    }
    setError('')
    guardar.mutate()
  }

  return (
    <>
      <Encabezado titulo={documento ? t.editar : t.nuevo} sub="Elige una plantilla, redacta cada campo y revisa cómo quedará">
        <button className="btn ghost" onClick={onSalir}>Cancelar</button>
      </Encabezado>

      <div className="grid editor llena">
        <div className="card">
          <h2>1. Plantilla</h2>
          {plantillas.map((p) => (
            <button key={p.id} className="tpl" aria-pressed={v.plantilla === p.id} onClick={() => elegirPlantilla(p)}>
              <b>{p.nombre}</b><br />
              <span className="sub">{p.archivo ? 'Documento Word' : p.campos.map((c) => c.etiqueta).join(' · ')}</span>
            </button>
          ))}

          <h2 style={{ marginTop: 20 }}>2. Información</h2>
          <div className="frm c1" style={{ marginTop: 0 }}>
            <label>Título *
              <input value={v.nombre} maxLength={150} placeholder={t.ejemplo}
                onChange={(e) => cambiar('nombre', e.target.value)} />
            </label>
            <label>Descripción corta
              <input value={v.descripcion} onChange={(e) => cambiar('descripcion', e.target.value)} />
            </label>
            {tipo === 'minuta' && (
              <label>Fecha y hora de la reunión
                <input type="datetime-local" value={v.fechaInicio} onChange={(e) => cambiar('fechaInicio', e.target.value)} />
              </label>
            )}
            <label>Equipo *
              <select value={v.equipo ?? ''} onChange={(e) => cambiar('equipo', Number(e.target.value))}>
                {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </label>
          </div>

          {!plantilla?.archivo && <h2 style={{ marginTop: 20 }}>3. Contenido</h2>}
          {plantilla?.archivo && <p className="nota" style={{ marginTop: 16 }}>Redacta {t.el} directamente en el documento Word.</p>}
          {plantilla?.campos.map((c) => (
            <div key={`${v.plantilla}-${c.clave}`} style={{ marginTop: 12 }}>
              <p style={{ fontWeight: 600 }}>{c.etiqueta}</p>
              <EditorConFormato etiqueta={c.etiqueta} valor={v.contenido[c.clave] ?? ''}
                onChange={(html) => cambiar('contenido', { ...v.contenido, [c.clave]: html })} />
            </div>
          ))}

          <button className="btn" style={{ width: '100%', marginTop: 16 }} disabled={guardar.isPending} onClick={publicar}>
            {guardar.isPending ? 'Guardando…' : documento ? 'Guardar cambios' : 'Publicar para el equipo'}
          </button>
          <p className="error" role="alert">{error}</p>
        </div>

        {documentoWord ? <EditorWord documento={documentoWord} ref={word} /> : (
        <div>
          <div className="chips">
            <button className="chip" aria-pressed={pestana === 'plantilla'} onClick={() => setPestana('plantilla')}>Vista de la plantilla</button>
            <button className="chip" aria-pressed={pestana === 'final'} onClick={() => setPestana('final')}>Documento final</button>
          </div>
          <div className="paper">
            <Documento plantilla={plantilla} nombre={v.nombre} meta={meta} contenido={v.contenido} vacio={pestana === 'plantilla'} />
          </div>
        </div>
        )}
      </div>
    </>
  )
}
