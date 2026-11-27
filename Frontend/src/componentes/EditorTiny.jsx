// Librerías
import { LoaderCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

// Componentes
import { aviso } from './aviso'
import { useTema } from '../tema/contexto'

// HTML permitido (el mismo que limpia el backend)
import { elementosTiny, estilosTiny } from '../modulos/proyectos/htmlPermitido'
import { COLOR_TEXTO } from '../utilidades/colores'

// Colores del contenido en oscuro (iguales a --cuerpo y --hoja de global.css; el iframe no ve las variables)
const COLOR_TEXTO_OSCURO = '#D5D9EC'
const FONDO_OSCURO = '#1B2038'

// TinyMCE se carga una sola vez desde el CDN
let carga
function cargarTiny() {
  if (window.tinymce) return Promise.resolve(window.tinymce)
  carga ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdn.jsdelivr.net/npm/tinymce@8.3.2/tinymce.min.js'
    script.referrerPolicy = 'origin'
    script.crossOrigin = 'anonymous'
    const limite = setTimeout(() => { script.remove(); carga = null; reject(new Error('TinyMCE tardó demasiado en cargar. Comprueba tu conexión.')) }, 15000)
    script.onload = () => {
      clearTimeout(limite)
      if (window.tinymce) resolve(window.tinymce)
      else { carga = null; reject(new Error('No fue posible iniciar TinyMCE.')) }
    }
    script.onerror = () => { clearTimeout(limite); script.remove(); carga = null; reject(new Error('No fue posible cargar TinyMCE. Comprueba tu conexión.')) }
    document.head.appendChild(script)
  })
  return carga
}

// Editor de texto enriquecido; solo admite el HTML que también acepta el backend
export default function EditorTiny({ id, etiqueta, valor, onChange, onDisponible, disabled, alto = 325 }) {
  const destino = useRef(null)
  const instancia = useRef(null)
  const callbacks = useRef({ onChange, onDisponible })
  const contenido = useRef(valor)
  const [estado, setEstado] = useState('cargando')
  const [error, setError] = useState('')
  const [intento, setIntento] = useState(0)
  // TinyMCE no cambia de skin en vivo: al cambiar de tema el editor se vuelve a crear con el contenido actual
  const { tema } = useTema()
  const oscuro = tema === 'oscuro'
  useEffect(() => { callbacks.current = { onChange, onDisponible }; contenido.current = valor }, [onChange, onDisponible, valor])
  useEffect(() => {
    let cancelado = false, editorLocal
    cargarTiny().then((tiny) => {
      if (cancelado) return
      return tiny.init({
        license_key: 'gpl',
        target: destino.current, height: alto, min_height: 180, branding: false, promotion: false,
        menubar: 'edit view insert format tools table',
        plugins: ['advlist', 'autolink', 'lists', 'link', 'image', 'charmap', 'preview', 'anchor', 'searchreplace', 'visualblocks',
          'code', 'fullscreen', 'insertdatetime', 'media', 'table', 'help', 'wordcount'],
        toolbar: 'undo redo | blocks | bold italic backcolor | alignleft aligncenter alignright alignjustify | bullist numlist outdent indent | table link | removeformat | help',
        toolbar_mode: 'sliding', resize: false, statusbar: true, elementpath: false,
        valid_elements: elementosTiny,
        valid_styles: { '*': estilosTiny },
        paste_data_images: false,
        skin: oscuro ? 'oxide-dark' : 'oxide',
        content_css: oscuro ? 'dark' : 'default',
        content_style: `body { font:14px/1.65 system-ui,sans-serif; color:${oscuro ? COLOR_TEXTO_OSCURO : COLOR_TEXTO}; background:${oscuro ? FONDO_OSCURO : '#fff'}; margin:16px; } p { margin:0 0 10px; }`,
        setup: (editor) => {
          editorLocal = editor
          editor.on('init', () => {
            if (cancelado) return editor.remove()
            instancia.current = editor
            editor.setContent(contenido.current || '')
            setEstado('listo')
            callbacks.current.onDisponible?.(!editor.mode.isReadOnly())
          })
          editor.on('input change undo redo ExecCommand SetContent ObjectResized', () => { if (!cancelado) callbacks.current.onChange(editor.getContent()) })
          editor.on('SwitchMode', () => { if (!cancelado) callbacks.current.onDisponible?.(!editor.mode.isReadOnly()) })
        },
      })
    }).catch((e) => {
      if (!cancelado) { setError(e.message); setEstado('error'); callbacks.current.onDisponible?.(false); aviso(`${etiqueta}: ${e.message}`) }
    })
    return () => { cancelado = true; instancia.current = null; editorLocal?.remove() }
  }, [intento, etiqueta, alto, oscuro])
  useEffect(() => {
    const editor = instancia.current
    if (editor && editor.getContent() !== valor) editor.setContent(valor || '')
  }, [valor])
  return <div className="tiny-campo" aria-labelledby={`${id}-etiqueta`} inert={disabled || undefined}>
    <div id={`${id}-etiqueta`} className="lbl">{etiqueta}</div>
    <div className="tiny-marco">
      {estado === 'cargando' && <div className="tiny-cargando" role="status"><LoaderCircle className="giro" size={20} /> Cargando editor…</div>}
      <textarea ref={destino} id={id} aria-label={etiqueta} aria-hidden="true" tabIndex={-1} className="tiny-origen" />
      {estado === 'error' && <div className="tiny-error"><p>{error}</p><button className="btn ghost chico" type="button" onClick={() => { setError(''); setEstado('cargando'); setIntento((v) => v + 1) }}>Reintentar</button></div>}
    </div>
  </div>
}
