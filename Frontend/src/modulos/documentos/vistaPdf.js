// Vista rápida de un documento Word: el PDF que convierte el servidor (LibreOffice) se pide como blob y se guarda
// solo en memoria. La clave no empieza con un prefijo de conexion/cache.js para que el blob no acabe en IndexedDB.
import { useQuery } from '@tanstack/react-query'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { RUTAS_DOCUMENTO } from '../api'

// Clave de la consulta: cambia cuando el documento se edita, así se vuelve a convertir el Word
const clavePdf = (tipo, documento) => ['pdf-documento', tipo, documento?.id, documento?.fecha_actualizacion ?? documento?.fecha_registro]

const bajarPdf = (tipo, documento) => api(RUTAS_DOCUMENTO[tipo].pdf(documento.id), { formato: 'blob' })

// PDF del documento con Word; sin reintentos: si falla, la vista cae al documento original
export function usePdfDocumento(tipo, documento) {
  return useQuery({
    queryKey: clavePdf(tipo, documento),
    queryFn: () => bajarPdf(tipo, documento),
    enabled: !!documento?.id && !!documento?.archivo,
    staleTime: Infinity,
    retry: false,
  })
}

// PDF ya descargado por la vista rápida o por la precarga: «Descargar PDF» lo guarda sin pedirlo otra vez.
export function pdfEnMemoria(cliente, tipo, documento) {
  if (!documento?.id || !documento?.archivo) return undefined
  return cliente?.getQueryData(clavePdf(tipo, documento))
}

// Adelanta la descarga del PDF al pasar el mouse o enfocar «Ver y comentar». Con ahorro de datos o red lenta no se hace.
export function precargarPdf(cliente, tipo, documento) {
  if (!documento?.id || !documento?.archivo) return
  const conexion = navigator.connection
  if (conexion?.saveData || ['slow-2g', '2g'].includes(conexion?.effectiveType)) return
  cliente.prefetchQuery({
    queryKey: clavePdf(tipo, documento),
    queryFn: () => bajarPdf(tipo, documento),
    staleTime: Infinity,
  }).catch(() => undefined)
}
