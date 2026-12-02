// Pestañas del registro: las preguntas son la vista principal y de ahí salen las respuestas fijas y las enseñanzas.
import { useLocation, useNavigate } from 'react-router-dom'

import { Interruptor } from '../componentes/BarraFiltros'

const OPCIONES = [
  { valor: 'registro', etiqueta: 'Preguntas' },
  { valor: 'banco', etiqueta: 'Respuestas fijas' },
  { valor: 'aprendizaje', etiqueta: 'Enseñanzas' },
  { valor: 'guias', etiqueta: 'Guías' },
]

const RUTAS = {
  registro: '/consola/registro',
  banco: '/consola/banco',
  aprendizaje: '/consola/aprendizaje',
  guias: '/consola/guias',
}

export default function TabsRegistro() {
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const valor = pathname.includes('/banco') ? 'banco' : pathname.includes('/aprendizaje') ? 'aprendizaje'
    : pathname.includes('/guias') ? 'guias' : 'registro'
  return (
    <div className="tabs-registro">
      <Interruptor pestanas etiqueta="Preguntas, respuestas fijas y enseñanzas" opciones={OPCIONES} valor={valor}
        onCambio={(siguiente) => navegar(RUTAS[siguiente])} />
    </div>
  )
}
