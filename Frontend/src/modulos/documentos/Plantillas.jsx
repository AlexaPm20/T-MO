// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Check, Eye, FileText, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { IconoWord } from '../../componentes/IconosDocumento'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { PLANTILLA, PLANTILLAS } from '../api'

// Componentes
import TextoAviso from '../TextoAviso'
import Desplegable from '../Desplegable'
import { clasePresencia, useCruce, useListaPresente } from '../presenciaLista'
import { aviso } from '../../componentes/aviso'
import { confirmar } from '../../componentes/confirmar'
import ErrorCampo from '../../componentes/ErrorCampo'
import EditorConFormato from '../../componentes/EditorConFormato'
import EditorWord from '../../componentes/EditorWord'
import Modal from '../../componentes/Modal'

// Utilidades
import { limpiarHtml, textoDe } from '../../utilidades/html'
import { errorDocx, subirDocx } from '../../utilidades/word'
import { invalido, useErrores } from '../../utilidades/validacion'
import { obligatorio } from '../../utilidades/reglas'

// Archivos del módulo
import Documento from './Documento'
import { TIPOS } from './tipos'
import { nombreCortoPlantilla } from './nombres'
import Selector from '../../componentes/Selector'
import { Interruptor } from '../../componentes/BarraFiltros'

let consecutivo = 0
// Campo vacío de plantilla
const nuevoCampo = (etiqueta = '', contenido = '') => ({ clave: `n${Date.now()}${consecutivo++}`, etiqueta, contenido })
// Plantilla vacía
const vacio = (tipo) => ({ nombre: '', equipo: '', tipo: 'campos', campos: TIPOS[tipo].campos.map((e) => nuevoCampo(e)), word: null })

