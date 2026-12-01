// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, ClipboardCheck, Clock, FolderKanban, MessageSquare, Receipt, RefreshCw, TriangleAlert, UserPlus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Proyecto activo y avisos en pantalla
import { useProyectoActivo } from '../../layout/proyectoActivo'
import { aviso } from '../../componentes/aviso'

// Variables de la API (rutas del backend)
import { NOTIFICACION_LEER, NOTIFICACIONES_LEER_TODAS } from '../api'

// Utilidades
import { fechaCorta } from '../../utilidades/formato'

// Cada tipo de aviso: nombre, ícono y módulo al que lleva
export const TIPOS_NOTIFICACION = {
  asignacion: { etiqueta: 'Asignación', icono: ClipboardCheck, ruta: '/actividades' },
  vencimiento: { etiqueta: 'Vencimiento', icono: Clock, ruta: '/actividades' },
  cambio_estado: { etiqueta: 'Cambio de estado', icono: RefreshCw, ruta: '/actividades' },
  reunion: { etiqueta: 'Reunión', icono: CalendarDays, ruta: '/calendario' },
  incidente: { etiqueta: 'Incidente', icono: TriangleAlert, ruta: '/incidentes' },
  invitacion: { etiqueta: 'Invitación', icono: UserPlus, ruta: '/invitaciones' },
  comentario: { etiqueta: 'Comentario', icono: MessageSquare, ruta: '/notificaciones' },
  proyecto: { etiqueta: 'Proyecto', icono: FolderKanban, ruta: '/proyectos' },
  gasto: { etiqueta: 'Gasto', icono: Receipt, ruta: '/presupuesto' },
}

const relativo = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })

// «hace 5 minutos», «ayer»… y la fecha corta después de una semana
export function hace(valor) {
  const minutos = Math.round((new Date(valor) - Date.now()) / 60000)
  if (minutos > -1) return 'ahora'
  if (minutos > -60) return relativo.format(minutos, 'minute')
  if (minutos > -60 * 24) return relativo.format(Math.round(minutos / 60), 'hour')
  if (minutos > -60 * 24 * 7) return relativo.format(Math.round(minutos / 1440), 'day')
  return fechaCorta(valor)
}

// Marcar una o todas como leídas; refresca el contador y las listas
export function useLeer() {
  const cliente = useQueryClient()
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['notificaciones'] })
  const una = useMutation({ mutationFn: (id) => api(NOTIFICACION_LEER(id), { metodo: 'POST' }), onSuccess: refrescar })
  const todas = useMutation({ mutationFn: () => api(NOTIFICACIONES_LEER_TODAS, { metodo: 'POST' }), onSuccess: refrescar })
  return { una, todas }
}

// Abre una notificación: la marca como leída, cambia al proyecto del aviso si es otro y lleva a su pantalla
export function useAbrirNotificacion(alAbrir) {
  const navegar = useNavigate()
  const { una } = useLeer()
  const activo = useProyectoActivo()
  return (n, ruta) => {
    if (!n.leida) una.mutate(n.id)
    if (n.proyecto && n.proyecto !== activo?.proyecto?.id) {
      const destino = activo?.proyectos?.find((p) => p.id === n.proyecto)
      if (!destino) {
        aviso('Ya no perteneces al proyecto de esta notificación.')
        return
      }
      activo.setProyectoId(destino.id)
      aviso(`Cambiaste al proyecto «${destino.nombre}»`)
    }
    alAbrir?.()
    navegar(ruta)
  }
}
