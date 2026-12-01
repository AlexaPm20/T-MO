// Caché persistente de las lecturas estables. Se guarda en IndexedDB para que la segunda visita pinte al instante
// y luego revalide. La red sigue siendo necesaria para escribir; esto solo acelera la lectura. Nunca se guardan
// mutaciones, errores, chat/SSE ni formularios a medio llenar.
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { del, get, set } from 'idb-keyval'

import { queryClient } from './queryClient'

const VERSION = `${import.meta.env.VITE_VERSION || 'dev'}-cache-v1`
const CLAVE = 'tmo-query-cache'

// Índice de datos que sí se pueden recuperar sin conexión. Se excluyen a propósito:
// agente/oficina (SSE y estado vivo), peticiones del agente y operaciones.
const PREFIJOS = new Set([
  'bootstrap', 'yo', 'proyectos',
  'dashboard', 'actividades', 'actividad', 'calendario', 'reuniones',
  'documentos', 'documento', 'reportes', 'reporte', 'minutas', 'minuta', 'plantillas',
  'archivos-proyecto', 'entregables', 'comentarios', 'colaboradores', 'invitaciones-proyecto',
  'presupuesto', 'gastos', 'incidentes', 'miembros', 'funciones', 'equipos',
  'notificaciones', 'invitaciones', 'agente',
])

// IndexedDB puede estar bloqueada por el navegador; en ese caso la app sigue funcionando sin persistencia.
const almacen = {
  getItem: (clave) => get(clave).catch(() => null),
  setItem: (clave, valor) => set(clave, valor).catch(() => undefined),
  removeItem: (clave) => del(clave).catch(() => undefined),
}

export const persister = createAsyncStoragePersister({ storage: almacen, key: CLAVE })

export const CACHE_MAX_AGE = 24 * 60 * 60 * 1000
export const CACHE_BUSTER = VERSION

export const dehydrateOptions = {
  shouldDehydrateMutation: () => false,
  shouldDehydrateQuery: (query) => query.state.status === 'success' && PREFIJOS.has(query.queryKey[0]),
}

// Al cerrar sesión no debe quedar nada de la persona anterior.
export async function limpiarCache() {
  queryClient.clear()
  await persister.removeClient()
}