// Catálogo de plantillas de reporte o minuta
export default function Plantillas({ tipo, plantillas, equipos, onCerrar }) {
  const t = TIPOS[tipo]
  const cliente = useQueryClient()
  const [vista, setVista] = useState('lista') // 'lista' | 'nueva' | plantilla Word de la que se hace una copia
  const [v, setV] = useState(() => vacio(tipo))
  const [abierto, setAbierto] = useState(null) // clave del campo con el contenido desplegado
  const [viendo, setViendo] = useState(null) // plantilla que se está viendo
  // Al pasar de la lista a una vista previa, a una plantilla nueva o a una copia, el contenido entra con un desvanecido
  const cruce = useCruce(viendo ? `ver-${viendo.id}` : typeof vista === 'string' ? vista : `copia-${vista.id}`)
  const filasPlantilla = useListaPresente(plantillas)
  // Solo se siguen los campos del formulario visible: al abrirlo con otra plantilla no salen los de antes
  const filasCampo = useListaPresente(vista === 'nueva' && !viendo ? v.campos : [], (c) => c.clave)
  // Reglas de la plantilla: se revisan al salir de cada campo y en vivo después del primer error
  const revisar = () => {
    const campos = v.campos.map((c) => c.etiqueta.trim())
    return {
      nombre: obligatorio(v.nombre, 'Escribe el nombre de la plantilla.'),
      word: v.tipo === 'word' && !v.word ? 'Sube un documento Word o empieza uno en blanco.' : '',
      campos: v.tipo === 'word' ? '' : !campos.length ? 'Agrega al menos un campo.'
        : campos.some((c) => !c) ? 'Cada campo necesita un nombre.'
          : new Set(campos.map((c) => c.toLowerCase())).size !== campos.length ? 'Hay campos con el mismo nombre.' : '',
    }
  }
  const { errores, validar, limpiar, deApi, general, formulario } = useErrores(revisar)
  const word = useRef(null)
  const selectorWord = useRef(null)
  const [arrastrando, setArrastrando] = useState(false)
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['plantillas', tipo] })
  const equipoDe = (id) => equipos.find((e) => e.id === id)?.nombre ?? 'Otro proyecto'
  const volver = () => { setVista('lista'); setV(vacio(tipo)); general('') }

  const guardar = useMutation({
    mutationFn: async ({ datos }) => {
      if (datos.tipoWord) {
        datos = { ...datos, archivo: await subirDocx(await word.current.exportar(), datos.nombre) }
        delete datos.tipoWord
      }
      return api(PLANTILLAS, { metodo: 'POST', datos })
    },
    onSuccess: () => {
      refrescar()
      aviso('Plantilla creada')
      volver()
    },
    onError: (e) => deApi(e, { nombre: 'nombre', campos: 'campos', archivo: 'word' }),
  })
  const borrar = useMutation({
    mutationFn: (id) => api(PLANTILLA(id), { metodo: 'DELETE' }),
    onSuccess: () => { refrescar(); aviso('Plantilla eliminada') },
    onError: (e) => general(e.message),
  })

  const elegirWord = (e) => {
    const fichero = e.target?.files ? e.target.files[0] : e
    if (e.target?.files) e.target.value = ''
    if (!fichero) return
    const problema = errorDocx(fichero)
    if (!validar({ word: problema })) return
    setV((previo) => ({ ...previo, word: fichero, nombre: previo.nombre || fichero.name.replace(/\.docx$/i, '') }))
  }

  const cambiarCampo = (i, cambios) => setV((previo) => ({
    ...previo, campos: previo.campos.map((c, j) => (j === i ? { ...c, ...cambios } : c)) }))
  const mover = (i, paso) => setV((previo) => {
    const campos = [...previo.campos]
    ;[campos[i], campos[i + paso]] = [campos[i + paso], campos[i]]
    return { ...previo, campos }
  })
  const quitar = (i) => setV((previo) => ({ ...previo, campos: previo.campos.filter((_, j) => j !== i) }))

  const enviar = (e) => {
    e.preventDefault()
    if (!validar(revisar())) return
    const base = { nombre: v.nombre.trim(), tipo, equipo: v.equipo ? Number(v.equipo) : null }
    if (v.tipo === 'word') return guardar.mutate({ datos: { ...base, tipoWord: true } })
    const campos = v.campos.map((c) => ({ ...c, etiqueta: c.etiqueta.trim() }))
    guardar.mutate({ datos: { ...base,
      campos: campos.map(({ clave, etiqueta, contenido }) => ({ clave, etiqueta, contenido: limpiarHtml(contenido) })) } })
  }

  // Copia editada de una plantilla Word: la original se conserva sin cambios
  const guardarCopia = () => {
    if (!validar({ nombre: !v.nombre.trim() ? 'Escribe el nombre de la nueva plantilla.' : '' })) return
    guardar.mutate({ datos: { nombre: v.nombre.trim(), tipo, equipo: vista.equipo, tipoWord: true } })
  }

  // Vista previa de una plantilla, de campos o Word
  if (viendo) {
    const contenido = Object.fromEntries(viendo.campos.filter((c) => c.contenido).map((c) => [c.clave, c.contenido]))
    return (
      <Modal titulo={`Plantilla: ${nombreCortoPlantilla(viendo.nombre)}`} ancho={viendo.archivo ? 1040 : 760} documento={!!viendo.archivo} onCerrar={onCerrar}>
        <p className={`sub ${cruce}`}>{viendo.equipo ? equipoDe(viendo.equipo) : 'Todos los equipos'}. {viendo.archivo ? 'Documento Word' : 'Plantilla de campos'}.</p>
        {viendo.archivo ? <EditorWord documento={viendo.archivo} soloLectura /> : (
          <div className={`paper ${cruce} doc-mt-16`}>
            <Documento plantilla={viendo} nombre={nombreCortoPlantilla(viendo.nombre)} contenido={contenido} />
          </div>
        )}
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={() => setViendo(null)}><ArrowLeft size={16} /> Volver</button>
        </div>
      </Modal>
    )
  }

  // Editar copia: Word se edita en el documento; de campos, en el formulario de nueva plantilla ya lleno
  const editarCopia = (p) => {
    const nombre = `${nombreCortoPlantilla(p.nombre)} (copia)`.slice(0, 120)
    general('')
    if (p.archivo) {
      setV({ ...vacio(tipo), nombre })
      return setVista(p)
    }
    setV({ nombre, equipo: p.equipo ? String(p.equipo) : '', tipo: 'campos', word: null, copiaDe: p.nombre,
      campos: p.campos.map((c) => ({ ...c, contenido: c.contenido ?? '' })) })
    setVista('nueva')
  }

  if (vista !== 'lista' && vista !== 'nueva') {
    return (
      <Modal titulo={`Editar copia: ${vista.nombre}`} ancho={1040} documento onCerrar={onCerrar}>
        <p className={`sub ${cruce}`}>Los cambios se guardan como una plantilla nueva; <b className="resalte">{vista.nombre}</b> se conserva tal como la subiste.</p>
        <div className={`frm c1 ${cruce}`}>
          <label>Nombre de la nueva plantilla *
            <input value={v.nombre} maxLength={120} onChange={(e) => { setV({ ...v, nombre: e.target.value }); limpiar('nombre') }}
              {...invalido(errores, 'nombre')} />
            <ErrorCampo campo="nombre" errores={errores} />
          </label>
        </div>
        <EditorWord documento={vista.archivo} ref={word} />
        <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
        <div className="acciones">
          <button type="button" className="btn ghost" onClick={volver}><ArrowLeft size={16} /> Volver</button>
          <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending} onClick={guardarCopia}>
            {guardar.isPending ? 'Guardando…' : 'Guardar como nueva plantilla'}
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal titulo={v.copiaDe && vista === 'nueva' ? `Editar copia: ${v.copiaDe}` : `${vista === 'nueva' ? 'Nueva plantilla' : 'Plantillas'} de ${t.uno}`}
      ancho={vista === 'nueva' && v.tipo === 'word' && v.word ? 1040 : undefined}
      documento={vista === 'nueva' && v.tipo === 'word' && !!v.word} onCerrar={onCerrar}>
      {vista === 'nueva' ? (
        <form className={cruce || undefined} onSubmit={enviar} noValidate {...formulario}>
          {v.copiaDe && <p className="sub">Los cambios se guardan como una plantilla nueva; <b className="resalte">{v.copiaDe}</b> se conserva sin cambios.</p>}
          <div className="frm">
            <label>Nombre *<input value={v.nombre} onChange={(e) => { setV({ ...v, nombre: e.target.value }); limpiar('nombre') }} autoFocus
              {...invalido(errores, 'nombre')} />
              <ErrorCampo campo="nombre" errores={errores} /></label>
            <label>Disponible para
              <Selector value={v.equipo} onChange={(e) => setV({ ...v, equipo: e.target.value })}>
                <option value="">Todos los equipos</option>
                {equipos.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </Selector>
            </label>
            <div className="w">
              <span className="lbl">Tipo de plantilla</span>
              <div className="chips doc-chips">
                <Interruptor className="interruptor-blanco chico" etiqueta="Tipo de plantilla" valor={v.tipo} onCambio={(tipo) => setV({ ...v, tipo })}
                  opciones={[{ valor: 'campos', etiqueta: 'Campos' }, { valor: 'word', etiqueta: 'Documento Word' }]} />
              </div>
            </div>

            {v.tipo === 'word' ? (
              <div className="w">
                {/* Zona punteada como la de evidencias: clic o arrastrar el .docx */}
                {v.word ? (
                  <div className="evidencia-archivo listo">
                    <span className="icono-archivo word"><IconoWord size={18} /></span>
                    <span className="flex1 archivo-texto">
                      <span className="archivo-nombre">{v.word.size ? v.word.name : 'Documento en blanco'}</span>
                      <small>{v.word.size ? 'Listo, se abrirá para editarlo al crear la plantilla' : 'Se abrirá una hoja vacía para redactarla'}</small>
                    </span>
                    <button type="button" className="btn-icono" aria-label="Quitar el documento" onClick={() => setV({ ...v, word: null })}><X size={16} /></button>
                  </div>
                ) : (
                  <>
                    <button type="button" className={`evidencia-soltar${arrastrando ? ' arrastrando' : ''}`} onClick={() => selectorWord.current?.click()}
                      onDragOver={(e) => { e.preventDefault(); setArrastrando(true) }} onDragLeave={() => setArrastrando(false)}
                      onDrop={(e) => { e.preventDefault(); setArrastrando(false); elegirWord(e.dataTransfer.files?.[0]) }}
                      aria-invalid={errores.word ? true : undefined}>
                      <Upload size={18} /><span><b>Sube el documento Word</b><small>Solo .docx, o arrástralo aquí</small></span>
                    </button>
                    <button type="button" className="enlace-boton empezar-blanco" onClick={() => { setV({ ...v, word: new File([], 'en-blanco.docx') }); limpiar('word') }}>
                      o empieza con un documento en blanco
                    </button>
                  </>
                )}
                <input ref={selectorWord} type="file" hidden accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={elegirWord} />
                <ErrorCampo campo="word" errores={errores} />
                <p className="sub doc-nota">
                  El documento se edita aquí mismo con su formato (fuentes, tablas, encabezados, márgenes).
                  Cada {t.uno} será una copia que el equipo edita igual que en Word. No se aceptan PDF.
                </p>
              </div>
            ) : (
              <>
                <div className="w">
                  <span className="lbl">Campos *</span>
                  {filasCampo.map(({ item: c, clave, ...p }) => {
                    const i = v.campos.indexOf(c)
                    return (
                    <div key={clave} className={`cm${clasePresencia(p)}`}>
                      <div className="row envuelve doc-gap-6">
                        <input className="campo flex1 doc-sin-margen" value={c.etiqueta} aria-label={`Nombre del campo ${i + 1}`}
                          aria-invalid={(errores.campos && !c.etiqueta.trim()) || undefined}
                          onChange={(e) => { cambiarCampo(i, { etiqueta: e.target.value }); limpiar('campos') }} />
                        <button type="button" className="btn ghost chico" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp size={16} /></button>
                        <button type="button" className="btn ghost chico" aria-label="Bajar" disabled={i === v.campos.length - 1} onClick={() => mover(i, 1)}><ArrowDown size={16} /></button>
                        <button type="button" className="btn ghost chico" aria-expanded={abierto === c.clave}
                          onClick={() => setAbierto(abierto === c.clave ? null : c.clave)}>
                          Contenido{textoDe(c.contenido) && <> <Check size={14} /></>}
                        </button>
                        <button type="button" className="btn ghost chico" aria-label={`Quitar ${c.etiqueta}`} onClick={() => quitar(i)}><X size={16} /></button>
                      </div>
                      <Desplegable abierto={abierto === c.clave && !p.saliendo}>
                        <EditorConFormato etiqueta={`Contenido inicial de ${c.etiqueta}`} valor={c.contenido}
                          onChange={(html) => i >= 0 && cambiarCampo(i, { contenido: html })} />
                      </Desplegable>
                    </div>
                    )
                  })}
                  <button type="button" className="btn ghost chico doc-mt-8"
                    onClick={() => { setV({ ...v, campos: [...v.campos, nuevoCampo()] }); limpiar('campos') }}><Plus size={16} /> Agregar campo</button>
                  <ErrorCampo campo="campos" errores={errores} />
                </div>
                <p className="w nota">El contenido inicial aparece ya escrito al crear {t.el} y el equipo lo puede editar.</p>
              </>
            )}
          </div>
          {v.tipo === 'word' && v.word && <EditorWord documento={v.word.size ? v.word : null} ref={word} />}
          <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
          <div className="acciones">
            <button type="button" className="btn ghost" onClick={volver}><ArrowLeft size={16} /> Volver</button>
            <button className="btn" disabled={guardar.isPending} aria-busy={guardar.isPending}>{guardar.isPending ? 'Guardando…' : v.copiaDe ? 'Guardar como nueva plantilla' : 'Crear plantilla'}</button>
          </div>
        </form>
      ) : (
        <>
          <p className="sub">Plantillas de campos (el equipo llena cada campo) o documentos Word que se editan en la página.</p>
          <div className={`${cruce || ''} doc-mt-16`}>
            {filasPlantilla.length ? filasPlantilla.map(({ item: p, clave, ...presencia }) => (
              <div key={clave} className={`tpl row tpl-fila tpl-fijo${clasePresencia(presencia)}`}>
                <i className="kpi-ico"><FileText size={20} /></i>
                <div className="flex1">
                  <b>{nombreCortoPlantilla(p.nombre)}</b> <span className="tag">{p.equipo ? equipoDe(p.equipo) : 'Todos los equipos'}</span>
                  {p.archivo && <> <span className="tag p">Word</span></>}<br />
                  <span className="sub">{p.archivo ? 'Documento Word editable' : p.campos.map((c) => c.etiqueta).join(', ')}</span>
                </div>
                <button className="btn ghost chico" title="Ver" aria-label={`Ver plantilla ${p.nombre}`} onClick={() => setViendo(p)}><Eye size={16} /></button>
                <button className="btn ghost chico" title="Editar copia" aria-label={`Editar copia de ${p.nombre}`} onClick={() => editarCopia(p)}><Pencil size={16} /></button>
                <button className="btn ghost chico" title="Eliminar" aria-label={`Eliminar plantilla ${p.nombre}`} disabled={borrar.isPending} aria-busy={borrar.isPending}
                  onClick={async () => (await confirmar({ titulo: 'Eliminar plantilla', mensaje: `¿Eliminar la plantilla «${p.nombre}»? Esta acción no se puede deshacer.`, aceptar: 'Eliminar', peligro: true })) && borrar.mutate(p.id)}>
                  <Trash2 size={16} />
                </button>
              </div>
            )) : <p className="sub">Aún no hay plantillas.</p>}
          </div>
          <p className="error" role="alert"><TextoAviso texto={errores.general} /></p>
          <div className="acciones">
            <button className="btn" onClick={() => { setVista('nueva'); general('') }}>Nueva plantilla</button>
          </div>
        </>
      )}
    </Modal>
  )
}
