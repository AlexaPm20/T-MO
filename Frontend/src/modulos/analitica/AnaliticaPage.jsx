import { useState } from 'react'
import Encabezado from '../../componentes/Encabezado'
import DatosOrigen from './DatosOrigen'
import Extracciones from './Extracciones'
import Modelos from './Modelos'
import ResumenAnalitico from './ResumenAnalitico'

const PESTANAS = [
  ['resumen', 'Dashboard analítico'],
  ['extracciones', 'Extracciones y conjuntos'],
  ['modelos', 'Modelos'],
  ['datos', 'Datos de origen'],
]

// Módulo analítico del líder
export default function AnaliticaPage() {
  const [pestana, setPestana] = useState('resumen')
  const [entrenar, setEntrenar] = useState(null) // valores iniciales del formulario de entrenamiento

  const irAEntrenar = (valores) => {
    setEntrenar({ ...valores, clave: Date.now() })
    setPestana('modelos')
  }

  return (
    <>
      <Encabezado titulo="Extracción de conocimientos"
        sub="Riesgo de vencimiento de actividades y grupos de actividades parecidas · datos de todos los proyectos" />
      {/* Mismo aspecto que el Interruptor compartido, pero con semántica de pestañas */}
      <div className="interruptor analitica-pestanas" role="tablist" aria-label="Secciones del módulo analítico">
        {PESTANAS.map(([clave, etiqueta]) => (
          <button key={clave} className="chip" role="tab" aria-selected={pestana === clave} aria-pressed={pestana === clave}
            onClick={() => setPestana(clave)}>
            {etiqueta}
          </button>
        ))}
      </div>
      {pestana === 'resumen' && <ResumenAnalitico onIr={setPestana} />}
      {pestana === 'extracciones' && <Extracciones onEntrenar={(extraccion) => irAEntrenar({ extraccion })} />}
      {pestana === 'modelos' && <Modelos key={entrenar?.clave} inicial={entrenar} onReentrenar={irAEntrenar} />}
      {pestana === 'datos' && <DatosOrigen />}
    </>
  )
}
