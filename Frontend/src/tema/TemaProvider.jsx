import { useCallback, useEffect, useMemo, useState } from 'react'
import { aplicarTema, CLAVE_TEMA, guardarPreferencia, leerPreferencia, resolverTema, TEMAS } from './tema'
import { ContextoTema } from './contexto'

// Mantiene la preferencia y el tema aplicado sincronizados; el cambio se refleja al momento en toda la app
export function TemaProvider({ children }) {
  const [preferencia, setPreferencia] = useState(leerPreferencia)
  const [tema, setTema] = useState(() => resolverTema(leerPreferencia()))

  // «Según el sistema» cambia en vivo si el sistema operativo cambia de tema
  useEffect(() => {
    const consulta = window.matchMedia('(prefers-color-scheme: dark)')
    const alCambiar = () => {
      if (preferencia === 'sistema') setTema(aplicarTema('sistema'))
    }
    consulta.addEventListener('change', alCambiar)
    return () => consulta.removeEventListener('change', alCambiar)
  }, [preferencia])

  // Si el tema se cambia en otra pestaña del mismo navegador, esta se entera
  useEffect(() => {
    const alCambiarAlmacen = (e) => {
      if (e.key !== CLAVE_TEMA) return
      const actual = leerPreferencia()
      setPreferencia(actual)
      setTema(aplicarTema(actual))
    }
    window.addEventListener('storage', alCambiarAlmacen)
    return () => window.removeEventListener('storage', alCambiarAlmacen)
  }, [])

  const cambiarTema = useCallback((nueva) => {
    if (!TEMAS.includes(nueva)) return
    guardarPreferencia(nueva)
    setPreferencia(nueva)
    setTema(aplicarTema(nueva))
  }, [])

  const valor = useMemo(() => ({ preferencia, tema, cambiarTema }), [preferencia, tema, cambiarTema])
  return <ContextoTema.Provider value={valor}>{children}</ContextoTema.Provider>
}
