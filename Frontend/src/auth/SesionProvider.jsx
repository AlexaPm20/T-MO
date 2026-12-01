// Librerías
import { useIsRestoring, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'

// Conexión con el backend (API)
import { api, guardarTokens, leerTokens } from '../conexion/cliente'
import { limpiarCache } from '../conexion/cache'
import { reclamarPestana } from '../conexion/pestanaUnica'
import { olvidarPrecalentamiento } from '../conexion/precalentamiento'

// Variables de la API (rutas del backend)
import { AUTH_LOGIN, BOOTSTRAP } from '../modulos/api'

// Sesión
import { SesionContext } from './contexto'

// Mantiene la sesión del usuario. El arranque trae usuario + proyectos + avisos en una sola petición; las
// consultas compartidas se hidratan antes de montar la app, así no hay cascada /yo → /proyectos.
export default function SesionProvider({ children }) {
  const queryClient = useQueryClient()
  const [conToken, setConToken] = useState(() => Boolean(leerTokens()?.access))
  const [pestanaBloqueada, setPestanaBloqueada] = useState(false)
  const restaurando = useIsRestoring()

  const { data: bootstrap, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['bootstrap'],
    queryFn: async () => {
      const datos = await api(BOOTSTRAP)
      queryClient.setQueryData(['yo'], datos.usuario)
      queryClient.setQueryData(['notificaciones', 'resumen'], { no_leidas: datos.no_leidas })
      return datos
    },
    enabled: conToken,
    staleTime: 5 * 60 * 1000,
    refetchInterval: false,
  })

  const usuario = conToken ? bootstrap?.usuario ?? null : null
  const cargando = conToken && (isLoading || restaurando)

  // También hidrata cuando el arranque se refresca por una invalidación, no solo en la primera petición.
  useEffect(() => {
    if (!bootstrap) return
    queryClient.setQueryData(['yo'], bootstrap.usuario)
    queryClient.setQueryData(['notificaciones', 'resumen'], { no_leidas: bootstrap.no_leidas })
  }, [bootstrap, queryClient])

  const salir = useCallback(() => {
    guardarTokens(null)
    setConToken(false)
    setPestanaBloqueada(false)
    olvidarPrecalentamiento()
    limpiarCache()
  }, [])

  // La pestaña nueva toma el control; la anterior deja de mostrar la app.
  useEffect(() => {
    if (!conToken) return undefined
    setPestanaBloqueada(false)
    return reclamarPestana(() => setPestanaBloqueada(true))
  }, [conToken])

  useEffect(() => {
    window.addEventListener('sesion-expirada', salir)
    return () => window.removeEventListener('sesion-expirada', salir)
  }, [salir])

  const entrar = useCallback(async (correo, password) => {
    const { access, refresh, usuario: datos } = await api(AUTH_LOGIN, {
      metodo: 'POST', datos: { correo, password }, reintento: false,
    })
    guardarTokens({ access, refresh })
    queryClient.removeQueries({ queryKey: ['bootstrap'] })
    queryClient.setQueryData(['yo'], datos)
    setConToken(true)
    return datos
  }, [queryClient])

  const valor = useMemo(() => ({
    usuario,
    cargando,
    error: conToken && !usuario && isError ? error : null,
    reintentar: refetch,
    entrar,
    salir,
    pestanaBloqueada,
  }), [usuario, cargando, conToken, isError, error, refetch, entrar, salir, pestanaBloqueada])

  return <SesionContext.Provider value={valor}>{children}</SesionContext.Provider>
}
