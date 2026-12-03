// Librerías
import { Download, ExternalLink, FileText, Image as IconoImagen, Link2, Sheet } from 'lucide-react'
import { IconoPdf, IconoWord } from './IconosDocumento'
import { lazy, Suspense, useState } from 'react'

// Componentes
import Modal from './Modal'

// Utilidades
import { rutaDe } from '../utilidades/word'
import { useArchivoLocal } from '../utilidades/cacheArchivos'
import EstadoContenido from './EstadoContenido'
import Esqueleto from './Esqueleto'

// SuperDoc y SheetJS pesan: solo se cargan cuando se previsualiza ese tipo de archivo
const EditorWord = lazy(() => import('./EditorWord'))
const VistaPreviaHoja = lazy(() => import('./VistaPreviaHoja'))

const EXTENSIONES = {
  imagen: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'],
  pdf: ['pdf'],
  word: ['docx'],
  hoja: ['xlsx', 'xls', 'csv', 'ods'],
}

const extensionDe = (texto = '') => {
  const limpio = String(texto).split(/[?#]/)[0]
  const punto = limpio.lastIndexOf('.')
  return punto > -1 ? limpio.slice(punto + 1).toLowerCase() : ''
}

// Tipo de vista previa por la extensión del nombre o de la URL: imagen, pdf, word, hoja, enlace u otro
export function tipoArchivo({ nombre, url, tipo }) {
  if (tipo === 'enlace') return 'enlace'
  for (const ext of [extensionDe(nombre), extensionDe(url)]) {
    const encontrado = Object.entries(EXTENSIONES).find(([, lista]) => lista.includes(ext))
    if (encontrado) return encontrado[0]
  }
  return 'otro'
}

// Ícono del archivo según su tipo
// El ícono que le toca a un archivo según su tipo (PDF, Word, hoja, imagen, enlace u otro)
export const iconoDe = (archivo) => ({ imagen: IconoImagen, enlace: Link2, hoja: Sheet, pdf: IconoPdf, word: IconoWord }[tipoArchivo(archivo)] ?? FileText)

export function IconoArchivo({ archivo, size = 18, className = '' }) {
  const Icono = iconoDe(archivo)
  return <span className={`icono-archivo ${tipoArchivo(archivo)} ${className}`.trim()} aria-hidden="true"><Icono size={size} /></span>
}

// Se puede ver dentro de la página (las demás se abren o descargan)
export const tieneVistaPrevia = (archivo) => ['imagen', 'pdf', 'word', 'hoja'].includes(tipoArchivo(archivo))

// Vista previa de un archivo ({nombre, url}) en una ventana: imágenes, PDF y Word se ven sin salir de la página
export default function VistaPrevia({ archivo, onCerrar }) {
  const t = tipoArchivo(archivo)
  const url = rutaDe(archivo.url)
  const urlLocal = useArchivoLocal(url)
  // Imagen: esqueleto hasta que cargue. Si la copia guardada en este navegador no abre, se pide la original;
  // si tampoco, se avisa en lugar de dejar la ventana vacía.
  const [cargada, setCargada] = useState(false)
  const [sinCopia, setSinCopia] = useState(false)
  const [fallo, setFallo] = useState(false)
  const src = sinCopia ? url : urlLocal
  const alFallar = () => {
    if (!sinCopia && urlLocal !== url) setSinCopia(true)
    else setFallo(true)
  }
  const abrir = (
    <a className="btn ghost chico" href={archivo.url} target="_blank" rel="noreferrer">
      {t === 'imagen' || t === 'pdf' ? <><ExternalLink size={14} /> Abrir</> : <><Download size={16} /> Descargar</>}
    </a>
  )
  return (
    <Modal titulo={archivo.nombre} ancho={t === 'imagen' ? 900 : 1100} onCerrar={onCerrar} extra={abrir}
      documento={t === 'word' || t === 'pdf'} className="dlg-vista-previa">
      {t === 'imagen' && !cargada && !fallo && <Esqueleto forma="detalle" filas={8} etiqueta="Cargando imagen" />}
      {t === 'imagen' && !fallo && (
        <img className="vista-previa-imagen" src={src} alt={archivo.nombre} hidden={!cargada}
          onLoad={() => setCargada(true)} onError={alFallar} />
      )}
      {t === 'pdf' && <iframe className="vista-previa-pdf" src={urlLocal} title={archivo.nombre} loading="lazy" />}
      {fallo && (
        <EstadoContenido icono={FileText} className="vista-previa-sin" titulo="No se pudo cargar la vista previa.">
          {abrir}
        </EstadoContenido>
      )}
      {t === 'word' && (
        <Suspense fallback={<Esqueleto forma="detalle" filas={8} etiqueta="Cargando documento" />}>
          <EditorWord documento={archivo.url} soloLectura />
        </Suspense>
      )}
      {t === 'hoja' && (
        <Suspense fallback={<Esqueleto forma="detalle" filas={8} etiqueta="Cargando hoja de cálculo" />}>
          <VistaPreviaHoja key={archivo.url} archivo={archivo} />
        </Suspense>
      )}
      {!['imagen', 'pdf', 'word', 'hoja'].includes(t) && (
        <EstadoContenido icono={FileText} className="vista-previa-sin" titulo="Este tipo de archivo no se puede ver aquí.">
          {abrir}
        </EstadoContenido>
      )}
    </Modal>
  )
}
