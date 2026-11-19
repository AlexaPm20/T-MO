// Librerías
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ThumbsDown, ThumbsUp } from 'lucide-react'

// Conexión con el backend (API)
import { api } from '../../conexion/cliente'

// Variables de la API (rutas del backend)
import { AGENTE_CALIFICAR } from '../api'

// Componentes
import { aviso } from '../../componentes/aviso'
import './calificacion.css'

const OPCIONES = [
  { valor: 'like', etiqueta: 'Buena respuesta', Icono: ThumbsUp },
  { valor: 'dislike', etiqueta: 'Mala respuesta', Icono: ThumbsDown },
]

// Botones «Buena respuesta» / «Mala respuesta» de una respuesta del agente (pregunta: id del registro).
// Muestra el mensaje del backend y avisa con onCalificado(respuesta, valor) para que el chat pida la aclaración.
export default function Calificar({ pregunta, valor = null, onCalificado }) {
  const cliente = useQueryClient()
  const [elegido, setElegido] = useState(null)
  const actual = elegido ?? valor
  const calificar = useMutation({
    mutationFn: (v) => api(AGENTE_CALIFICAR, { metodo: 'POST', datos: { pregunta, valor: v } }),
    onSuccess: (r, v) => {
      const c = r?.calificacion
      setElegido(typeof c === 'string' ? c : c?.valor ?? v)
      if (r?.mensaje) aviso(r.mensaje)
      cliente.invalidateQueries({ queryKey: ['consola'] })
      onCalificado?.(r ?? {}, v)
    },
    onError: (e) => aviso(e.message),
  })

  return (
    <div className="agente-calificar" role="group" aria-label="Calificar respuesta">
      {OPCIONES.map(({ valor: v, etiqueta, Icono }) => (
        <button key={v} type="button" className={v} aria-label={etiqueta} title={etiqueta} aria-pressed={actual === v}
          disabled={calificar.isPending} onClick={() => calificar.mutate(v)}>
          <Icono size={14} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
