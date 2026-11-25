import { createContext, useContext } from 'react'

export const ContextoTema = createContext(null)

// Preferencia, tema aplicado y acción para cambiarlo desde cualquier componente
export function useTema() {
  const contexto = useContext(ContextoTema)
  if (!contexto) throw new Error('useTema debe usarse dentro de TemaProvider')
  return contexto
}
